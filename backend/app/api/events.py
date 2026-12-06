"""Server-Sent Events (SSE) endpoint streaming job progress and incremental segments."""

import asyncio
import json
from collections.abc import AsyncGenerator

import redis.asyncio as aioredis
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload
from sse_starlette.sse import EventSourceResponse

from app.config import get_settings
from app.database import get_db
from app.models import Job
from app.worker.tasks import job_events_channel

router = APIRouter(tags=["events"])


@router.get("/jobs/{job_id}/events")
async def stream_job_events(
    job_id: str,
    request: Request,
    db: Session = Depends(get_db),
) -> EventSourceResponse:
    """Stream live status updates and newly completed segments via SSE."""
    stmt = select(Job).options(selectinload(Job.segments)).where(Job.id == job_id)
    job = db.scalar(stmt)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Job not found.")

    initial_status = job.status
    initial_progress = job.progress
    initial_error = job.error_message
    initial_duration = job.duration_seconds
    initial_detected = job.detected_lang
    existing_segments = [
        {
            "id": seg.id,
            "segment_index": seg.segment_index,
            "start_time": seg.start_time,
            "end_time": seg.end_time,
            "original_text": seg.original_text,
            "romaji_text": seg.romaji_text,
            "translated_text": seg.translated_text,
            "avg_logprob": seg.avg_logprob,
            "no_speech_prob": seg.no_speech_prob,
            "confidence": seg.confidence,
        }
        for seg in job.segments
    ]

    async def event_generator() -> AsyncGenerator[dict, None]:
        # Emit current snapshot immediately on connect
        yield {
            "event": "progress",
            "data": json.dumps(
                {"type": "progress", "status": initial_status, "progress": initial_progress},
                ensure_ascii=False,
            ),
        }
        for seg in existing_segments:
            yield {
                "event": "segment",
                "data": json.dumps({"type": "segment", "segment": seg}, ensure_ascii=False),
            }

        if initial_status == "done":
            yield {
                "event": "done",
                "data": json.dumps(
                    {
                        "type": "done",
                        "status": "done",
                        "progress": 100,
                        "duration_seconds": initial_duration,
                        "detected_lang": initial_detected,
                    },
                    ensure_ascii=False,
                ),
            }
            return

        if initial_status == "failed":
            yield {
                "event": "error",
                "data": json.dumps(
                    {
                        "type": "error",
                        "status": "failed",
                        "error_message": initial_error or "Processing failed.",
                    },
                    ensure_ascii=False,
                ),
            }
            return

        settings = get_settings()
        redis_client = aioredis.from_url(settings.redis_url, decode_responses=True)
        pubsub = redis_client.pubsub()
        await pubsub.subscribe(job_events_channel(job_id))

        try:
            while True:
                if await request.is_disconnected():
                    break

                message = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
                if message is None:
                    await asyncio.sleep(0.1)
                    continue

                raw_data = message.get("data")
                if not isinstance(raw_data, str):
                    continue

                try:
                    parsed = json.loads(raw_data)
                except json.JSONDecodeError:
                    continue

                event_type = parsed.get("type", "message")
                yield {"event": event_type, "data": raw_data}

                if event_type in ("done", "error"):
                    break
        finally:
            await pubsub.unsubscribe(job_events_channel(job_id))
            await pubsub.close()
            await redis_client.close()

    return EventSourceResponse(event_generator(), ping=15)
