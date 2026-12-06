"""File upload validation, streaming persistence, and retention cleanup."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import Job

ALLOWED_EXTENSIONS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".mp4"}
CHUNK_SIZE = 1024 * 1024  # 1 MB


def validate_extension(filename: str | None) -> str:
    """Validate uploaded filename extension and return lowercase suffix."""
    if not filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing filename.",
        )
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported file format '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )
    return ext


async def save_upload_file(upload: UploadFile, job_id: str | None = None) -> tuple[Path, int, str]:
    """Stream an UploadFile to disk while enforcing MAX_UPLOAD_SIZE_MB.

    Returns (saved_path, byte_size, safe_filename).
    """
    settings = get_settings()
    ext = validate_extension(upload.filename)
    safe_name = Path(upload.filename or f"audio{ext}").name

    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    file_id = job_id or str(uuid4())
    dest_path = settings.upload_dir / f"{file_id}{ext}"

    total_bytes = 0
    max_bytes = settings.max_upload_size_bytes

    try:
        with dest_path.open("wb") as out_file:
            while True:
                chunk = await upload.read(CHUNK_SIZE)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
                    )
                out_file.write(chunk)
    except HTTPException:
        delete_file_safe(dest_path)
        raise
    except Exception as exc:
        delete_file_safe(dest_path)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to save uploaded file: {exc}",
        ) from exc

    if total_bytes == 0:
        delete_file_safe(dest_path)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    return dest_path, total_bytes, safe_name


def delete_file_safe(path: str | Path | None) -> None:
    """Remove a file from disk if it exists, ignoring missing-file errors."""
    if not path:
        return
    try:
        p = Path(path)
        if p.exists() and p.is_file():
            p.unlink()
    except OSError:
        pass


def cleanup_expired_files(db: Session, retention_hours: int) -> int:
    """Delete uploaded audio files older than retention_hours. Returns count removed."""
    if retention_hours <= 0:
        return 0
    cutoff = datetime.now(timezone.utc) - timedelta(hours=retention_hours)
    expired_jobs = db.scalars(select(Job).where(Job.created_at < cutoff)).all()
    removed = 0
    for job in expired_jobs:
        p = Path(job.file_path)
        if p.exists():
            delete_file_safe(p)
            removed += 1
    return removed
