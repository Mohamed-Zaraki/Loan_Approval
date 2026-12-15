"""Advanced model comparison table endpoint.

Provides a detailed comparison table of all trained models with side-by-side
metrics, enabling the AI workspace to display comparison data for algorithm selection.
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

router = APIRouter(prefix="/api/comparison-table", tags=["comparison-table"])

COMPARISON_TABLE_ROLES = ("AI_EXPERT", "DOMAIN_AI_EXPERT", "ADMIN")


class ComparisonTableIn(BaseModel):
    algorithm: str | None = Field(default=None, description="Filter by algorithm (LR, RF, CNN_1D)")


@router.post("/", status_code=200)
def comparison_table(payload: ComparisonTableIn, staff: dict = Depends(require_role(*COMPARISON_TABLE_ROLES))):
    """Get a detailed comparison table of trained models."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)

        # Build query based on algorithm filter
        query = """SELECT model_id, name, algorithm, status, metrics, config, 
                   artifact_path, created_at, created_by, s.name AS created_by_name
                   FROM models m
                   LEFT JOIN bank_managers s ON s.manager_id = m.created_by"""
        
        conditions = []
        params = []
        
        if payload.algorithm:
            algo_upper = payload.algorithm.upper()
            if algo_upper in ("LOGISTIC_REGRESSION", "RANDOM_FOREST", "CNN_1D"):
                conditions.append("m.algorithm=%s")
                params.append(algo_upper)
        
        if conditions:
            query += " WHERE " + " AND ".join(conditions)
        
        query += " ORDER BY m.created_at DESC"
        params.append(100)  # limit
        
        cursor.execute(query, params)
        models = cursor.fetchall()
        
        # Build comparison table
        table_rows = []
        for model in models:
            metrics = json.loads(model.get("metrics", "{}")) if model.get("metrics") else {}
            config = json.loads(model.get("config", "{}")) if model.get("config") else {}
            
            row = {
                "modelId": model["model_id"],
                "modelName": model["name"],
                "algorithm": model["algorithm"],
                "status": model["status"],
                "metrics": metrics,
                "featureCount": config.get("featureCount", 0) if config else 0,
                "rows": config.get("rows", 0) if config else 0,
                "trainRows": config.get("trainRows", 0) if config else 0,
                "testRows": config.get("testRows", 0) if config else 0,
                "artifact": model.get("artifact_path"),
                "createdAt": model.get("created_at").isoformat() if model.get("created_at") else None,
                "createdBy": model.get("created_by_name"),
            }
            table_rows.append(row)
        
        return {
            "algorithmFilter": payload.algorithm,
            "modelCount": len(table_rows),
            "table": table_rows,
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