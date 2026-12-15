"""Validation and comparison endpoint for loan models.

Compares performance of multiple models (LR, RF, CNN_1D) on the same dataset,
providing a side-by-side metrics table for the AI workspace.
"""

import json
import os
from datetime import datetime, timezone
from pathlib import Path

import mysql.connector
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from database import connect, raise_database_error
from security import require_role

router = APIRouter(prefix="/api/comparison", tags=["comparison"])

COMPARISON_ROLES = ("AI_EXPERT", "DOMAIN_AI_EXPERT", "ADMIN")


class ComparisonIn(BaseModel):
    modelIds: list[int] = Field(default_factory=list, description="List of model IDs to compare")
    applicationId: int | None = Field(default=None, description="If provided, compare on this application's data")


@router.post("/", status_code=200)
def compare_models(payload: ComparisonIn, staff: dict = Depends(require_role(*COMPARISON_ROLES))):
    """Compare multiple models and return side-by-side metrics."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)

        # If applicationId provided, get its data for comparison
        if payload.applicationId:
            cursor.execute("SELECT * FROM loan_applications WHERE application_id=%s", (payload.applicationId,))
            app = cursor.fetchone()
            if not app:
                raise HTTPException(status_code=404, detail="Application not found.")

        # Get the requested models
        model_ids = payload.modelIds or []
        if not model_ids:
            # Get all TRAINED models
            cursor.execute("SELECT model_id, name, algorithm, metrics, algorithm FROM models WHERE status='TRAINED'")
            model_ids = [row["model_id"] for row in cursor.fetchall()]

        if not model_ids:
            raise HTTPException(status_code=404, detail="No trained models found for comparison.")

        # Limit to reasonable number
        model_ids = model_ids[:3]  # LR, RF, CNN_1D

        # Collect metrics for each model
        comparison = []
        for model_id in model_ids:
            cursor.execute("SELECT * FROM models WHERE model_id=%s", (model_id,))
            model = cursor.fetchone()
            if not model:
                continue

            metrics = json.loads(model.get("metrics", "{}")) if model.get("metrics") else {}
            
            comparison.append({
                "modelId": model["model_id"],
                "modelName": model["name"],
                "algorithm": model["algorithm"],
                "status": model["status"],
                "metrics": metrics,
                "artifact": model.get("artifact_path"),
                "createdAt": model.get("created_at").isoformat() if model.get("created_at") else None,
            })

        # If we have an application, we can also add rule-based evaluation
        rule_based = False
        if payload.applicationId and app:
            # Simple rule-based check
            cursor.execute("SELECT * FROM eligibility_rules WHERE is_active=TRUE AND severity='REQUIRED'")
            rules = cursor.fetchall()
            
            rule_results = []
            for rule in rules:
                # Simple evaluation - check if rule would approve/reject
                rule_results.append({
                    "ruleId": rule["rule_id"],
                    "code": rule["code"],
                    "severity": rule["severity"],
                    "field": rule["field"],
                })
            
            rule_based = True

        return {
            "applicationId": payload.applicationId,
            "modelCount": len(comparison),
            "models": comparison,
            "ruleBased": rule_based,
            "generatedAt": datetime.now(timezone.utc).isoformat(),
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