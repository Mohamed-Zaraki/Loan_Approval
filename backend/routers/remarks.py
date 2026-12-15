"""Remarks generation endpoint for loan applications.

Generates human-readable remarks based on model predictions and rule evaluation,
explaining why an application was approved or rejected.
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

router = APIRouter(prefix="/api/remarks", tags=["remarks"])

REMARKS_ROLES = ("AI_EXPERT", "DOMAIN_AI_EXPERT", "ADMIN")


class RemarkIn(BaseModel):
    applicationId: int
    modelId: int | None = Field(default=None, description="If None, use rule-based evaluation")


@router.post("/", status_code=201)
def generate_remarks(payload: RemarkIn, staff: dict = Depends(require_role(*REMARKS_ROLES))):
    """Generate human-readable remarks for a loan application."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)

        # Get the application data
        cursor.execute("SELECT * FROM loan_applications WHERE application_id=%s", (payload.applicationId,))
        app = cursor.fetchone()
        if not app:
            raise HTTPException(status_code=404, detail="Application not found.")

        # If modelId provided, get the model and generate model-based remarks
        if payload.modelId:
            cursor.execute("SELECT * FROM models WHERE model_id=%s", (payload.modelId,))
            model = cursor.fetchone()
            if not model:
                raise HTTPException(status_code=404, detail="Model not found.")
            if model["status"] != "TRAINED":
                raise HTTPException(
                    status_code=409,
                    detail=f"Model is status '{model['status']}', not TRAINED.",
                )

            # Generate remarks based on model features and prediction
            import pandas as pd

            df = pd.DataFrame([{
                "monthly_income": app["monthly_income"],
                "total_debt": app["total_debt"],
                "savings": app["savings"],
                "loan_amount": app["loan_amount"],
                "loan_duration": app["loan_duration"],
                "missed_payments": app["missed_payments"],
                "income_verified": app["income_verified"],
                "has_cdi": app["has_cdi"],
                "is_married": app["is_married"],
                "number_of_children": app["number_of_children"],
                "age": app["age"],
            }])

            # Get model config for feature reference
            config = json.loads(model.get("config", "{}")) if model.get("config") else {}
            features = config.get("features", [])

            remarks = []
            # Check key factors
            if features:
                # Age-related remark
                if "age" in features:
                    age = app["age"]
                    if age < 25:
                        remarks.append(f"Applicant age {age} is below typical range.")
                    elif age > 65:
                        remarks.append(f"Applicant age {age} is above typical range.")

                # Income-related remark
                if "monthly_income" in features:
                    income = app["monthly_income"]
                    if income and income < 2000:
                        remarks.append(f"Low monthly income of {income} EUR.")

                # Debt-related remark
                if "total_debt" in features:
                    debt = app["total_debt"]
                    if debt and debt > 5000:
                        remarks.append(f"High total debt of {debt} EUR.")

                # Missed payments remark
                if "missed_payments" in features:
                    mp = app["missed_payments"]
                    if mp and mp > 2:
                        remarks.append(f"Applicant has {mp} missed payments.")

                # CDI remark
                if "has_cdi" in features:
                    if app["has_cdi"] == 0:
                        remarks.append("Applicant does not have permanent contract (CDI).")

                # Savings remark
                if "savings" in features:
                    savings = app["savings"]
                    if savings and savings < 1000:
                        remarks.append(f"Low savings buffer of {savings} EUR.")

            # Add model-based decision remark
            cursor.execute("SELECT decision, predicted_label, probability FROM predictions WHERE application_id=%s ORDER BY created_at DESC LIMIT 1", (payload.applicationId,))
            pred = cursor.fetchone()
            if pred:
                if pred["decision"] == "APPROVED":
                    remarks.append("Application approved based on model prediction.")
                else:
                    remarks.append("Application rejected based on model prediction.")

            # Add rule-based remarks if no model
            if not remarks:
                # Rule-based simple remarks
                if app["income_verified"] == 0:
                    remarks.append("Income not verified - application requires manual review.")
                if app["missed_payments"] and app["missed_payments"] > 2:
                    remarks.append(f"Application has {app['missed_payments']} missed payments exceeding maximum.")
                if not remarks:
                    remarks.append("Application evaluated with standard criteria.")

            return {
                "applicationId": payload.applicationId,
                "modelId": payload.modelId,
                "remarks": remarks,
                "generatedAt": datetime.now(timezone.utc).isoformat(),
            }

        # Rule-based remarks without model
        remarks = []
        if app["income_verified"] == 0:
            remarks.append("Income not verified - application requires manual review.")
        if app["missed_payments"] and app["missed_payments"] > 2:
            remarks.append(f"Application has {app['missed_payments']} missed payments exceeding maximum.")
        if not remarks:
            remarks.append("Application evaluated with standard criteria.")

        return {
            "applicationId": payload.applicationId,
            "modelId": None,
            "remarks": remarks,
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