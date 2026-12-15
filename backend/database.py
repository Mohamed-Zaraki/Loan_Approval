"""Shared MySQL helpers.

Kept in its own module so the API routers can open a connection without
importing ``main`` (which would create a circular import).
"""

import os
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv
from fastapi import HTTPException

# Works whether the process starts in the repository root or in backend/.
load_dotenv()
load_dotenv(Path(__file__).with_name(".env"))


def connect():
    return mysql.connector.connect(
        host=os.getenv("DB_HOST", "127.0.0.1"),
        port=int(os.getenv("DB_PORT", "3306")),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD", ""),
        database=os.getenv("DB_NAME", "loan_approval_db"),
    )


def raise_database_error(exc: mysql.connector.Error):
    raise HTTPException(status_code=503, detail=f"Database error: {exc.msg}")
