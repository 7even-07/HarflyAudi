"""REST endpoints for job upload, status, history, retry, export, and audio streaming."""

from pathlib import Path
from typing import Literal
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import desc, select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.database import get_db
from app.ml.languages import SUPPORTED_TARGET_LANGUAGES
from app.ml.transcriber import ALLOWED_WHISPER_MODELS
from app.models import Job
from app.schemas import JobCreateResponse, JobDetailOut, JobSummaryOut, LanguageOptionOut
from app.services.exporter import export_json, export_srt, export_txt, export_vtt
from app.services.storage import delete_file_safe, save_upload_file
from app.worker.tasks import process_audio_job

router = APIRouter(tags=["jobs"])


# Optional v2 auth hook: replace with Depends(get_current_user) when JWT auth is enabled.
def _optional_user() -> None:
    return None


@router.get("/languages", response_model=list[LanguageOptionOut])
def list_languages() -> list[LanguageOptionOut]:
    """Return supported target languages mapped to NLLB-200 codes."""
    return [
        LanguageOptionOut(
            code=info.code,
            name=info.name,
            native_name=info.native_name,
            nllb_code=info.nllb_code,
        )
        for info in SUPPORTED_TARGET_LANGUAGES.values()
    ]


@router.post("/jobs", response_model=JobCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_job(
    file: UploadFile = File(...),
    target_lang: str = Form("en"),
    source_lang: str = Form("ja"),
    whisper_model: str = Form(""),
    include_romaji: bool = Form(True),
    initial_prompt: str = Form(""),
    scene_description: str = Form(""),
    translation_mode: str = Form("fast"),
    enhance_audio: bool = Form(True),
    db: Session = Depends(get_db),
    _: None = Depends(_optional_user),
) -> JobCreateResponse:
    """Upload an audio/video file and enqueue an async transcription & translation job."""
    settings = get_settings()
    model_choice = whisper_model.strip() or settings.default_whisper_model

    if model_choice not in ALLOWED_WHISPER_MODELS:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unsupported whisper_model '{model_choice}'. Allowed: {sorted(ALLOWED_WHISPER_MODELS)}",
        )
    if target_lang not in SUPPORTED_TARGET_LANGUAGES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Unsupported target_lang '{target_lang}'.",
        )
    if translation_mode not in {"fast", "context_llm"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unsupported translation_mode. Allowed: fast, context_llm",
        )

    job_id = str(uuid4())
    dest_path, total_bytes, safe_name = await save_upload_file(file, job_id=job_id)

    job = Job(
        id=job_id,
        filename=safe_name,
        file_path=str(dest_path),
        content_type=file.content_type or "application/octet-stream",
        file_size_bytes=total_bytes,
        source_lang=source_lang.strip() or "ja",
        target_lang=target_lang,
        whisper_model=model_choice,
        include_romaji=include_romaji,
        initial_prompt=initial_prompt.strip() or None,
        scene_description=scene_description.strip() or None,
        translation_mode=translation_mode,
        enhance_audio=enhance_audio,
        status="queued",
        progress=0,
    )
    db.add(job)
    db.commit()

    process_audio_job.delay(job_id)
    return JobCreateResponse(job_id=job_id, status="queued")


@router.get("/jobs", response_model=list[JobSummaryOut])
def list_jobs(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _: None = Depends(_optional_user),
) -> list[Job]:
    """List past transcription jobs ordered from newest to oldest."""
    stmt = select(Job).order_by(desc(Job.created_at)).offset(offset).limit(limit)
    return list(db.scalars(stmt).all())


@router.get("/jobs/{job_id}", response_model=JobDetailOut)
def get_job(
    job_id: str,
    db: Session = Depends(get_db),
    _: None = Depends(_optional_user),
) -> Job:
    """Retrieve job metadata, current status, and completed transcript segments."""
    stmt = select(Job).options(selectinload(Job.segments)).where(Job.id == job_id)
    job = db.scalar(stmt)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    return job


@router.post("/jobs/{job_id}/retry", response_model=JobCreateResponse)
def retry_job(
    job_id: str,
    db: Session = Depends(get_db),
    _: None = Depends(_optional_user),
) -> JobCreateResponse:
    """Re-enqueue a failed job if its source audio file is still available."""
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    if not Path(job.file_path).exists():
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="Original audio file is no longer available on disk.",
        )
    job.status = "queued"
    job.progress = 0
    job.error_message = None
    db.commit()
    process_audio_job.delay(job_id)
    return JobCreateResponse(job_id=job_id, status="queued")


@router.delete("/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(
    job_id: str,
    db: Session = Depends(get_db),
    _: None = Depends(_optional_user),
) -> Response:
    """Delete a job, its transcript segments, and its uploaded audio file."""
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    file_path = job.file_path
    db.delete(job)
    db.commit()
    delete_file_safe(file_path)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/jobs/{job_id}/export")
def export_job_transcript(
    job_id: str,
    format: Literal["srt", "vtt", "txt", "json"] = Query("srt"),
    db: Session = Depends(get_db),
    _: None = Depends(_optional_user),
) -> Response:
    """Download the completed transcript in .srt, .vtt, .txt, or .json format."""
    stmt = select(Job).options(selectinload(Job.segments)).where(Job.id == job_id)
    job = db.scalar(stmt)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    if not job.segments and job.status != "done":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Transcript is not ready for export yet.",
        )

    stem = Path(job.filename).stem or job.id
    if format == "srt":
        content = export_srt(job.segments)
        media_type = "application/x-subrip; charset=utf-8"
    elif format == "vtt":
        content = export_vtt(job.segments)
        media_type = "text/vtt; charset=utf-8"
    elif format == "txt":
        content = export_txt(job.segments)
        media_type = "text/plain; charset=utf-8"
    else:
        content = export_json(job, job.segments)
        media_type = "application/json; charset=utf-8"

    encoded_name = quote(f"{stem}.{format}")
    return Response(
        content=content.encode("utf-8"),
        media_type=media_type,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{encoded_name}",
        },
    )


@router.get("/jobs/{job_id}/audio")
def stream_job_audio(
    job_id: str,
    db: Session = Depends(get_db),
    _: None = Depends(_optional_user),
) -> FileResponse:
    """Stream the original uploaded audio/video file for waveform playback."""
    job = db.get(Job, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")
    audio_path = Path(job.file_path)
    if not audio_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Audio file has been removed or expired.",
        )
    return FileResponse(
        path=audio_path,
        media_type=job.content_type or "application/octet-stream",
        filename=job.filename,
    )
