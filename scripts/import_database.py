"""Provision a MySQL database for LoanFlow.

The SQL files in ``sql/`` were written for a database called
``loan_approval_db`` and contain ``CREATE DATABASE`` / ``USE`` statements.
Railway calls its database ``railway`` (and the name can differ anywhere), so
this script strips those statements and applies every file to the database you
pass with ``--database``.

Connection settings come from the same variables the API uses, with a fallback
to the variables Railway injects for a MySQL service:

    DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME
    MYSQLHOST / MYSQLPORT / MYSQLUSER / MYSQLPASSWORD / MYSQLDATABASE

Usage (from the repository root):

    python scripts/import_database.py --database railway
    python scripts/import_database.py --database railway --no-seed
    python scripts/import_database.py --database railway --force
    python scripts/import_database.py --database railway \
        --manager-email manager@example.com --manager-name "Sarah Connor"
    python scripts/import_database.py --database railway --verify-only

Exit codes: 0 success, 1 failure, 2 refused because the database is not empty.
"""

from __future__ import annotations

import argparse
import getpass
import os
import re
import sys
from pathlib import Path

import mysql.connector
from dotenv import load_dotenv
from pwdlib import PasswordHash

ROOT = Path(__file__).resolve().parent.parent
SQL_DIR = ROOT / "sql"
DEFAULT_DATABASE = "loan_approval_db"
COUNTED_TABLES = ("bank_managers", "applicants", "loan_applications", "loan_decisions")
EMAIL_PATTERN = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")

# Statements that would switch the import to the hardcoded database name.
TARGET_PATTERN = re.compile(
    r"^\s*(CREATE\s+DATABASE|DROP\s+DATABASE|USE)\b", re.IGNORECASE
)


def load_environment() -> None:
    """Load local env files without overriding variables already set."""
    for candidate in (ROOT / "backend" / ".env", ROOT / ".env"):
        if candidate.is_file():
            load_dotenv(candidate, override=False)


def setting(*names: str, default: str = "") -> str:
    """Return the first non-empty environment variable among ``names``."""
    for name in names:
        value = os.getenv(name)
        if value:
            return value
    return default


def connection_kwargs(database: str | None) -> dict:
    kwargs = {
        "host": setting("DB_HOST", "MYSQLHOST", default="127.0.0.1"),
        "port": int(setting("DB_PORT", "MYSQLPORT", default="3306")),
        "user": setting("DB_USER", "MYSQLUSER", default="root"),
        "password": setting("DB_PASSWORD", "MYSQLPASSWORD", default=""),
        "connection_timeout": 20,
    }
    if database:
        kwargs["database"] = database
    return kwargs


def split_statements(script: str) -> list[str]:
    """Split a MySQL script on semicolons, ignoring quotes and comments."""
    statements: list[str] = []
    buffer: list[str] = []
    index, length = 0, len(script)
    quote: str | None = None

    while index < length:
        char = script[index]

        if quote:
            buffer.append(char)
            if char == "\\" and quote in ("'", '"') and index + 1 < length:
                buffer.append(script[index + 1])
                index += 2
                continue
            if char == quote:
                if index + 1 < length and script[index + 1] == quote:
                    buffer.append(script[index + 1])
                    index += 2
                    continue
                quote = None
            index += 1
            continue

        if char in ("'", '"', "`"):
            quote = char
            buffer.append(char)
            index += 1
            continue

        if char == "-" and script.startswith("--", index) and (
            index + 2 >= length or script[index + 2] in " \t\r\n"
        ):
            newline = script.find("\n", index)
            index = length if newline == -1 else newline + 1
            buffer.append("\n")
            continue

        if char == "#":
            newline = script.find("\n", index)
            index = length if newline == -1 else newline + 1
            buffer.append("\n")
            continue

        if char == "/" and script.startswith("/*", index):
            end = script.find("*/", index + 2)
            index = length if end == -1 else end + 2
            buffer.append(" ")
            continue

        if char == ";":
            statement = "".join(buffer).strip()
            if statement:
                statements.append(statement)
            buffer = []
            index += 1
            continue

        buffer.append(char)
        index += 1

    trailing = "".join(buffer).strip()
    if trailing:
        statements.append(trailing)
    return statements


def apply_script(cursor, path: Path, *, verbose: bool) -> int:
    """Execute one SQL file against the current connection."""
    executed = 0
    for statement in split_statements(path.read_text(encoding="utf-8")):
        if TARGET_PATTERN.match(statement):
            if verbose:
                head = " ".join(statement.split())[:70]
                print(f"  skipped (hardcoded target): {head}")
            continue
        try:
            cursor.execute(statement)
        except mysql.connector.Error as exc:
            head = " ".join(statement.split())[:120]
            raise SystemExit(f"Failed in {path.name}: {exc}\n  Statement: {head}") from exc
        executed += 1
    return executed


def connect(database: str):
    """Connect to a database, turning driver errors into a readable failure."""
    try:
        return mysql.connector.connect(**connection_kwargs(database))
    except mysql.connector.Error as exc:
        host = setting("DB_HOST", "MYSQLHOST", default="127.0.0.1")
        port = setting("DB_PORT", "MYSQLPORT", default="3306")
        raise SystemExit(
            f"Cannot connect to `{database}` at {host}:{port} - {exc}"
        ) from exc


def database_is_reachable(database: str) -> bool:
    try:
        connection = mysql.connector.connect(**connection_kwargs(database))
    except mysql.connector.Error:
        return False
    connection.close()
    return True


def ensure_database(database: str) -> None:
    """Create the target database when it does not exist yet."""
    try:
        connection = mysql.connector.connect(**connection_kwargs(None))
    except mysql.connector.Error as exc:
        raise SystemExit(
            f"Cannot reach MySQL at {setting('DB_HOST', 'MYSQLHOST', default='127.0.0.1')}:"
            f"{setting('DB_PORT', 'MYSQLPORT', default='3306')} - {exc}"
        ) from exc

    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS `{database}` "
                "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
            )
        except mysql.connector.Error as exc:
            if not database_is_reachable(database):
                raise SystemExit(
                    f"Cannot create database `{database}` ({exc}). Create it in the "
                    "provider dashboard, or use a user with CREATE privileges."
                ) from exc
    finally:
        connection.close()


def list_tables(cursor, database: str) -> list[str]:
    cursor.execute(
        "SELECT table_name FROM information_schema.tables "
        "WHERE table_schema = %s AND table_type = 'BASE TABLE' "
        "ORDER BY table_name",
        (database,),
    )
    return [row[0] for row in cursor.fetchall()]


def verify(database: str) -> bool:
    """Print row counts and integrity checks for the target database."""
    connection = connect(database)
    cursor = connection.cursor()
    ok = True
    try:
        print(f"Verifying `{database}`")
        for table in COUNTED_TABLES:
            try:
                cursor.execute(f"SELECT COUNT(*) FROM `{table}`")
                print(f"  {table:<20} {cursor.fetchone()[0]:>4} rows")
            except mysql.connector.Error:
                print(f"  {table:<20} MISSING")
                ok = False

        # The schema changed from `age` to `date_of_birth` in Task #56. Accept
        # both so this script works on old and new databases.
        cursor.execute(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = %s AND table_name = 'applicants' "
            "AND column_name IN ('age', 'date_of_birth')",
            (database,),
        )
        applicant_columns = {row[0] for row in cursor.fetchall()}

        if "date_of_birth" in applicant_columns:
            cursor.execute(
                "SELECT COUNT(*) FROM information_schema.check_constraints "
                "WHERE constraint_schema = %s AND constraint_name = 'chk_applicant_dob'",
                (database,),
            )
            dob_check = cursor.fetchone()[0]
            print(
                f"  {'date of birth check':<20} "
                f"{'present' if dob_check else 'MISSING'}"
            )
            ok = ok and bool(dob_check)

            cursor.execute(
                "SELECT COUNT(*) FROM applicants "
                "WHERE date_of_birth > CURDATE() "
                "OR TIMESTAMPDIFF(YEAR, date_of_birth, CURDATE()) NOT BETWEEN 18 AND 120"
            )
            invalid = cursor.fetchone()[0]
            label = "applicants outside 18-120"
        elif "age" in applicant_columns:
            cursor.execute(
                "SELECT COUNT(*) FROM information_schema.check_constraints "
                "WHERE constraint_schema = %s AND constraint_name = 'chk_applicant_age'",
                (database,),
            )
            age_check = cursor.fetchone()[0]
            print(
                f"  {'age check 18-120':<20} "
                f"{'present' if age_check else 'MISSING'}"
            )
            ok = ok and bool(age_check)

            cursor.execute("SELECT COUNT(*) FROM applicants WHERE age < 18 OR age > 120")
            invalid = cursor.fetchone()[0]
            label = "applicants outside 18-120"
        else:
            print(f"  {'applicant age column':<20} MISSING")
            invalid = 0
            label = ""

        if invalid:
            print(f"  {label}: {invalid}")
            ok = False

        cursor.execute("SELECT COUNT(*) FROM bank_managers WHERE password_hash IS NULL")
        without_login = cursor.fetchone()[0]
        print(f"  {'managers without a password':<20} {without_login}")
        if without_login:
            print(
                "  note: add one with --manager-email and --manager-name "
                "(the seeded rows have no credentials)."
            )
    finally:
        cursor.close()
        connection.close()
    return ok


def upsert_manager(database: str, email: str, name: str | None, password: str) -> str:
    """Create or update a manager login, storing only an Argon2 hash."""
    email = email.strip().lower()
    if not EMAIL_PATTERN.fullmatch(email):
        raise SystemExit("Enter a valid manager email address.")
    if len(password) < 12:
        raise SystemExit("Use a manager password with at least 12 characters.")

    connection = connect(database)
    cursor = connection.cursor(dictionary=True)
    try:
        password_hash = PasswordHash.recommended().hash(password)
        cursor.execute(
            "SELECT manager_id, name FROM bank_managers WHERE email = %s", (email,)
        )
        existing = cursor.fetchone()

        if existing:
            cursor.execute(
                "UPDATE bank_managers SET password_hash = %s WHERE manager_id = %s",
                (password_hash, existing["manager_id"]),
            )
            action = f"updated the password for {existing['name']} <{email}>"
        elif name:
            cursor.execute(
                "SELECT manager_id FROM bank_managers "
                "WHERE name = %s AND email IS NULL LIMIT 1",
                (name,),
            )
            seeded = cursor.fetchone()
            if seeded:
                cursor.execute(
                    "UPDATE bank_managers SET email = %s, password_hash = %s "
                    "WHERE manager_id = %s",
                    (email, password_hash, seeded["manager_id"]),
                )
                action = f"attached credentials to the seeded manager {name} <{email}>"
            else:
                cursor.execute(
                    "INSERT INTO bank_managers (name, email, password_hash) "
                    "VALUES (%s, %s, %s)",
                    (name, email, password_hash),
                )
                action = f"created the manager {name} <{email}>"
        else:
            raise SystemExit(
                "No manager has that email. Pass --manager-name to create one."
            )

        connection.commit()
        return action
    finally:
        cursor.close()
        connection.close()


def prompt_password() -> str:
    password = getpass.getpass("Manager password (12+ characters): ")
    confirm = getpass.getpass("Confirm manager password: ")
    if password != confirm:
        raise SystemExit("Passwords did not match.")
    return password


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Create and fill the LoanFlow MySQL database.",
        epilog=(
            "Connection settings come from DB_* or Railway's MYSQL* variables. "
            "The importer never uses the hardcoded loan_approval_db name."
        ),
    )
    parser.add_argument(
        "--database",
        help="Target database name (default: DB_NAME/MYSQLDATABASE/loan_approval_db).",
    )
    parser.add_argument(
        "--no-seed",
        action="store_true",
        help="Import the schema only, without the demo applicants and decisions.",
    )
    parser.add_argument(
        "--with-migrations",
        action="store_true",
        help="Also apply sql/migrate_*.sql (only for databases created before those fixes).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Allow the import to drop the tables of a non-empty database.",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Only print row counts and integrity checks.",
    )
    parser.add_argument("--manager-email", help="Manager login to create or update.")
    parser.add_argument("--manager-name", help="Full name used when creating a manager.")
    parser.add_argument(
        "--manager-password",
        help="Manager password. Prefer the MANAGER_PASSWORD variable to keep it out "
        "of the shell history; you are prompted when neither is set.",
    )
    parser.add_argument(
        "--quiet", action="store_true", help="Hide per-file progress."
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    load_environment()
    args = parse_args(argv)
    verbose = not args.quiet
    database = args.database or setting(
        "DB_NAME", "MYSQLDATABASE", default=DEFAULT_DATABASE
    )

    if args.verify_only:
        return 0 if verify(database) else 1

    if not re.fullmatch(r"[A-Za-z0-9_]+", database):
        raise SystemExit(
            f"Unsupported database name `{database}`. Use letters, digits and underscores."
        )

    ensure_database(database)

    connection = connect(database)
    cursor = connection.cursor()
    try:
        tables = list_tables(cursor, database)
        if tables and not args.force:
            print(
                f"`{database}` already contains {len(tables)} table(s): "
                f"{', '.join(tables[:8])}{'...' if len(tables) > 8 else ''}"
            )
            print(
                "Refusing to drop them. Re-run with --force to rebuild the schema, "
                "or use --verify-only to inspect the data."
            )
            return 2

        plans = [SQL_DIR / "schema.sql"]
        if not args.no_seed:
            plans.append(SQL_DIR / "seed.sql")
        if args.with_migrations:
            plans.extend(sorted(SQL_DIR.glob("migrate_*.sql")))

        print(f"Importing into `{database}` on "
              f"{setting('DB_HOST', 'MYSQLHOST', default='127.0.0.1')}:"
              f"{setting('DB_PORT', 'MYSQLPORT', default='3306')}")
        total = 0
        for path in plans:
            executed = apply_script(cursor, path, verbose=verbose)
            total += executed
            if verbose:
                print(f"  applied {path.name} ({executed} statements)")
        connection.commit()
        print(f"Schema import complete ({total} statements).")

        if args.manager_email:
            password = (
                args.manager_password
                or os.getenv("MANAGER_PASSWORD")
                or prompt_password()
            )
            print(f"Manager: {upsert_manager(database, args.manager_email, args.manager_name, password)}")
    finally:
        cursor.close()
        connection.close()

    return 0 if verify(database) else 1


if __name__ == "__main__":
    sys.exit(main())
