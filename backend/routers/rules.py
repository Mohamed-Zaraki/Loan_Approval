"""Eligibility rules API."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

import mysql.connector

from database import connect, raise_database_error
from rule_fields import RULE_FIELDS, field_label, operators_for, validate_rule_value
from security import require_role

router = APIRouter(prefix="/api/rules", tags=["rules"])

# Eligibility rules are managed only by Domain Experts and Admins.
# Combined Domain + AI Expert (hybrid) sessions are refused, matching the
# frontend RBAC in src/auth.ts (canManageLoanRules) and src/expertTracks.ts.
EDITOR_ROLES = ("DOMAIN_EXPERT", "ADMIN")

RULE_SELECT = """SELECT r.rule_id, r.code, r.name, r.description, r.field, r.operator,
 r.value, r.unit, r.severity, r.is_active, r.is_system, r.audit_note,
 r.created_at, r.updated_at, r.updated_by, m.name AS updated_by_name
 FROM eligibility_rules r
 LEFT JOIN bank_managers m ON m.manager_id = r.updated_by"""

# Baseline policy from migration 002. POST /api/rules/reset restores these rows.
BASELINE_RULES = (
    {
        "code": "MIN_AGE",
        "name": "Minimum applicant age",
        "description": "Applicants younger than 18 are not eligible.",
        "field": "age",
        "operator": ">=",
        "value": 18,
        "unit": "years",
        "severity": "REQUIRED",
        "audit_note": "Statutory minimum age requirement.",
    },
    {
        "code": "MAX_AGE",
        "name": "Maximum applicant age",
        "description": "Applicants older than 70 are outside the lending policy.",
        "field": "age",
        "operator": "<=",
        "value": 70,
        "unit": "years",
        "severity": "REQUIRED",
        "audit_note": "Applications above this age route to specialist term review.",
    },
    {
        "code": "INCOME_VERIFIED",
        "name": "Income verification",
        "description": "A proof-of-income document must be attached to the application.",
        "field": "income_verified",
        "operator": "=",
        "value": 1,
        "unit": None,
        "severity": "REQUIRED",
        "audit_note": "Proof of income document required for approval.",
    },
    {
        "code": "DTI_MAX",
        "name": "Maximum debt-to-income ratio",
        "description": "Monthly debt plus the new instalment must stay within 40% of income.",
        "field": "debt_ratio",
        "operator": "<=",
        "value": 0.40,
        "unit": "ratio",
        "severity": "REQUIRED",
        "audit_note": "Aligned with prudential affordability ceiling.",
    },
    {
        "code": "MISSED_PAYMENTS_MAX",
        "name": "Repayment history",
        "description": "No more than two missed payments in the last 24 months.",
        "field": "missed_payments",
        "operator": "<=",
        "value": 2,
        "unit": "count",
        "severity": "REQUIRED",
        "audit_note": "More than 2 missed payments requires manual underwriting denial.",
    },
    {
        "code": "CDI_REQUIRED",
        "name": "Stable employment",
        "description": "A permanent contract (CDI) is recommended for approval.",
        "field": "has_cdi",
        "operator": "=",
        "value": 1,
        "unit": None,
        "severity": "ADVISORY",
        "audit_note": "Permanent contract is recommended for approval.",
    },
    {
        "code": "SAVINGS_BUFFER",
        "name": "Savings buffer",
        "description": "Savings should cover at least one monthly instalment.",
        "field": "savings_ratio",
        "operator": ">=",
        "value": 1,
        "unit": "x",
        "severity": "ADVISORY",
        "audit_note": "Savings should cover at least one monthly instalment.",
    },
    {
        "code": "LTI_MAX",
        "name": "Loan-to-income ratio",
        "description": "The loan should stay below 36 monthly incomes.",
        "field": "loan_to_income",
        "operator": "<=",
        "value": 36,
        "unit": "x",
        "severity": "ADVISORY",
        "audit_note": "Advisory flag when requested principal exceeds 3 years of gross income.",
    },
)

BASELINE_VALUES = {rule["code"]: rule["value"] for rule in BASELINE_RULES}

FIELD_CATEGORIES = {
    "age": "applicant-profile",
    "has_cdi": "applicant-profile",
    "income_verified": "applicant-profile",
    "is_married": "applicant-profile",
    "number_of_children": "applicant-profile",
    "missed_payments": "credit-history",
    "loan_amount": "loan-terms",
    "loan_duration": "loan-terms",
}

FIELD_METRIC_LABELS = {
    "monthly_income": "Min income",
    "total_debt": "Max debt",
    "savings": "Min savings",
    "loan_amount": "Loan amount",
    "loan_duration": "Loan term",
    "monthly_payment": "Monthly repayment",
    "debt_ratio": "DTI ceiling",
    "loan_to_income": "Max multiple",
    "savings_ratio": "Savings buffer",
    "residual_income": "Min residual",
    "missed_payments": "Max missed",
    "number_of_children": "Max children",
    "has_cdi": "CDI required",
    "income_verified": "Income verified",
    "is_married": "Married",
}


class RuleStatusIn(BaseModel):
    isActive: bool
    note: str | None = Field(default=None, max_length=255)


class RuleUpdateIn(BaseModel):
    model_config = ConfigDict(extra="allow")

    name: str | None = Field(default=None, min_length=3, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    field: str | None = None
    operator: str | None = None
    value: float | None = None
    unit: str | None = Field(default=None, max_length=32)
    severity: str | None = None
    auditNote: str | None = Field(default=None, max_length=255)
    # Optimistic concurrency: the updatedAt the client loaded. A mismatch means
    # somebody else saved the rule first.
    expectedUpdatedAt: str | None = None


class RuleCreateIn(BaseModel):
    name: str = Field(min_length=3, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    field: str
    operator: str
    value: float
    unit: str | None = Field(default=None, max_length=32)
    severity: str = "ADVISORY"
    auditNote: str | None = Field(default=None, max_length=255)


EDITABLE_COLUMNS = (
    "name",
    "description",
    "field",
    "operator",
    "value",
    "unit",
    "severity",
    "audit_note",
)
PAYLOAD_COLUMNS = {"auditNote": "audit_note"}
# Columns a client may not touch even though they exist in the table.
PROTECTED_COLUMNS = (
    "isSystem",
    "is_system",
    "code",
    "ruleId",
    "rule_id",
    "createdAt",
    "isActive",
    "active",
)


def record_audit(
    cursor,
    rule_id: int,
    action: str,
    staff: dict,
    field_changed: str | None = None,
    old_value: str | None = None,
    new_value: str | None = None,
) -> None:
    """Write one audit row. Shared by the status, update and create endpoints."""
    cursor.execute(
        """INSERT INTO rule_audit
           (rule_id, action, field_changed, old_value, new_value, actor_id, actor_name)
           VALUES (%s,%s,%s,%s,%s,%s,%s)""",
        (
            rule_id,
            action,
            field_changed,
            old_value,
            new_value,
            staff["managerId"],
            staff["name"],
        ),
    )


def ensure_required_rule_remains(cursor, rule_id: int) -> None:
    """Refuse a change that leaves the policy without any active required rule.

    Without one, every application would pass automatically.
    """
    cursor.execute(
        """SELECT COUNT(*) AS remaining FROM eligibility_rules
           WHERE is_active = TRUE AND severity = 'REQUIRED' AND rule_id <> %s""",
        (rule_id,),
    )
    if cursor.fetchone()["remaining"] == 0:
        raise HTTPException(
            status_code=409,
            detail=(
                "At least one required rule must stay active, otherwise every "
                "application would be approved automatically."
            ),
        )


def fetch_rule(cursor, rule_id: int) -> dict:
    cursor.execute(RULE_SELECT + " WHERE r.rule_id=%s", (rule_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Rule not found.")
    return row


def rule_category(field: str) -> str:
    return FIELD_CATEGORIES.get(field, "affordability")


def metric_label(field: str, operator: str) -> str:
    if field == "age":
        return "Min age" if operator in (">=", ">") else "Max age"
    return FIELD_METRIC_LABELS.get(field, field_label(field))


def rule_step(field: str, operator: str | None = None) -> float | int:
    spec = RULE_FIELDS.get(field)
    if not spec or spec["kind"] in ("integer", "boolean"):
        return 1
    if field in ("debt_ratio", "loan_to_income", "savings_ratio"):
        return 0.01
    return 1


def serialize_rule(row: dict) -> dict:
    spec = RULE_FIELDS.get(row["field"], {})
    minimum = spec.get("min")
    maximum = spec.get("max")
    if spec.get("kind") == "boolean":
        minimum, maximum = 0, 1
    rule_id = row["rule_id"]
    updated_by = row["updated_by_name"] or (
        "Domain Policy Baseline" if row["is_system"] else "System"
    )
    return {
        # Original API keys (SQL enums kept verbatim).
        "ruleId": rule_id,
        "code": row["code"],
        "name": row["name"],
        "description": row["description"] or "",
        "field": row["field"],
        "fieldLabel": field_label(row["field"]),
        "operator": row["operator"],
        "value": float(row["value"]),
        "unit": row["unit"] or "",
        "severity": row["severity"],
        "isActive": bool(row["is_active"]),
        "isSystem": bool(row["is_system"]),
        "createdAt": row["created_at"].isoformat() if row["created_at"] else None,
        "updatedAt": row["updated_at"].isoformat() if row["updated_at"] else None,
        "updatedBy": updated_by,
        "auditNote": row["audit_note"] or "",
        # Compatibility fields consumed by the LoanFlow rules workspace.
        "id": f"rule-{rule_id}",
        "category": rule_category(row["field"]),
        "metricLabel": metric_label(row["field"], row["operator"]),
        "active": bool(row["is_active"]),
        "defaultValue": float(BASELINE_VALUES.get(row["code"], float(row["value"]))),
        "minValue": float(minimum) if minimum is not None else 0.0,
        "maxValue": float(maximum) if maximum is not None else 1e9,
        "step": rule_step(row["field"], row["operator"]),
    }


@router.get("")
def list_rules(staff: dict = Depends(require_role(*EDITOR_ROLES))):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            RULE_SELECT + " ORDER BY r.is_system DESC, r.severity, r.rule_id"
        )
        rules = [serialize_rule(row) for row in cursor.fetchall()]
        return {
            "items": rules,
            "activeCount": sum(1 for rule in rules if rule["isActive"]),
            "total": len(rules),
        }
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.get("/fields")
def list_rule_fields(staff: dict = Depends(require_role(*EDITOR_ROLES))):
    """Metadata the rule form needs: label, type, unit, bounds and operators."""
    return {
        "items": [
            {
                "field": name,
                "label": spec["label"],
                "kind": spec["kind"],
                "unit": spec.get("unit", ""),
                "min": spec.get("min"),
                "max": spec.get("max"),
                "operators": list(operators_for(name)),
            }
            for name, spec in RULE_FIELDS.items()
        ]
    }


def generate_code(field: str) -> str:
    """Stable code derived from the field, e.g. CUSTOM_MISSED_PAYMENTS."""
    safe = "".join(char if char.isalnum() else "_" for char in field).upper()
    return f"CUSTOM_{safe}"


@router.post("/reset")
def reset_rules(staff: dict = Depends(require_role(*EDITOR_ROLES))):
    """Restore the seeded policy rules and deactivate every custom rule.

    Baseline values, severity, activation state and audit notes come from
    migration 002. Existing rows keep their rule_id so loan application
    snapshots and the audit trail stay attached to the same rule.
    """
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(RULE_SELECT + " ORDER BY r.rule_id")
        existing = {row["code"]: row for row in cursor.fetchall()}

        for baseline in BASELINE_RULES:
            code = baseline["code"]
            row = existing.get(code)
            if not row:
                cursor.execute(
                    """INSERT INTO eligibility_rules
                       (code, name, description, field, operator, value, unit,
                        severity, audit_note, is_active, is_system, created_by,
                        updated_by)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,TRUE,TRUE,%s,NULL)""",
                    (
                        code,
                        baseline["name"],
                        baseline["description"],
                        baseline["field"],
                        baseline["operator"],
                        baseline["value"],
                        baseline["unit"],
                        baseline["severity"],
                        baseline["audit_note"],
                        staff["managerId"],
                    ),
                )
                record_audit(cursor, cursor.lastrowid, "CREATE", staff, new_value=code)
                continue

            rule_id = row["rule_id"]
            target = {
                "name": baseline["name"],
                "description": baseline["description"],
                "field": baseline["field"],
                "operator": baseline["operator"],
                "value": float(baseline["value"]),
                "unit": baseline["unit"] or "",
                "severity": baseline["severity"],
                "audit_note": baseline["audit_note"],
                "is_system": True,
            }
            touched = False
            for column, new in target.items():
                old = row[column]
                if column == "value":
                    old_value = float(old)
                    if abs(old_value - new) < 1e-9:
                        continue
                    old_text = format_value(column, old_value)
                    new_text = format_value(column, new)
                elif column == "is_system":
                    if bool(old) == bool(new):
                        continue
                    old_text = "1" if old else "0"
                    new_text = "1" if new else "0"
                else:
                    old_text = str(old or "")
                    if old_text == new:
                        continue
                    new_text = new
                if column == "audit_note":
                    stored = new_text or None
                elif column == "is_system":
                    stored = bool(new)
                else:
                    stored = new_text
                cursor.execute(
                    f"UPDATE eligibility_rules SET `{column}`=%s WHERE rule_id=%s",
                    (stored, rule_id),
                )
                record_audit(
                    cursor,
                    rule_id,
                    "UPDATE",
                    staff,
                    field_changed=column,
                    old_value=old_text,
                    new_value=new_text,
                )
                touched = True

            if int(row["is_active"]) != 1:
                cursor.execute(
                    "UPDATE eligibility_rules SET is_active=TRUE WHERE rule_id=%s",
                    (rule_id,),
                )
                record_audit(
                    cursor,
                    rule_id,
                    "STATUS",
                    staff,
                    field_changed="is_active",
                    old_value="0",
                    new_value="1",
                )
                touched = True
            if touched:
                # The baseline is system-owned again, so the UI shows the baseline author.
                cursor.execute(
                    "UPDATE eligibility_rules SET updated_by=NULL WHERE rule_id=%s",
                    (rule_id,),
                )

        cursor.execute(
            "SELECT rule_id FROM eligibility_rules WHERE is_system=FALSE AND is_active=TRUE"
        )
        for row in cursor.fetchall():
            cursor.execute(
                "UPDATE eligibility_rules SET is_active=FALSE, updated_by=%s WHERE rule_id=%s",
                (staff["managerId"], row["rule_id"]),
            )
            record_audit(
                cursor,
                row["rule_id"],
                "STATUS",
                staff,
                field_changed="is_active",
                old_value="1",
                new_value="0",
            )

        connection.commit()
        cursor.execute(
            RULE_SELECT + " ORDER BY r.is_system DESC, r.severity, r.rule_id"
        )
        rules = [serialize_rule(row) for row in cursor.fetchall()]
        return {
            "items": rules,
            "activeCount": sum(1 for rule in rules if rule["isActive"]),
            "total": len(rules),
            "reset": True,
        }
    except HTTPException:
        if connection:
            connection.rollback()
        raise
    except mysql.connector.Error as exc:
        if connection:
            connection.rollback()
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.post("", status_code=201)
def create_rule(payload: RuleCreateIn, staff: dict = Depends(require_role(*EDITOR_ROLES))):
    """Create a rule. It starts inactive so it cannot influence decisions yet."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)

        spec = RULE_FIELDS.get(payload.field)
        if not spec:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Unknown rule field '{payload.field}'. Use GET /api/rules/fields "
                    "to list the supported fields."
                ),
            )
        if payload.operator not in operators_for(payload.field):
            allowed = ", ".join(operators_for(payload.field))
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Operator '{payload.operator}' is not valid for {spec['label']}; "
                    f"use one of {allowed}."
                ),
            )
        problem = validate_rule_value(payload.field, payload.operator, payload.value)
        if problem:
            raise HTTPException(status_code=400, detail=problem)
        if payload.severity not in ("REQUIRED", "ADVISORY"):
            raise HTTPException(status_code=400, detail="Severity must be REQUIRED or ADVISORY.")

        name = payload.name.strip()
        if len(name) < 3:
            raise HTTPException(status_code=400, detail="The rule name must be at least 3 characters.")
        description = (payload.description or "").strip()
        unit = (payload.unit if payload.unit is not None else spec.get("unit") or "").strip()
        if len(unit) > 32:
            raise HTTPException(status_code=400, detail="The unit is too long (32 characters max).")

        code = generate_code(payload.field)
        cursor.execute("SELECT rule_id FROM eligibility_rules WHERE code=%s", (code,))
        if cursor.fetchone():
            raise HTTPException(
                status_code=409,
                detail=(
                    f"A rule with code {code} already exists for this field. "
                    "Edit the existing rule instead of creating a duplicate."
                ),
            )

        audit_note = (payload.auditNote or "").strip()
        if len(audit_note) > 255:
            raise HTTPException(
                status_code=400,
                detail="The audit note is too long (255 characters max).",
            )

        cursor.execute(
            """INSERT INTO eligibility_rules
               (code, name, description, field, operator, value, unit, severity,
                audit_note, is_active, is_system, created_by, updated_by)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,FALSE,FALSE,%s,%s)""",
            (
                code,
                name,
                description,
                payload.field,
                payload.operator,
                payload.value,
                unit or None,
                payload.severity,
                audit_note or None,
                staff["managerId"],
                staff["managerId"],
            ),
        )
        rule_id = cursor.lastrowid
        record_audit(cursor, rule_id, "CREATE", staff, new_value=code)
        connection.commit()
        return {"rule": serialize_rule(fetch_rule(cursor, rule_id))}
    except HTTPException:
        if connection:
            connection.rollback()
        raise
    except mysql.connector.IntegrityError as exc:
        if connection:
            connection.rollback()
        if exc.errno == 1062:
            raise HTTPException(
                status_code=409,
                detail="A rule with this code already exists.",
            )
        raise HTTPException(status_code=400, detail="Could not create the rule.")
    except mysql.connector.Error as exc:
        if connection:
            connection.rollback()
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.get("/{rule_id}")
def get_rule(rule_id: int, staff: dict = Depends(require_role(*EDITOR_ROLES))):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        return {"rule": serialize_rule(fetch_rule(cursor, rule_id))}
    except HTTPException:
        raise
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.patch("/{rule_id}/status")
def set_rule_status(
    rule_id: int,
    payload: RuleStatusIn,
    staff: dict = Depends(require_role(*EDITOR_ROLES)),
):
    """Activate or deactivate a rule. Deactivated rules are never evaluated."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        rule = fetch_rule(cursor, rule_id)
        target = 1 if payload.isActive else 0

        if int(rule["is_active"]) == target:
            return {"rule": serialize_rule(rule), "changed": False}

        if target == 0 and rule["severity"] == "REQUIRED":
            ensure_required_rule_remains(cursor, rule_id)

        cursor.execute(
            "UPDATE eligibility_rules SET is_active=%s, updated_by=%s WHERE rule_id=%s",
            (target, staff["managerId"], rule_id),
        )
        record_audit(
            cursor,
            rule_id,
            "STATUS",
            staff,
            field_changed="is_active",
            old_value=str(int(rule["is_active"])),
            new_value=str(target),
        )
        connection.commit()
        return {"rule": serialize_rule(fetch_rule(cursor, rule_id)), "changed": True}
    except HTTPException:
        if connection:
            connection.rollback()
        raise
    except mysql.connector.Error as exc:
        if connection:
            connection.rollback()
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


def format_value(column: str, value) -> str:
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return f"{value:.4f}".rstrip("0").rstrip(".") if column == "value" else str(value)
    return "" if value is None else str(value)


def rule_history(cursor, rule_id: int, limit: int) -> list[dict]:
    cursor.execute(
        """SELECT audit_id, action, field_changed, old_value, new_value,
                  actor_name, created_at
           FROM rule_audit WHERE rule_id=%s ORDER BY audit_id DESC LIMIT %s""",
        (rule_id, limit),
    )
    return [
        {
            "auditId": row["audit_id"],
            "action": row["action"],
            "fieldChanged": row["field_changed"],
            "oldValue": row["old_value"],
            "newValue": row["new_value"],
            "actor": row["actor_name"] or "Unknown",
            "createdAt": row["created_at"].isoformat() if row["created_at"] else None,
        }
        for row in cursor.fetchall()
    ]


@router.get("/{rule_id}/history")
def get_rule_history(
    rule_id: int,
    limit: int = 20,
    staff: dict = Depends(require_role(*EDITOR_ROLES)),
):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        fetch_rule(cursor, rule_id)
        return {"items": rule_history(cursor, rule_id, max(1, min(limit, 100)))}
    except HTTPException:
        raise
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.put("/{rule_id}")
def update_rule(
    rule_id: int,
    payload: RuleUpdateIn,
    staff: dict = Depends(require_role(*EDITOR_ROLES)),
):
    """Edit a rule. Every changed attribute is audited, one row per attribute."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        rule = fetch_rule(cursor, rule_id)

        # `auditNote` is the camelCase API name for the `audit_note` column.
        raw_submitted = set(payload.model_fields_set)
        protected = raw_submitted.intersection(PROTECTED_COLUMNS)
        if protected:
            raise HTTPException(
                status_code=400,
                detail=(
                    "These attributes cannot be changed through the API: "
                    + ", ".join(sorted(protected))
                    + "."
                ),
            )
        submitted = {PAYLOAD_COLUMNS.get(name, name) for name in raw_submitted}
        unknown = submitted.difference(EDITABLE_COLUMNS).difference({"expectedUpdatedAt"})
        if unknown:
            raise HTTPException(
                status_code=400,
                detail="Unknown rule attribute(s): " + ", ".join(sorted(unknown)) + ".",
            )
        submitted.discard("expectedUpdatedAt")
        if not submitted:
            raise HTTPException(status_code=400, detail="No change was submitted.")

        # Merge the submitted values over the stored row, then validate the
        # resulting triple as a whole (an operator change may invalidate a value).
        merged = {
            "name": payload.name if payload.name is not None else rule["name"],
            "description": payload.description
            if payload.description is not None
            else (rule["description"] or ""),
            "field": payload.field if payload.field is not None else rule["field"],
            "operator": payload.operator if payload.operator is not None else rule["operator"],
            "value": payload.value if payload.value is not None else float(rule["value"]),
            "unit": payload.unit if payload.unit is not None else (rule["unit"] or ""),
            "severity": payload.severity if payload.severity is not None else rule["severity"],
            "audit_note": (
                (payload.auditNote or "").strip()
                if "auditNote" in raw_submitted
                else (rule["audit_note"] or "")
            ),
        }

        if merged["field"] not in RULE_FIELDS:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Unknown rule field '{merged['field']}'. Use GET /api/rules/fields "
                    "to list the supported fields."
                ),
            )
        if merged["field"] != rule["field"] and rule["is_system"]:
            raise HTTPException(
                status_code=400,
                detail="The field of a seeded rule cannot be changed; create a new rule instead.",
            )
        if merged["severity"] not in ("REQUIRED", "ADVISORY"):
            raise HTTPException(status_code=400, detail="Severity must be REQUIRED or ADVISORY.")
        if len(merged["name"].strip()) < 3:
            raise HTTPException(status_code=400, detail="The rule name must be at least 3 characters.")
        if len(merged["description"]) > 2000:
            raise HTTPException(status_code=400, detail="The description is too long (2000 characters max).")
        if len(merged["unit"]) > 32:
            raise HTTPException(status_code=400, detail="The unit is too long (32 characters max).")
        if len(merged["audit_note"]) > 255:
            raise HTTPException(
                status_code=400,
                detail="The audit note is too long (255 characters max).",
            )

        problem = validate_rule_value(merged["field"], merged["operator"], merged["value"])
        if problem:
            raise HTTPException(status_code=400, detail=problem)

        merged["name"] = merged["name"].strip()
        merged["unit"] = merged["unit"].strip()

        if payload.expectedUpdatedAt and rule["updated_at"]:
            stored = rule["updated_at"].replace(microsecond=0).isoformat()
            if payload.expectedUpdatedAt != stored:
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "This rule was changed by someone else in the meantime. "
                        "Reload it and apply your change again."
                    ),
                )

        # Demoting the last active required rule to advisory is the same policy
        # hole as deactivating it, so it gets the same guard.
        if (
            int(rule["is_active"]) == 1
            and rule["severity"] == "REQUIRED"
            and merged["severity"] == "ADVISORY"
        ):
            ensure_required_rule_remains(cursor, rule_id)

        # Only the attributes that really differ are written and audited, so the
        # history stays readable.
        changes = {}
        for column in EDITABLE_COLUMNS:
            if column not in submitted:
                continue
            old = rule[column]
            if column == "value":
                old = float(old)
                new = float(merged[column])
                if abs(old - new) < 1e-9:
                    continue
            else:
                old = old or ""
                new = merged[column]
                if str(old) == str(new):
                    continue
            changes[column] = (old, new)

        if not changes:
            raise HTTPException(status_code=400, detail="The submitted values match the stored rule.")

        assignments = ", ".join(f"`{column}`=%s" for column in changes)
        values = [
            None if column == "audit_note" and new == "" else new
            for column, (_, new) in changes.items()
        ]
        cursor.execute(
            f"UPDATE eligibility_rules SET {assignments}, updated_by=%s WHERE rule_id=%s",
            values + [staff["managerId"], rule_id],
        )
        for column, (old, new) in changes.items():
            record_audit(
                cursor,
                rule_id,
                "UPDATE",
                staff,
                field_changed=column,
                old_value=format_value(column, old),
                new_value=format_value(column, new),
            )
        connection.commit()
        return {
            "rule": serialize_rule(fetch_rule(cursor, rule_id)),
            "changed": sorted(changes),
        }
    except HTTPException:
        if connection:
            connection.rollback()
        raise
    except mysql.connector.Error as exc:
        if connection:
            connection.rollback()
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()
