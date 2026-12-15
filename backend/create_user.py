"""Create or update a staff login for one of the LoanFlow workspaces.

Examples
--------
    python backend/create_user.py --email admin@bank.example --name "Sarah Connor" --role ADMIN
    python backend/create_user.py --email rules@bank.example --name "Nadia Haddad" --role DOMAIN_EXPERT
    python backend/create_user.py --email ai@bank.example --name "Yacine Belkacem" --role AI_EXPERT
    python backend/create_user.py --email review@bank.example --name "Sofia Meriem" --role DOMAIN_AI_EXPERT

Passwords are prompted twice and stored only as an Argon2id hash. Use
``--update`` to change the role or reset the password of an existing account.
"""

from __future__ import annotations

import argparse
import getpass
import os
import re
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv
from pwdlib import PasswordHash

load_dotenv(Path(__file__).with_name(".env"))

ROLES = ("ADMIN", "DOMAIN_EXPERT", "AI_EXPERT", "DOMAIN_AI_EXPERT")
MIN_PASSWORD_LENGTH = 12


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Create or update a LoanFlow staff account.")
    parser.add_argument("--email", required=True, help="Login email address.")
    parser.add_argument(
        "--name",
        help="Full name (required for a new account).",
    )
    parser.add_argument(
        "--role",
        required=True,
        choices=ROLES,
        help="Workspace the account can enter.",
    )
    parser.add_argument(
        "--update",
        action="store_true",
        help="Update an existing account instead of failing on a duplicate email.",
    )
    parser.add_argument(
        "--password",
        help="Password (omit to be prompted without echoing).",
    )
    return parser.parse_args()


def read_password(provided: str | None) -> str:
    if provided:
        password = provided
        confirm = provided
    else:
        password = getpass.getpass(f"New password ({MIN_PASSWORD_LENGTH}+ characters): ")
        confirm = getpass.getpass("Confirm password: ")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise SystemExit(f"Use a password with at least {MIN_PASSWORD_LENGTH} characters.")
    if password != confirm:
        raise SystemExit("Passwords did not match.")
    return password


def main() -> None:
    args = parse_args()
    email = args.email.strip().lower()
    name = (args.name or "").strip()

    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise SystemExit("Enter a valid email address.")
    if not args.update and len(name) < 2:
        raise SystemExit("--name is required when creating an account.")
    if args.name is not None and len(name) < 2:
        raise SystemExit("Enter the account holder's full name.")

    password = read_password(args.password)
    password_hash = PasswordHash.recommended().hash(password)

    config = {
        "host": os.getenv("DB_HOST", "127.0.0.1"),
        "port": int(os.getenv("DB_PORT", "3306")),
        "user": os.getenv("DB_USER", "root"),
        "password": os.getenv("DB_PASSWORD", ""),
        "database": os.getenv("DB_NAME", "loan_approval_db"),
    }
    connection = mysql.connector.connect(**config)
    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute(
            "SELECT manager_id FROM bank_managers WHERE email=%s",
            (email,),
        )
        existing = cursor.fetchone()

        if existing and not args.update:
            raise SystemExit(
                "That email already has an account. Re-run with --update to change it."
            )

        if existing:
            cursor.execute(
                """UPDATE bank_managers
                   SET name=%s, role=%s, password_hash=%s, is_active=TRUE
                   WHERE manager_id=%s""",
                (name or None, args.role, password_hash, existing["manager_id"]),
            )
            action = "updated"
        else:
            cursor.execute(
                """INSERT INTO bank_managers (name, email, password_hash, role, is_active)
                   VALUES (%s, %s, %s, %s, TRUE)""",
                (name, email, password_hash, args.role),
            )
            action = "created"

        connection.commit()
        print(f"Account {action}: {name or email} <{email}> - role {args.role}.")
    finally:
        cursor.close()
        connection.close()


if __name__ == "__main__":
    main()
