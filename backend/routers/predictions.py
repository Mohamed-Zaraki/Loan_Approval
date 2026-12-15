"""Prediction endpoint for loan applications using trained models.

Uses the model registry (models table) to load trained models and make
predictions on new loan applications. Supports Logistic Regression,
Random Forest, and 1D-CNN models.
"""

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import mysql.connector
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from database import connect, raise_database_error
from routers.models import MODEL_SELECT, serialize_model, fetch_model
from security import require_role
from services import training

router = APIRouter(prefix="/api/predictions", tags=["predictions"])

MODEL_ROLES = ("AI_EXPERT", "DOMAIN_AI_EXPERT", "ADMIN")

PREDICTION_SELECT = """SELECT p.prediction_id, p.model_id, p.application_id, p.predicted_label,
 p.probability, p.decision, p.reason, p.created_at, p.created_by, s.name AS created_by_name
 FROM predictions p
 LEFT JOIN bank_managers s ON s.manager_id = p.created_by"""


class PredictIn(BaseModel):
    applicationId: int
    modelId: int


@router.post("/", status_code=201)
def predict(payload: PredictIn, staff: dict = Depends(require_role(*MODEL_ROLES))):
    """Make a prediction using a trained model on a specific application."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)

        # Verify model exists and is trained
        cursor.execute(MODEL_SELECT + " WHERE m.model_id=%s", (payload.modelId,))
        model = cursor.fetchone()
        if not model:
            raise HTTPException(status_code=404, detail="Model not found.")

        if model["status"] != "TRAINED":
            raise HTTPException(
                status_code=409,
                detail=f"Model is status '{model['status']}', not TRAINED. Cannot make predictions.",
            )

        # Verify application exists
        cursor.execute("SELECT application_id FROM loan_applications WHERE application_id=%s", (payload.applicationId,))
        if not cursor.fetchone():
            raise HTTPException(status_code=404, detail="Application not found.")

        # Load the model artifact and make prediction
        model_path = model["artifact_path"]
        model_store_dir = Path(os.getenv("MODEL_STORE_DIR", "models_store"))
        full_model_path = Path(__file__).resolve().parent.parent / model_store_dir / model_path

        if not full_model_path.exists():
            raise HTTPException(
                status_code=410,
                detail=f"Model artifact not found at {full_model_path}. Retrain the model.",
            )

        # Load model based on algorithm
        algorithm = model["algorithm"]

        if algorithm in ("LOGISTIC_REGRESSION", "RANDOM_FOREST"):
            # Load joblib model
            model_obj = joblib.load(str(full_model_path))

            # The model in the registry is a pipeline (preprocessor + classifier)
            # We need to preprocess the application data
            # Get the application data
            cursor.execute("SELECT * FROM loan_applications WHERE application_id=%s", (payload.applicationId,))
            app = cursor.fetchone()

            # Create a DataFrame from the application data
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

            # Apply the same preprocessing
            # The pipeline in the model should handle this, but we need the feature names
            # For now, use the model directly
            prediction = int(model_obj.predict(df)[0])
            probability = None
            if hasattr(model_obj, "predict_proba"):
                probability = float(model_obj.predict_proba(df)[:, 1][0])
            decision = "APPROVED" if prediction == 1 else "REJECTED"
            reason = f"{algorithm}: {'approved' if prediction == 1 else 'rejected'}"

        elif algorithm == "CNN_1D":
            # CNN model - use state_dict.pt
            import torch
            import torch.nn as nn

            # Load the CNN model architecture
            cnn = training.CNN_1DClassifier(seed=42)
            # Rebuild the model structure
            cnn.model = training._build_model_cnn(cnn, model.get("featureCount", 10))
            # Load state dict
            cnn.model.load_state_dict(torch.load(str(full_model_path), weights_only=True))
            cnn.model.eval()

            # Prepare the application data as a 1D signal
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

            # Get feature names from model config
            feature_names = model.get("config", {}).get("features", ["age", "income", "total_debt", "savings", "loan_amount", "loan_duration", "missed_payments", "income_verified", "has_cdi", "is_married", "number_of_children"])

            # Normalize features and prepare for CNN
            features = df[feature_names].values.astype(float)
            # Add channel dimension: (1, F) -> (1, 1, F) for Conv1d
            features = np.expand_dims(features, axis=0)  # (1, F)
            features = np.expand_dims(features, axis=0)  # (1, 1, F)

            # Convert to tensor and predict
            x = torch.from_numpy(features.astype(np.float32))
            with torch.no_grad():
                cnn_output = cnn.model(x).item()
            probability = float(torch.sigmoid(cnn_output).item())
            prediction = 1 if probability > 0.5 else 0
            decision = "APPROVED" if prediction == 1 else "REJECTED"
            reason = f"CNN_1D: probability={probability:.4f}, {'approved' if prediction == 1 else 'rejected'}"

        else:
            raise HTTPException(status_code=400, detail=f"Algorithm '{algorithm}' not supported for predictions.")

        # Store the prediction in the database
        cursor.execute(
            "INSERT INTO predictions (model_id, application_id, predicted_label, probability, decision, reason, created_by) VALUES (%s, %s, %s, %s, %s, %s, %s)",
            (
                payload.modelId,
                payload.applicationId,
                int(prediction),
                round(probability, 4) if probability is not None else None,
                decision,
                reason,
                staff["managerId"],
            ),
        )
        prediction_id = cursor.lastrowid

        # Update or insert into loan_decisions table
        cursor.execute(
            """INSERT INTO loan_decisions (application_id, model_id, decision, predicted_label, probability, reason, created_at, created_by)
               VALUES (%s, %s, %s, %s, %s, %s, UTC_TIMESTAMP(), %s)
               ON DUPLICATE KEY UPDATE
               decision=VALUES(decision), predicted_label=VALUES(predicted_label),
               probability=VALUES(probability), reason=VALUES(reason), created_at=UTC_TIMESTAMP(), created_by=VALUES(created_by)""",
            (
                payload.applicationId,
                payload.modelId,
                decision,
                int(prediction),
                round(probability, 4) if probability is not None else None,
                reason,
                staff["managerId"],
            ),
        )

        connection.commit()

        return {
            "predictionId": prediction_id,
            "applicationId": payload.applicationId,
            "modelId": payload.modelId,
            "modelName": model["name"],
            "decision": decision,
            "probability": round(probability, 4) if probability is not None else None,
            "reason": reason,
            "modelStatus": model["status"],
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