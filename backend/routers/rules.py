"""Eligibility rules API."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import mysql.connector

from database import connect, raise_database_error
from rule_fields import field_label
from security import require_role

router = APIRouter(prefix="/api/rules", tags=["rules"])

EDITOR_ROLES = ("DOMAIN_EXPERT", "ADMIN")

RULE_SELECT = """SELECT r.rule_id, r.code, r.name, r.description, r.field, r.operator,
 r.value, r.unit, r.severity, r.is_active, r.is_system, r.created_at, r.updated_at,
 r.updated_by, m.name AS updated_by_name
 FROM eligibility_rules r
 LEFT JOIN bank_managers m ON m.manager_id = r.updated_by"""


class RuleStatusIn(BaseModel):
    isActive: bool
    note: str | None = Field(default=None, max_length=255)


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


def fetch_rule(cursor, rule_id: int) -> dict:
    cursor.execute(RULE_SELECT + " WHERE r.rule_id=%s", (rule_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Rule not found.")
    return row


def serialize_rule(row: dict) -> dict:
    return {
        "ruleId": row["rule_id"],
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
        "updatedAt": row["updated_at"].isoformat() if row["updated_at"] else None,
        "updatedBy": row["updated_by_name"] or None,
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

        # Refuse to leave the policy without a single active required rule:
        # every application would then pass automatically.
        if target == 0 and rule["severity"] == "REQUIRED":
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
