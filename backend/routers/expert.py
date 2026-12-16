"""Expert workspace authentication and prediction review endpoints.

Expert sign-in uses the same ``bank_managers`` accounts and Argon2id hashes as
the manager login, but the selected role door must match the account role:
domain -> DOMAIN_EXPERT, ai -> AI_EXPERT, hybrid -> DOMAIN_AI_EXPERT. Admin
accounts are refused at this door.
"""

import os
import re
from typing import Literal

import mysql.connector
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field
from pwdlib.exceptions import UnknownHashError

from database import connect, raise_database_error
from routers.predictions import (
    PREDICTION_SELECT,
    fetch_prediction,
    parse_prediction_id,
    serialize_prediction,
)
from security import (
    SESSION_COOKIE,
    SESSION_HOURS,
    cookie_samesite,
    cookie_secure,
    create_session_token,
    password_hasher,
    require_role,
)

router = APIRouter(prefix="/api/expert", tags=["expert"])

EXPERT_ROLES = ("DOMAIN_EXPERT", "AI_EXPERT", "DOMAIN_AI_EXPERT")
ACCESS_ROLES = (*EXPERT_ROLES, "ADMIN")

TRACK_ROLES = {
    "domain": "DOMAIN_EXPERT",
    "ai": "AI_EXPERT",
    "hybrid": "DOMAIN_AI_EXPERT",
}
ROLE_TRACKS = {role: track for track, role in TRACK_ROLES.items()}
TRACK_LABELS = {
    "domain": "Domain Expert",
    "ai": "AI Expert",
    "hybrid": "Domain + AI Expert",
}


class ExpertLoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)
    track: Literal["domain", "ai", "hybrid"]


class ReviewIn(BaseModel):
    model_config = ConfigDict(extra="ignore")

    decision: Literal["agree", "disagree"]
    domainMeaningfulness: Literal[
        "meaningful", "needs-context", "not-meaningful"
    ] | None = None
    status: Literal["pending", "validated", "flagged"]
    note: str = ""


def model_metadata() -> dict:
    return {
        "name": os.getenv("EXPERT_MODEL_NAME", "loan-risk").strip() or "loan-risk",
        "version": os.getenv("EXPERT_MODEL_VERSION", "v1.4").strip() or "v1.4",
        "environment": os.getenv("EXPERT_MODEL_ENVIRONMENT", "staging").strip()
        or "staging",
    }


def expert_session_payload(email: str, name: str, track: str) -> dict:
    return {
        "email": email,
        "name": name,
        "role": "expert",
        "track": track,
        "model": model_metadata(),
    }


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=SESSION_HOURS * 60 * 60,
        httponly=True,
        secure=cookie_secure(),
        samesite=cookie_samesite(),
        path="/api",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE,
        path="/api",
        httponly=True,
        secure=cookie_secure(),
        samesite=cookie_samesite(),
    )


@router.post("/auth/login")
def expert_login(payload: ExpertLoginIn, response: Response):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT manager_id, name, email, password_hash, role, is_active "
            "FROM bank_managers WHERE email=%s",
            (payload.email.strip().lower(),),
        )
        staff = cursor.fetchone()

        password_ok = False
        if staff and staff["password_hash"]:
            try:
                password_ok = password_hasher.verify(
                    payload.password, staff["password_hash"]
                )
            except UnknownHashError:
                password_ok = False
        if not password_ok:
            raise HTTPException(
                status_code=401, detail="Incorrect email or password."
            )
        if not staff["is_active"]:
            raise HTTPException(
                status_code=403,
                detail="This account has been deactivated. Contact an administrator.",
            )

        role = staff["role"] or "ADMIN"
        expected_role = TRACK_ROLES[payload.track]
        if role == "ADMIN":
            raise HTTPException(
                status_code=403,
                detail=(
                    "Administrator accounts cannot sign in through the expert "
                    "door. Use the manager sign-in page."
                ),
            )
        if role != expected_role:
            raise HTTPException(
                status_code=403,
                detail=(
                    f"This account is not assigned to the {TRACK_LABELS[payload.track]} "
                    "workspace. Sign in through the door that matches your role."
                ),
            )

        token = create_session_token(staff["manager_id"], role)
        set_session_cookie(response, token)
        return expert_session_payload(
            staff["email"] or payload.email.strip().lower(),
            staff["name"],
            payload.track,
        )
    except HTTPException:
        raise
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.get("/auth/me")
def expert_me(staff: dict = Depends(require_role(*EXPERT_ROLES))):
    track = ROLE_TRACKS[staff["role"]]
    return expert_session_payload(staff["email"], staff["name"], track)


@router.post("/auth/logout", status_code=204)
def expert_logout(response: Response):
    clear_session_cookie(response)


@router.get("/models/{model_ref}/predictions")
def list_model_predictions(
    model_ref: str, staff: dict = Depends(require_role(*ACCESS_ROLES))
):
    """Return stored predictions for every model or for one registry model."""
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        model_id = None
        if model_ref != "all":
            match = re.fullmatch(r"(?:model-)?(\d+)", model_ref.strip())
            if not match:
                raise HTTPException(status_code=404, detail="Model not found.")
            model_id = int(match.group(1))
            cursor.execute(
                "SELECT model_id FROM models WHERE model_id=%s", (model_id,)
            )
            if not cursor.fetchone():
                raise HTTPException(status_code=404, detail="Model not found.")

        query = PREDICTION_SELECT
        params: tuple = ()
        if model_id is not None:
            query += " WHERE p.model_id=%s"
            params = (model_id,)
        query += " ORDER BY p.created_at DESC, p.prediction_id DESC"
        cursor.execute(query, params)
        return {"items": [serialize_prediction(row) for row in cursor.fetchall()]}
    except HTTPException:
        raise
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.put("/predictions/{prediction_id}/review")
def review_prediction(
    prediction_id: str,
    payload: ReviewIn,
    staff: dict = Depends(require_role(*ACCESS_ROLES)),
):
    """Record an expert interpretation review on a stored prediction."""
    note = payload.note.strip()
    if (payload.decision == "disagree" or payload.status == "flagged") and not note:
        raise HTTPException(
            status_code=422,
            detail=(
                "Add an interpretation note when you disagree or flag a prediction "
                "for retraining."
            ),
        )
    numeric_id = parse_prediction_id(prediction_id)

    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        fetch_prediction(cursor, numeric_id)
        cursor.execute(
            """UPDATE predictions
               SET previous_review_status=COALESCE(review_status, 'pending'),
                   review_decision=%s, domain_meaningfulness=%s, review_note=%s,
                   review_status=%s, reviewed_by=%s, reviewed_at=UTC_TIMESTAMP()
               WHERE prediction_id=%s""",
            (
                payload.decision,
                payload.domainMeaningfulness,
                note or None,
                payload.status,
                staff["managerId"],
                numeric_id,
            ),
        )
        connection.commit()
        return {"prediction": serialize_prediction(fetch_prediction(cursor, numeric_id))}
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
