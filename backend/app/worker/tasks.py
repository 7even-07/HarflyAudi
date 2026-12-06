"""Celery tasks for async audio transcription, romanization, translation, and retention cleanup."""

import json
import logging
from pathlib import Path

import redis
from celery.signals import worker_ready
from sqlalchemy import delete

from app.config import get_settings
from app.database import SessionLocal
from app.models import Job, TranscriptSegment
from app.services.storage import cleanup_expired_files
from app.worker.celery_app import celery_app

logger = logging.getLogger(__name__)


@worker_ready.connect
def _warm_up_models(**_kwargs) -> None:
    """Pre-load default Whisper and fast English translation models on worker startup."""
    from app.ml.transcriber import get_whisper_model
    from app.ml.translator import translate_text

    settings = get_settings()
    try:
        logger.info("Pre-loading Whisper model '%s'...", settings.default_whisper_model)
        get_whisper_model(settings.default_whisper_model)
        if settings.use_fast_en_model:
            logger.info("Pre-loading fast ja->en translation model...")
            translate_text("こんにちは", target_lang="en", source_lang="ja", use_fast_en_model=True)
        logger.info("Models warmed up and ready.")
    except Exception as exc:
        logger.warning("Model warm-up skipped: %s", exc)


def job_events_channel(job_id: str) -> str:
    """Return Redis pub/sub channel name for a job's SSE stream."""
    return f"job_events:{job_id}"


def _publish_event(redis_client: redis.Redis, job_id: str, payload: dict) -> None:
    try:
        redis_client.publish(job_events_channel(job_id), json.dumps(payload, ensure_ascii=False))
    except Exception as exc:
        logger.warning("Failed to publish SSE event for job %s: %s", job_id, exc)


@celery_app.task(
    bind=True,
    name="app.worker.tasks.process_audio_job",
    autoretry_for=(OSError, ConnectionError, TimeoutError),
    retry_backoff=True,
    retry_kwargs={"max_retries": 2},
)
def process_audio_job(self, job_id: str) -> dict:
    """Run the ML pipeline for a queued job, streaming progress and segments via Redis."""
    from app.ml.pipeline import ProcessedSegment, run_ml_pipeline

    settings = get_settings()
    redis_client = redis.Redis.from_url(settings.redis_url, decode_responses=True)
    db = SessionLocal()

    try:
        job = db.get(Job, job_id)
        if job is None:
            logger.error("Job %s not found in database", job_id)
            return {"job_id": job_id, "status": "missing"}

        # Clear any partial segments if this is a retry
        db.execute(delete(TranscriptSegment).where(TranscriptSegment.job_id == job_id))
        job.status = "transcribing"
        job.progress = 1
        job.error_message = None
        db.commit()

        last_stage = {"stage": "", "progress": -1}

        def on_progress(stage: str, percent: int) -> None:
            if stage == last_stage["stage"] and percent == last_stage["progress"]:
                return
            last_stage["stage"] = stage
            last_stage["progress"] = percent
            current = db.get(Job, job_id)
            if current is None:
                return
            current.status = stage
            current.progress = percent
            db.commit()
            _publish_event(
                redis_client,
                job_id,
                {"type": "progress", "status": stage, "progress": percent},
            )

        def on_segment(seg: ProcessedSegment) -> None:
            db_seg = TranscriptSegment(
                job_id=job_id,
                segment_index=seg.index,
                start_time=seg.start_time,
                end_time=seg.end_time,
                original_text=seg.original_text,
                romaji_text=seg.romaji_text,
                translated_text=seg.translated_text,
                avg_logprob=seg.avg_logprob,
                no_speech_prob=seg.no_speech_prob,
                confidence=seg.confidence,
            )
            db.add(db_seg)
            db.commit()
            _publish_event(
                redis_client,
                job_id,
                {
                    "type": "segment",
                    "segment": {
                        "id": db_seg.id,
                        "segment_index": db_seg.segment_index,
                        "start_time": db_seg.start_time,
                        "end_time": db_seg.end_time,
                        "original_text": db_seg.original_text,
                        "romaji_text": db_seg.romaji_text,
                        "translated_text": db_seg.translated_text,
                        "avg_logprob": db_seg.avg_logprob,
                        "no_speech_prob": db_seg.no_speech_prob,
                        "confidence": db_seg.confidence,
                    },
                },
            )

        segments, duration, detected_lang = run_ml_pipeline(
            input_audio_path=Path(job.file_path),
            target_lang=job.target_lang,
            source_lang=job.source_lang,
            whisper_model=job.whisper_model,
            include_romaji=job.include_romaji,
            use_fast_en_model=settings.use_fast_en_model,
            chunk_duration_sec=settings.chunk_duration_sec,
            enhance_audio=job.enhance_audio,
            initial_prompt=job.initial_prompt,
            translation_mode=job.translation_mode,
            scene_description=job.scene_description,
            ollama_model=settings.ollama_model,
            on_progress=on_progress,
            on_segment=on_segment,
        )

        job.status = "done"
        job.progress = 100
        job.duration_seconds = duration
        job.detected_lang = detected_lang
        db.commit()

        _publish_event(
            redis_client,
            job_id,
            {
                "type": "done",
                "status": "done",
                "progress": 100,
                "duration_seconds": duration,
                "detected_lang": detected_lang,
                "segment_count": len(segments),
            },
        )
        return {"job_id": job_id, "status": "done", "segments": len(segments)}

    except Exception as exc:
        logger.exception("Job %s failed: %s", job_id, exc)
        db.rollback()
        job = db.get(Job, job_id)
        if job is not None:
            job.status = "failed"
            job.error_message = str(exc)
            db.commit()
        _publish_event(
            redis_client,
            job_id,
            {"type": "error", "status": "failed", "error_message": str(exc)},
        )
        raise
    finally:
        # Opportunistically clean up expired upload files
        try:
            cleanup_expired_files(db, settings.retention_hours)
        except Exception:
            pass
        db.close()
        redis_client.close()
