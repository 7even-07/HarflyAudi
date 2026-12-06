"""Transcript export formatters (.srt, .vtt, .txt, .json) including all three layers."""

import json
from typing import Sequence

from app.models import Job, TranscriptSegment


def _format_timestamp_srt(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hours, rem = divmod(ms_total, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{ms:03d}"


def _format_timestamp_vtt(seconds: float) -> str:
    ms_total = max(0, int(round(seconds * 1000)))
    hours, rem = divmod(ms_total, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    secs, ms = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d}.{ms:03d}"


def _segment_lines(seg: TranscriptSegment) -> list[str]:
    lines = [seg.original_text]
    if seg.romaji_text:
        lines.append(seg.romaji_text)
    if seg.translated_text:
        lines.append(seg.translated_text)
    return lines


def export_srt(segments: Sequence[TranscriptSegment]) -> str:
    """Format segments as SubRip (.srt) with original, romaji, and translation."""
    blocks: list[str] = []
    for idx, seg in enumerate(segments, start=1):
        start = _format_timestamp_srt(seg.start_time)
        end = _format_timestamp_srt(seg.end_time)
        body = "\n".join(_segment_lines(seg))
        blocks.append(f"{idx}\n{start} --> {end}\n{body}")
    return "\n\n".join(blocks) + ("\n" if blocks else "")


def export_vtt(segments: Sequence[TranscriptSegment]) -> str:
    """Format segments as WebVTT (.vtt) with original, romaji, and translation."""
    blocks: list[str] = ["WEBVTT"]
    for idx, seg in enumerate(segments, start=1):
        start = _format_timestamp_vtt(seg.start_time)
        end = _format_timestamp_vtt(seg.end_time)
        body = "\n".join(_segment_lines(seg))
        blocks.append(f"{idx}\n{start} --> {end}\n{body}")
    return "\n\n".join(blocks) + "\n"


def export_txt(segments: Sequence[TranscriptSegment]) -> str:
    """Format segments as readable plain text with timestamps and all layers."""
    blocks: list[str] = []
    for seg in segments:
        ts = f"[{_format_timestamp_vtt(seg.start_time)} -> {_format_timestamp_vtt(seg.end_time)}]"
        body = "\n".join(_segment_lines(seg))
        blocks.append(f"{ts}\n{body}")
    return "\n\n".join(blocks) + ("\n" if blocks else "")


def export_json(job: Job, segments: Sequence[TranscriptSegment]) -> str:
    """Format job metadata and all segment layers as JSON."""
    payload = {
        "job_id": job.id,
        "filename": job.filename,
        "source_lang": job.source_lang,
        "detected_lang": job.detected_lang,
        "target_lang": job.target_lang,
        "whisper_model": job.whisper_model,
        "duration_seconds": job.duration_seconds,
        "segments": [
            {
                "index": seg.segment_index,
                "start_time": seg.start_time,
                "end_time": seg.end_time,
                "original_text": seg.original_text,
                "romaji_text": seg.romaji_text,
                "translated_text": seg.translated_text,
            }
            for seg in segments
        ],
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)
