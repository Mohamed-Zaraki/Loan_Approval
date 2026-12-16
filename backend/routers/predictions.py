"""Prediction endpoints for loan applications using trained models.

Predictions are stored as evidence in the ``predictions`` table. They never
mutate ``loan_decisions``: a model output is reviewed by an expert, not
recorded as a lending decision.
"""

import re
from pathlib import Path

import joblib
import mysql.connector
import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from database import connect, raise_database_error
from routers.models import json_column, model_store_dir
from rules_engine import age_from_date_of_birth, build_context, monthly_payment
from security import require_role
from services import training

router = APIRouter(prefix="/api/predictions", tags=["predictions"])

MODEL_ROLES = ("DOMAIN_EXPERT", "AI_EXPERT", "DOMAIN_AI_EXPERT", "ADMIN")

PREDICTION_SELECT = """SELECT p.prediction_id, p.model_id, p.application_id,
 p.predicted_label, p.probability, p.decision, p.reason, p.created_at,
 p.created_by, p.review_decision, p.domain_meaningfulness, p.review_note,
 p.review_status, p.previous_review_status, p.reviewed_by, p.reviewed_at,
 m.name AS model_name, m.algorithm AS model_algorithm, m.status AS model_status,
 m.config AS model_config,
 a.created_at AS application_created_at, a.monthly_income, a.total_debt,
 a.savings, a.income_verified, a.loan_amount, a.loan_duration,
 a.loan_purpose, a.missed_payments,
 ap.full_name, ap.date_of_birth, ap.job, ap.has_cdi, ap.is_married,
 ap.number_of_children,
 d.status AS decision_status,
 rb.name AS reviewed_by_name
 FROM predictions p
 JOIN models m ON m.model_id = p.model_id
 JOIN loan_applications a ON a.application_id = p.application_id
 JOIN applicants ap ON ap.applicant_id = a.applicant_id
 LEFT JOIN loan_decisions d ON d.application_id = p.application_id
 LEFT JOIN bank_managers rb ON rb.manager_id = p.reviewed_by"""

PREDICTION_ID_PATTERN = re.compile(r"^(?:PRED-)?(\d+)$", re.IGNORECASE)

GROUND_TRUTH = {"APPROVED": "approved", "REJECTED": "denied"}


class PredictIn(BaseModel):
    applicationId: int
    modelId: int


def parse_prediction_id(value: str) -> int:
    match = PREDICTION_ID_PATTERN.fullmatch((value or "").strip())
    if not match:
        raise HTTPException(status_code=404, detail="This prediction no longer exists.")
    return int(match.group(1))


def confidence_band(confidence: float) -> str:
    if confidence >= 0.8:
        return "high"
    if confidence >= 0.62:
        return "medium"
    return "low"


def serialize_prediction(row: dict) -> dict:
    probability = row["probability"]
    prob = float(probability) if probability is not None else 0.5
    prob = min(1.0, max(0.0, prob))
    predicted_label = int(row["predicted_label"] or 0)
    context = build_context(row)
    application_created = row.get("application_created_at")
    year = application_created.year if application_created else 0
    prediction_id = row["prediction_id"]

    review = None
    if row.get("review_decision") is not None:
        reviewed_at = row.get("reviewed_at") or row.get("created_at")
        review = {
            "decision": row["review_decision"],
            "domainMeaningfulness": row.get("domain_meaningfulness"),
            "note": row.get("review_note") or "",
            "status": row.get("review_status") or "pending",
            "reviewedBy": row.get("reviewed_by_name") or "Expert",
            "reviewedAt": reviewed_at.isoformat() if reviewed_at else None,
            "previousStatus": row.get("previous_review_status") or "pending",
        }

    payment = monthly_payment(float(row["loan_amount"]), int(row["loan_duration"]))
    return {
        "id": f"PRED-{prediction_id:06d}",
        "applicationRef": f"LA-{year}-{row['application_id']:04d}",
        "scoredAt": row["created_at"].isoformat() if row.get("created_at") else None,
        "modelId": f"model-{row['model_id']}",
        "modelName": row.get("model_name") or "Model",
        "modelVersion": "v1",
        "modelFamily": training.ALGORITHMS.get(
            row.get("model_algorithm") or "", row.get("model_algorithm") or "Model"
        ),
        "predictedClass": "approved" if predicted_label == 1 else "denied",
        "scores": {"approved": prob, "denied": round(1.0 - prob, 6)},
        "confidence": max(prob, 1.0 - prob),
        "confidenceBand": confidence_band(max(prob, 1.0 - prob)),
        "threshold": 0.5,
        "groundTruth": GROUND_TRUTH.get(row.get("decision_status") or ""),
        "input": {
            "applicantName": row.get("full_name") or "",
            "age": age_from_date_of_birth(row["date_of_birth"]),
            "job": row.get("job") or "",
            "employment": (
                "Permanent contract" if row.get("has_cdi") else "Fixed-term contract"
            ),
            "monthlyIncome": float(row["monthly_income"]),
            "existingMonthlyDebt": float(row["total_debt"]),
            "loanAmount": float(row["loan_amount"]),
            "durationMonths": int(row["loan_duration"]),
            "estimatedMonthlyPayment": round(payment, 2),
            "debtRatio": round(float(context["debt_ratio"]), 6),
            "missedPayments": int(row["missed_payments"] or 0),
            "purpose": row.get("loan_purpose") or "",
        },
        "review": review,
    }


def fetch_prediction(cursor, prediction_id: int) -> dict:
    cursor.execute(PREDICTION_SELECT + " WHERE p.prediction_id=%s", (prediction_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="This prediction no longer exists.")
    return row


def feature_context(row: dict) -> dict:
    """Every value a stored model feature can be derived from for one application."""
    context = build_context(row)
    application_created = row.get("created_at")
    year = application_created.year if application_created else 0
    values = dict(context)
    values.update(
        {
            "loan_purpose": row.get("loan_purpose") or "",
            "employment_type": (
                "Permanent contract" if row.get("has_cdi") else "Fixed-term contract"
            ),
            "job": row.get("job") or "",
            "application_ref": f"LA-{year}-{row['application_id']:04d}",
        }
    )
    return values


def predict_probability(model_row: dict, application_row: dict) -> float:
    algorithm = model_row["algorithm"]
    if algorithm == "CNN_1D":
        raise HTTPException(
            status_code=400,
            detail=(
                "CNN_1D predictions are not available because the preprocessing "
                "pipeline is not persisted. Use a Logistic regression or Random "
                "forest model instead."
            ),
        )
    if algorithm not in ("LOGISTIC_REGRESSION", "RANDOM_FOREST"):
        raise HTTPException(
            status_code=400,
            detail=f"Algorithm '{algorithm}' is not supported for predictions.",
        )

    artifact = model_row.get("artifact_path")
    if not artifact:
        raise HTTPException(
            status_code=410,
            detail="The model artifact is missing. Retrain the model.",
        )
    path = model_store_dir() / Path(artifact).name
    if not path.exists():
        raise HTTPException(
            status_code=410,
            detail="The model artifact is missing. Retrain the model.",
        )

    config = json_column(model_row.get("config")) or {}
    features = config.get("features") or []
    if not features:
        raise HTTPException(
            status_code=400,
            detail="The model does not record its training features. Retrain the model.",
        )

    values = feature_context(application_row)
    missing = [name for name in features if name not in values]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=(
                "The model depends on feature(s) that cannot be derived from a loan "
                "application: " + ", ".join(str(name) for name in missing) + "."
            ),
        )
    frame = pd.DataFrame([{name: values[name] for name in features}])
    try:
        pipeline = joblib.load(str(path))
        probabilities = pipeline.predict_proba(frame)
        probability = float(probabilities[0][1])
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - surface a readable 400
        message = (str(exc) or exc.__class__.__name__)[:300]
        raise HTTPException(
            status_code=400,
            detail=f"Could not score the application with this model: {message}",
        )
    return min(1.0, max(0.0, probability))


@router.post("", status_code=201)
@router.post("/", status_code=201, include_in_schema=False)
def predict(payload: PredictIn, staff: dict = Depends(require_role(*MODEL_ROLES))):
    """Score one loan application with a trained model and store the evidence."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            """SELECT m.model_id, m.name, m.algorithm, m.status, m.config,
                      m.artifact_path
               FROM models m WHERE m.model_id=%s""",
            (payload.modelId,),
        )
        model = cursor.fetchone()
        if not model:
            raise HTTPException(status_code=404, detail="Model not found.")
        if model["status"] not in ("TRAINED", "APPROVED"):
            raise HTTPException(
                status_code=409,
                detail=(
                    f"Model is status '{model['status']}'. Train or approve it "
                    "before requesting predictions."
                ),
            )

        cursor.execute(
            """SELECT a.application_id, a.monthly_income, a.total_debt, a.savings,
                      a.income_verified, a.loan_amount, a.loan_duration,
                      a.loan_purpose, a.missed_payments, a.created_at,
                      p.full_name, p.date_of_birth, p.job, p.has_cdi,
                      p.is_married, p.number_of_children
               FROM loan_applications a
               JOIN applicants p ON p.applicant_id = a.applicant_id
               WHERE a.application_id=%s""",
            (payload.applicationId,),
        )
        application = cursor.fetchone()
        if not application:
            raise HTTPException(status_code=404, detail="Application not found.")

        probability = predict_probability(model, application)
        predicted_label = 1 if probability >= 0.5 else 0
        decision = "APPROVED" if predicted_label == 1 else "REJECTED"
        label = training.ALGORITHMS.get(model["algorithm"], model["algorithm"])
        reason = (
            f"{label}: {'approved' if predicted_label == 1 else 'rejected'} "
            f"(probability {probability:.4f})"
        )[:500]

        cursor.execute(
            """INSERT INTO predictions
               (model_id, application_id, predicted_label, probability, decision,
                reason, created_by)
               VALUES (%s,%s,%s,%s,%s,%s,%s)""",
            (
                payload.modelId,
                payload.applicationId,
                predicted_label,
                round(probability, 4),
                decision,
                reason,
                staff["managerId"],
            ),
        )
        prediction_id = cursor.lastrowid
        connection.commit()
        return {"prediction": serialize_prediction(fetch_prediction(cursor, prediction_id))}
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
