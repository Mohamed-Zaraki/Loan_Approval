"""Authentication, roles and role guards for the staff workspaces."""

import os
from datetime import datetime, timedelta, timezone
from typing import Literal

import jwt
import mysql.connector
from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, Field
from pwdlib import PasswordHash

from database import connect, raise_database_error

password_hasher = PasswordHash.recommended()
SESSION_COOKIE = "loanflow_manager_session"
SESSION_HOURS = 8

# Staff roles. An applicant is anonymous and never gets a session.
ROLES = ("ADMIN", "DOMAIN_EXPERT", "AI_EXPERT", "DOMAIN_AI_EXPERT")

ROLE_LABELS = {
    "ADMIN": "Administrator",
    "DOMAIN_EXPERT": "Domain Expert",
    "AI_EXPERT": "AI Expert",
    "DOMAIN_AI_EXPERT": "Domain AI Expert",
}

# Interface each role lands on after sign-in. The frontend maps these to routes.
ROLE_WORKSPACES = {
    "ADMIN": "admin",
    "DOMAIN_EXPERT": "domain-expert",
    "AI_EXPERT": "ai-expert",
    "DOMAIN_AI_EXPERT": "domain-ai-expert",
}


def auth_secret() -> str:
    secret = os.getenv("AUTH_SECRET_KEY", "")
    if len(secret) < 32:
        raise HTTPException(
            status_code=503,
            detail=(
                "Staff authentication is not configured: set AUTH_SECRET_KEY "
                "to at least 32 characters (see backend/.env.example)."
            ),
        )
    return secret


def cookie_secure() -> bool:
    return os.getenv("COOKIE_SECURE", "false").strip().lower() in {"1", "true", "yes", "on"}


def create_session_token(manager_id: int, role: str) -> str:
    expires = datetime.now(timezone.utc) + timedelta(hours=SESSION_HOURS)
    return jwt.encode(
        {"sub": str(manager_id), "exp": expires, "role": role},
        auth_secret(),
        algorithm="HS256",
    )


def cookie_samesite() -> Literal["lax", "strict", "none"]:
    value = os.getenv("COOKIE_SAMESITE", "lax").strip().lower()
    return value if value in {"lax", "strict", "none"} else "lax"


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


def staff_session(manager_id: int, email: str, name: str, role: str) -> dict:
    return {
        "managerId": manager_id,
        "email": email,
        "name": name,
        # The role comes from the database, never from the request, so a client
        # cannot grant itself another workspace.
        "role": role,
        "roleLabel": ROLE_LABELS.get(role, role),
        "workspace": ROLE_WORKSPACES.get(role, "admin"),
    }


def current_staff(request: Request) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Sign-in required.")
    try:
        claims = jwt.decode(token, auth_secret(), algorithms=["HS256"])
        manager_id = int(claims["sub"])
    except (jwt.InvalidTokenError, KeyError, TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Session expired. Sign in again.")

    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            "SELECT manager_id, name, email, role, is_active FROM bank_managers "
            "WHERE manager_id=%s AND password_hash IS NOT NULL",
            (manager_id,),
        )
        staff = cursor.fetchone()
        if not staff:
            raise HTTPException(status_code=401, detail="This account is no longer available.")
        if not staff["is_active"]:
            raise HTTPException(
                status_code=401,
                detail="This account has been deactivated. Contact an administrator.",
            )
        return staff_session(
            staff["manager_id"], staff["email"], staff["name"], staff["role"] or "ADMIN"
        )
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


def require_role(*allowed: str):
    """Only the listed roles may reach the endpoint (401 when signed out, 403 otherwise)."""

    def dependency(staff: dict = Depends(current_staff)) -> dict:
        if staff["role"] not in allowed:
            required = ", ".join(ROLE_LABELS.get(role, role) for role in allowed)
            raise HTTPException(
                status_code=403,
                detail=(
                    f"Access denied: this workspace is reserved for {required}. "
                    f"You are signed in as {staff['roleLabel']}."
                ),
            )
        return staff

    return dependency
