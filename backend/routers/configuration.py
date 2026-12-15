"""Packaging and documentation for the AI workspace.

Configuration documentation, demo accounts, and setup instructions for the
LoanFlow AI workspace deployment.
"""

import json
from pathlib import Path

from fastapi import APIRouter, Depends

router = APIRouter(prefix="/api/configuration", tags=["configuration"])

CONFIG_ROLES = ("AI_EXPERT", "DOMAIN_AI_EXPERT", "ADMIN")


@router.get("/docs")
def configuration_docs():
    """Configuration documentation for the AI workspace."""
    return {
        "configuration": {
            "database": {
                "host": "127.0.0.1 (or Azure MySQL hostname)",
                "port": 3306,
                "database": "loan_approval_db",
                "user": "root (or Azure admin)",
            },
            "auth": {
                "secret_key_min_length": 32,
                "cookie_secure": "False for HTTP, True for HTTPS",
                "cookie_samesite": "lax (or none for cross-site)",
            },
            "ai_workspace": {
                "model_store_dir": "models_store (relative to backend/)",
                "max_train_rows": 20000,
                "train_seed": 42,
                "enable_cnn": 0,
                "dataset_max_bytes": 10485760,
                "dataset_upload_dir": "uploads/datasets",
            },
            "algorithms": {
                "logistic_regression": "Logistic regression with L2 regularization",
                "random_forest": "Random forest with 300 trees",
                "cnn_1d": "1D Convolutional Neural Network (PyTorch CPU)",
            },
            "endpoints": {
                "model_training": "POST /api/models/train",
                "model_list": "GET /api/models",
                "predictions": "POST /api/predictions",
                "remarks": "POST /api/remarks",
                "comparison": "GET /api/comparison",
                "comparison_table": "GET /api/comparison-table",
            },
            "data": {
                "dataset_generator": "scripts/generate_dataset.py (seed: 20261215)",
                "max_csv_size": "10 MB (configurable via DATASET_MAX_BYTES)",
                "supported_formats": ".csv only",
            },
            "roles": {
                "admin": "Full access, manages users and system config",
                "domain_expert": "Rule management (create/edit/evaluate)",
                "ai_expert": "Dataset upload, inspection, EDA, model training",
                "domain_ai_expert": "Combined access (Admin + AI Expert)",
            },
        },
        "demo_accounts": {
            "admin": {
                "email": "admin.test@loanflow.local",
                "password": "TestOnly!2026xyz",
                "role": "ADMIN",
                "description": "Full access administrator",
            },
            "domain_expert": {
                "email": "rules.test@loanflow.local",
                "password": "TestOnly!2026xyz",
                "role": "DOMAIN_EXPERT",
                "description": "Rule creation and editing",
            },
            "ai_expert": {
                "email": "ai.test@loanflow.local",
                "password": "TestOnly!2026xyz",
                "role": "AI_EXPERT",
                "description": "Dataset upload and model training",
            },
        },
        "quick_start": {
            "steps": [
                "1. Clone the repository",
                "2. Run: python -m pip install -r backend/requirements.txt",
                "3. Copy backend/.env.example to backend/.env and configure",
                "4. Run: cd backend && .venv\\Scripts\\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8012",
                "5. Login at http://127.0.0.1:8012/api/auth/login",
                "6. Upload a CSV dataset via POST /api/datasets",
                "7. Train a model via POST /api/models/train",
                "8. Make predictions via POST /api/predictions",
            ],
        },
    }


@router.get("/demo-accounts")
def demo_accounts():
    """Demo account credentials for testing."""
    return {
        "demo_accounts": {
            "admin": {
                "email": "admin.test@loanflow.local",
                "password": "TestOnly!2026xyz",
                "role": "ADMIN",
                "description": "Full access administrator - can manage users, rules, and models",
            },
            "domain_expert": {
                "email": "rules.test@loanflow.local",
                "password": "TestOnly!2026xyz",
                "role": "DOMAIN_EXPERT",
                "description": "Can create/edit rules and evaluate applications",
            },
            "ai_expert": {
                "email": "ai.test@loanflow.local",
                "password": "TestOnly!2026xyz",
                "role": "AI_EXPERT",
                "description": "Can upload datasets, inspect data, and train models",
            },
        },
        "note": "Passwords are Argon2 hashes. Demo accounts are pre-created in the database.",
    }