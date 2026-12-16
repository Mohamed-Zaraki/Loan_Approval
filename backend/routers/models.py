"""Model registry and supervised training for the AI workspace.

Training runs inside FastAPI's synchronous route thread: the threadpool worker
is the background worker, the event loop stays free, and the deterministic row
cap (``MAX_TRAIN_ROWS``) bounds how long a request can occupy it. Both
algorithms of a request share one encoded matrix and one stratified split, so
their metrics are directly comparable.
"""

import json
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

import joblib
import mysql.connector
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from database import connect, raise_database_error
from routers.datasets import DATASET_ROLES, fetch_dataset, storage_dir
from security import require_role
from services import training

router = APIRouter(prefix="/api/models", tags=["models"])

MODEL_ROLES = DATASET_ROLES

BACKEND_DIR = Path(__file__).resolve().parent.parent

MODEL_SELECT = """SELECT m.model_id, m.name, m.algorithm, m.dataset_id, m.dataset_name,
 m.target_column, m.status, m.metrics, m.config, m.explainability, m.epoch_history,
 m.artifact_path, m.error_message, m.trained_at, m.created_at, m.updated_at,
 m.created_by, s.name AS created_by_name
 FROM models m
 LEFT JOIN bank_managers s ON s.manager_id = m.created_by"""


class TrainIn(BaseModel):
    datasetId: int
    algorithms: list[str] = Field(
        default_factory=lambda: ["LOGISTIC_REGRESSION", "RANDOM_FOREST"]
    )
    name: str | None = Field(default=None, max_length=150)
    target: str | None = Field(default=None, max_length=64)
    testSize: float = 0.2
    seed: int | None = None


def model_store_dir() -> Path:
    configured = os.getenv("MODEL_STORE_DIR", "models_store").strip() or "models_store"
    path = Path(configured)
    if not path.is_absolute():
        path = BACKEND_DIR / path
    return path


def json_column(value):
    """MySQL returns JSON columns as text or as parsed objects, depending."""
    if value is None:
        return None
    if isinstance(value, (dict, list)):
        return value
    return json.loads(value)


def serialize_model(row: dict) -> dict:
    return {
        "modelId": row["model_id"],
        "name": row["name"],
        "algorithm": row["algorithm"],
        "algorithmLabel": training.ALGORITHMS.get(row["algorithm"], row["algorithm"]),
        "datasetId": row["dataset_id"],
        "datasetName": row["dataset_name"],
        "targetColumn": row["target_column"],
        "status": row["status"],
        "metrics": json_column(row["metrics"]),
        "config": json_column(row["config"]),
        "explainability": json_column(row["explainability"]),
        "epochHistory": json_column(row["epoch_history"]),
        "artifact": row["artifact_path"],
        "errorMessage": row["error_message"],
        "trainedAt": row["trained_at"].isoformat() if row["trained_at"] else None,
        "createdBy": row["created_by_name"] or None,
        "createdAt": row["created_at"].isoformat() if row["created_at"] else None,
        "updatedAt": row["updated_at"].isoformat() if row["updated_at"] else None,
    }


def fetch_model(cursor, model_id: int) -> dict:
    cursor.execute(MODEL_SELECT + " WHERE m.model_id=%s", (model_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Model not found.")
    return row


def dataset_file(cursor, dataset_id: int) -> tuple[dict, Path]:
    row = fetch_dataset(cursor, dataset_id)
    path = storage_dir() / row["stored_filename"]
    if not path.exists():
        raise HTTPException(
            status_code=410,
            detail="The dataset file is no longer available. Upload it again.",
        )
    return row, path


def model_name(dataset_name: str, algorithm: str) -> str:
    label = training.ALGORITHMS.get(algorithm, algorithm)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M")
    return f"{dataset_name} - {label} ({stamp})"[:150]


def validate_request(payload: TrainIn, dataset: dict) -> tuple[list[str], str]:
    algorithms = []
    for algorithm in payload.algorithms:
        code = algorithm.strip().upper()
        if code not in training.ALGORITHMS:
            supported = ", ".join(training.ALGORITHMS)
            raise HTTPException(
                status_code=400,
                detail=f"Unknown algorithm '{algorithm}'. Supported: {supported}.",
            )
        if code not in algorithms:
            algorithms.append(code)
    if not algorithms:
        raise HTTPException(
            status_code=400,
            detail="Select at least one algorithm to train.",
        )
    if not 0.1 <= payload.testSize <= 0.5:
        raise HTTPException(
            status_code=400,
            detail="testSize must be between 0.1 and 0.5 (10% to 50% of the rows).",
        )
    target = (payload.target or dataset["target_column"] or "").strip()
    if not target:
        raise HTTPException(status_code=400, detail="A target column is required.")
    return algorithms, target


@router.get("/algorithms")
def list_algorithms(staff: dict = Depends(require_role(*MODEL_ROLES))):
    """Algorithms the AI Expert can train from the workspace."""
    return {
        "items": [
            {
                "algorithm": code,
                "label": label,
                "family": "supervised",
                # CNN_1D needs the optional PyTorch dependency.
                "available": code != "CNN_1D" or training.torch_available(),
            }
            for code, label in training.ALGORITHMS.items()
        ]
    }


@router.post("/train", status_code=201)
def train_models(payload: TrainIn, staff: dict = Depends(require_role(*MODEL_ROLES))):
    """Train one or more algorithms on one uploaded dataset.

    Every algorithm gets its own registry row: a failure in one does not
    discard the model the other one produced.
    """
    connection = None
    stored_files: list[Path] = []
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        dataset, path = dataset_file(cursor, payload.datasetId)
        algorithms, target = validate_request(payload, dataset)

        try:
            prepared = training.prepare_dataset(
                path,
                dataset["delimiter"],
                dataset["encoding"],
                target,
                seed=payload.seed,
                test_size=payload.testSize,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        directory = model_store_dir()
        directory.mkdir(parents=True, exist_ok=True)

        model_ids = []
        for algorithm in algorithms:
            cursor.execute(
                """INSERT INTO models
                   (name, algorithm, dataset_id, dataset_name, target_column,
                    status, created_by)
                   VALUES (%s,%s,%s,%s,%s,'TRAINING',%s)""",
                (
                    (payload.name or "").strip() or model_name(dataset["name"], algorithm),
                    algorithm,
                    dataset["dataset_id"],
                    dataset["name"],
                    target,
                    staff["managerId"],
                ),
            )
            model_ids.append((cursor.lastrowid, algorithm))
        connection.commit()

        results = []
        for model_id, algorithm in model_ids:
            config = {
                "algorithm": algorithm,
                "target": target,
                "features": prepared["features"],
                "featureCount": len(prepared["featureNames"]),
                "rows": prepared["rows"],
                "trainRows": prepared["trainRows"],
                "testRows": prepared["testRows"],
                "testSize": prepared["testSize"],
                "seed": prepared["seed"],
                "classBalance": prepared["classBalance"],
                "maxTrainRows": training.max_train_rows(),
            }
            try:
                target_path: Path | None = None
                trained = training.train_supervised(
                    prepared, algorithm, artifact_dir=directory
                )
                if trained.get("artifact_path"):
                    # The estimator saved its own artifact (CNN state dict).
                    target_path = Path(trained["artifact_path"])
                    artifact = target_path.name
                else:
                    artifact = f"{uuid.uuid4().hex}_{algorithm.lower()}.joblib"
                    target_path = directory / artifact
                    joblib.dump(trained["pipeline"], target_path)
                stored_files.append(target_path)
                config["hyperparameters"] = trained["hyperparameters"]
                cursor.execute(
                    """UPDATE models
                       SET status='TRAINED', metrics=%s, config=%s,
                           explainability=%s, epoch_history=%s,
                           artifact_path=%s, error_message=NULL,
                           trained_at=UTC_TIMESTAMP()
                       WHERE model_id=%s""",
                    (
                        json.dumps(trained["metrics"]),
                        json.dumps(config),
                        json.dumps(trained["explainability"]),
                        json.dumps(trained.get("epoch_history")),
                        artifact,
                        model_id,
                    ),
                )
            except Exception as exc:  # noqa: BLE001 - report, do not abort siblings
                if target_path is not None:
                    target_path.unlink(missing_ok=True)
                message = (str(exc) or exc.__class__.__name__)[:480]
                cursor.execute(
                    """UPDATE models
                       SET status='FAILED', config=%s, error_message=%s
                       WHERE model_id=%s""",
                    (json.dumps(config), message, model_id),
                )
            connection.commit()
            results.append(serialize_model(fetch_model(cursor, model_id)))

        return {"models": results}
    except HTTPException:
        if connection:
            connection.rollback()
        for file in stored_files:
            file.unlink(missing_ok=True)
        raise
    except mysql.connector.Error as exc:
        if connection:
            connection.rollback()
        for file in stored_files:
            file.unlink(missing_ok=True)
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.get("")
def list_models(
    algorithm: str | None = Query(default=None),
    status: str | None = Query(default=None),
    datasetId: int | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    staff: dict = Depends(require_role(*MODEL_ROLES)),
):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        clauses, params = [], []
        if algorithm:
            clauses.append("m.algorithm=%s")
            params.append(algorithm.strip().upper())
        if status:
            clauses.append("m.status=%s")
            params.append(status.strip().upper())
        if datasetId is not None:
            clauses.append("m.dataset_id=%s")
            params.append(datasetId)
        query = MODEL_SELECT
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " ORDER BY m.model_id DESC LIMIT %s"
        params.append(limit)
        cursor.execute(query, tuple(params))
        return {"items": [serialize_model(row) for row in cursor.fetchall()]}
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.get("/{model_id}")
def get_model(model_id: int, staff: dict = Depends(require_role(*MODEL_ROLES))):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        return {"model": serialize_model(fetch_model(cursor, model_id))}
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()
