"""Eligibility rules API."""

from fastapi import APIRouter, Depends, HTTPException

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
        cursor.execute(RULE_SELECT + " WHERE r.rule_id=%s", (rule_id,))
        row = cursor.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Rule not found.")
        return {"rule": serialize_rule(row)}
    except HTTPException:
        raise
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()
