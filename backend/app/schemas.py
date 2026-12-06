"""Pydantic v2 request and response schemas."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict


class SegmentOut(BaseModel):
    """Serialized transcript segment."""

    model_config = ConfigDict(from_attributes=True)

    id: int | None = None
    segment_index: int
    start_time: float
    end_time: float
    original_text: str
    romaji_text: str
    translated_text: str
    avg_logprob: float | None = None
    no_speech_prob: float | None = None
    confidence: float | None = None


class JobCreateResponse(BaseModel):
    """Response returned immediately upon uploading an audio file."""

    job_id: str
    status: str = "queued"


class JobSummaryOut(BaseModel):
    """Summary item for job history list."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    filename: str
    source_lang: str
    target_lang: str
    detected_lang: str | None = None
    whisper_model: str
    include_romaji: bool
    initial_prompt: str | None = None
    scene_description: str | None = None
    translation_mode: str = "fast"
    enhance_audio: bool = True
    status: str
    progress: int
    duration_seconds: float | None = None
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime


class JobDetailOut(JobSummaryOut):
    """Full job state including all completed transcript segments."""

    segments: list[SegmentOut] = []


class LanguageOptionOut(BaseModel):
    """Supported target language option."""

    code: str
    name: str
    native_name: str
    nllb_code: str
