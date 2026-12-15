"""Dataset upload and validation for the AI workspace.

A CSV is validated before it reaches the database: extension, MIME type, size,
encoding, delimiter, header quality and the presence of a target column. The
file is written under a UUID name in a gitignored folder and is never served
back directly; the row keeps only the metadata and the parsing result.
"""

import csv
import io
import os
import uuid
from pathlib import Path

import mysql.connector
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile

from database import connect, raise_database_error
from security import require_role

router = APIRouter(prefix="/api/datasets", tags=["datasets"])

DATASET_ROLES = ("AI_EXPERT", "DOMAIN_AI_EXPERT", "ADMIN")

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_MAX_BYTES = 10 * 1024 * 1024

# Browsers disagree on the MIME type of a CSV file, so the common ones are
# accepted. The extension and the content checks remain the real gate.
ALLOWED_MIME_TYPES = {
    "text/csv",
    "application/csv",
    "text/plain",
    "application/vnd.ms-excel",
    "application/octet-stream",
}

# Column names recognised as the label. The first match becomes the target.
TARGET_ALIASES = (
    "approved",
    "loan_approved",
    "approval",
    "approval_status",
    "loan_status",
    "status",
    "target",
    "label",
    "class",
    "default",
    "credit_risk",
    "risk",
)

DATASET_SELECT = """SELECT d.dataset_id, d.name, d.original_filename, d.stored_filename,
 d.size_bytes, d.row_count, d.column_count, d.delimiter, d.encoding,
 d.target_column, d.status, d.error_message, d.created_at, d.updated_at,
 d.uploaded_by, m.name AS uploaded_by_name
 FROM datasets d
 LEFT JOIN bank_managers m ON m.manager_id = d.uploaded_by"""


def max_bytes() -> int:
    try:
        return max(1024, int(os.getenv("DATASET_MAX_BYTES", DEFAULT_MAX_BYTES)))
    except ValueError:
        return DEFAULT_MAX_BYTES


def storage_dir() -> Path:
    configured = os.getenv("DATASET_UPLOAD_DIR", "uploads/datasets").strip() or "uploads/datasets"
    path = Path(configured)
    if not path.is_absolute():
        path = BACKEND_DIR / path
    return path


def serialize_dataset(row: dict) -> dict:
    return {
        "datasetId": row["dataset_id"],
        "name": row["name"],
        "originalFilename": row["original_filename"],
        "sizeBytes": int(row["size_bytes"]),
        "rowCount": row["row_count"],
        "columnCount": row["column_count"],
        "delimiter": row["delimiter"],
        "encoding": row["encoding"],
        "targetColumn": row["target_column"],
        "status": row["status"],
        "errorMessage": row["error_message"],
        "uploadedBy": row["uploaded_by_name"] or None,
        "createdAt": row["created_at"].isoformat() if row["created_at"] else None,
        "updatedAt": row["updated_at"].isoformat() if row["updated_at"] else None,
    }


def fetch_dataset(cursor, dataset_id: int) -> dict:
    cursor.execute(DATASET_SELECT + " WHERE d.dataset_id=%s", (dataset_id,))
    row = cursor.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Dataset not found.")
    return row


async def read_capped(file: UploadFile, limit: int) -> bytes:
    """Read the upload in chunks and stop as soon as the cap is exceeded."""
    buffer = bytearray()
    while True:
        chunk = await file.read(1024 * 1024)
        if not chunk:
            break
        buffer.extend(chunk)
        if len(buffer) > limit:
            raise HTTPException(
                status_code=413,
                detail=(
                    f"The file is larger than the limit of {limit} bytes "
                    f"({limit / (1024 * 1024):.0f} MB)."
                ),
            )
    return bytes(buffer)


def decode_bytes(data: bytes) -> tuple[str, str]:
    if not data.strip():
        raise HTTPException(status_code=400, detail="The file is empty.")
    if data.startswith(b"\xef\xbb\xbf"):
        candidates = (("utf-8-sig", "utf-8"), ("cp1252", "cp1252"), ("latin-1", "latin-1"))
    else:
        candidates = (("utf-8", "utf-8"), ("cp1252", "cp1252"), ("latin-1", "latin-1"))
    for codec, label in candidates:
        try:
            return data.decode(codec), label
        except UnicodeDecodeError:
            continue
    raise HTTPException(status_code=400, detail="The file is not readable as a text CSV.")


def detect_delimiter(sample: str) -> str:
    try:
        return csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
    except csv.Error:
        return ","


def mostly_numeric(cells: list[str]) -> bool:
    if not cells:
        return False
    numeric = 0
    for cell in cells:
        try:
            float(cell.strip())
        except ValueError:
            continue
        numeric += 1
    return numeric >= max(1, len(cells) - 1)


def parse_csv(text: str, delimiter: str) -> dict:
    """Validate the header and the rows, and return the table summary."""
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    try:
        header = next(reader)
    except StopIteration:
        raise HTTPException(status_code=400, detail="The file is empty.")
    header = [cell.strip() for cell in header]
    if not any(header):
        raise HTTPException(status_code=400, detail="The file has no header row.")
    if mostly_numeric(header):
        raise HTTPException(
            status_code=400,
            detail="The file has no header row: the first line already contains data.",
        )
    if any(not cell for cell in header):
        raise HTTPException(
            status_code=400,
            detail="The header row contains an empty column name.",
        )
    if len(header) < 2:
        raise HTTPException(
            status_code=400,
            detail="The file needs at least two columns: a target column and a feature.",
        )

    seen = {}
    duplicates = []
    for cell in header:
        key = cell.lower()
        if key in seen:
            duplicates.append(cell)
        seen[key] = True
    if duplicates:
        raise HTTPException(
            status_code=400,
            detail="Duplicate column name(s) in the header: " + ", ".join(duplicates) + ".",
        )

    low = [cell.lower() for cell in header]
    target = next((header[i] for i, name in enumerate(low) if name in TARGET_ALIASES), None)
    if not target:
        raise HTTPException(
            status_code=400,
            detail=(
                "No recognised target column. Rename the label column to one of: "
                + ", ".join(sorted(TARGET_ALIASES))
                + "."
            ),
        )

    row_count = 0
    for line_number, row in enumerate(reader, start=2):
        if not row:
            raise HTTPException(
                status_code=400,
                detail=f"The file has an empty line at row {line_number}.",
            )
        if len(row) != len(header):
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Row {line_number} has {len(row)} value(s) but the header has "
                    f"{len(header)} column(s)."
                ),
            )
        row_count += 1
    if row_count == 0:
        raise HTTPException(status_code=400, detail="The file has a header but no data rows.")

    return {
        "header": header,
        "row_count": row_count,
        "column_count": len(header),
        "target_column": target,
    }


@router.get("")
def list_datasets(staff: dict = Depends(require_role(*DATASET_ROLES))):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(DATASET_SELECT + " ORDER BY d.dataset_id DESC")
        return {"items": [serialize_dataset(row) for row in cursor.fetchall()]}
    except mysql.connector.Error as exc:
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.post("", status_code=201)
async def upload_dataset(
    file: UploadFile = File(...),
    name: str | None = Form(default=None, max_length=150),
    staff: dict = Depends(require_role(*DATASET_ROLES)),
):
    """Validate and store a CSV dataset."""
    original = Path(file.filename or "").name
    if not original or Path(original).suffix.lower() != ".csv":
        raise HTTPException(
            status_code=400,
            detail="Only .csv files are supported.",
        )
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type and content_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{content_type}'. Upload a text CSV file.",
        )

    data = await read_capped(file, max_bytes())
    text, encoding = decode_bytes(data)
    delimiter = detect_delimiter(text[:16384])
    summary = parse_csv(text, delimiter)

    dataset_name = (name or Path(original).stem or "dataset").strip()
    if not dataset_name:
        dataset_name = "dataset"
    if len(dataset_name) > 150:
        raise HTTPException(status_code=400, detail="The dataset name is too long (150 characters max).")

    directory = storage_dir()
    directory.mkdir(parents=True, exist_ok=True)
    stored = f"{uuid.uuid4().hex}.csv"
    path = directory / stored
    path.write_bytes(data)

    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        cursor.execute(
            """INSERT INTO datasets
               (name, original_filename, stored_filename, size_bytes, row_count,
                column_count, delimiter, encoding, target_column, status, uploaded_by)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'UPLOADED',%s)""",
            (
                dataset_name,
                original,
                stored,
                len(data),
                summary["row_count"],
                summary["column_count"],
                delimiter,
                encoding,
                summary["target_column"],
                staff["managerId"],
            ),
        )
        dataset_id = cursor.lastrowid
        connection.commit()
        return {"dataset": serialize_dataset(fetch_dataset(cursor, dataset_id))}
    except HTTPException:
        if connection:
            connection.rollback()
        path.unlink(missing_ok=True)
        raise
    except mysql.connector.Error as exc:
        if connection:
            connection.rollback()
        path.unlink(missing_ok=True)
        raise_database_error(exc)
    finally:
        if connection and connection.is_connected():
            connection.close()


@router.delete("/{dataset_id}", status_code=204)
def delete_dataset(dataset_id: int, staff: dict = Depends(require_role(*DATASET_ROLES))):
    connection = None
    try:
        connection = connect()
        cursor = connection.cursor(dictionary=True)
        row = fetch_dataset(cursor, dataset_id)
        cursor.execute("DELETE FROM datasets WHERE dataset_id=%s", (dataset_id,))
        connection.commit()
        try:
            (storage_dir() / row["stored_filename"]).unlink(missing_ok=True)
        except OSError:
            # The row is gone; a locked file must not turn the delete into a 500.
            pass
        return Response(status_code=204)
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
