"""FastAPI application entrypoint with CORS, healthcheck, and API routers."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text

from app.api.events import router as events_router
from app.api.jobs import router as jobs_router
from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.services.storage import cleanup_expired_files


def _ensure_sqlite_columns() -> None:
    """Add new columns to an existing local SQLite DB if created before v1.1."""
    if not engine.url.drivername.startswith("sqlite"):
        return
    inspector = inspect(engine)
    with engine.begin() as conn:
        if inspector.has_table("jobs"):
            job_cols = {c["name"] for c in inspector.get_columns("jobs")}
            if "initial_prompt" not in job_cols:
                conn.execute(text("ALTER TABLE jobs ADD COLUMN initial_prompt TEXT"))
            if "scene_description" not in job_cols:
                conn.execute(text("ALTER TABLE jobs ADD COLUMN scene_description TEXT"))
            if "translation_mode" not in job_cols:
                conn.execute(text("ALTER TABLE jobs ADD COLUMN translation_mode VARCHAR(32) NOT NULL DEFAULT 'fast'"))
            if "enhance_audio" not in job_cols:
                conn.execute(text("ALTER TABLE jobs ADD COLUMN enhance_audio BOOLEAN NOT NULL DEFAULT 1"))
        if inspector.has_table("transcript_segments"):
            seg_cols = {c["name"] for c in inspector.get_columns("transcript_segments")}
            if "avg_logprob" not in seg_cols:
                conn.execute(text("ALTER TABLE transcript_segments ADD COLUMN avg_logprob FLOAT"))
            if "no_speech_prob" not in seg_cols:
                conn.execute(text("ALTER TABLE transcript_segments ADD COLUMN no_speech_prob FLOAT"))
            if "confidence" not in seg_cols:
                conn.execute(text("ALTER TABLE transcript_segments ADD COLUMN confidence FLOAT"))


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ensure upload directory and database tables exist, and run startup cleanup."""
    settings = get_settings()
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)
    _ensure_sqlite_columns()
    db = SessionLocal()
    try:
        cleanup_expired_files(db, settings.retention_hours)
    finally:
        db.close()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="1.0.0",
        lifespan=lifespan,
    )

    origins = settings.cors_origin_list
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials="*" not in origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get(f"{settings.api_prefix}/health")
    def healthcheck() -> dict[str, str]:
        return {"status": "ok"}

    app.include_router(jobs_router, prefix=settings.api_prefix)
    app.include_router(events_router, prefix=settings.api_prefix)
    return app


app = create_app()
