"""Local speech-to-text transcription using faster-whisper tuned for whispered/ASMR Japanese audio."""

import math
import os
import re
import wave
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Iterator

import numpy as np
import torch
from faster_whisper import WhisperModel

ALLOWED_WHISPER_MODELS = {
    "tiny",
    "base",
    "small",
    "medium",
    "large-v3",
    "kotoba-tech/kotoba-whisper-v2.0-faster",
}

DEFAULT_JA_ASMR_PROMPT = (
    "これは日本語の囁き声やASMR風の音声です。"
    "吐息、短い相槌、感嘆詞も含めて、聞いた通りに正確に日本語で書き起こします。"
)

_REPEATED_NGRAM_RE = re.compile(r"(.{2,16}?)\1{3,}")
_FILLER_RUN_RE = re.compile(r"([んあぁうぅおぉはっー])\1{3,}")
_ONLY_FILLER_RE = re.compile(r"^[んあぁうぅおぉはっ…、。！？\s]+$")
_WHISPER_BOILERPLATE_SUBSTRINGS = (
    "ご視聴ありがとうございました",
    "ご視聴ありがとう",
    "最後までご視聴",
    "チャンネル登録",
    "高評価よろしくお願い",
    "吐息、短い相槌、感嘆詞も含めて",
    "聞いた通りに正確に日本語で書き起こします",
    "日本語で書き起こす音声を含めて",
)


def _is_hallucinated_boilerplate(text: str, initial_prompt: str | None) -> bool:
    """Drop Whisper prompt-echoes and standard YouTube outro hallucinations."""
    for marker in _WHISPER_BOILERPLATE_SUBSTRINGS:
        if marker in text:
            return True
    if initial_prompt:
        prompt_clean = initial_prompt.strip()
        if prompt_clean and (text in prompt_clean or prompt_clean in text):
            return True
    return False


@dataclass(frozen=True)
class TranscribedSegment:
    """A single transcribed audio segment with timestamps and confidence metrics."""

    start: float
    end: float
    text: str
    detected_language: str
    avg_logprob: float
    no_speech_prob: float
    confidence: float


def _resolve_device_and_compute() -> tuple[str, str]:
    """Select CUDA float16 when available, otherwise CPU int8."""
    env_device = os.getenv("WHISPER_DEVICE", "").strip().lower()
    env_compute = os.getenv("WHISPER_COMPUTE_TYPE", "").strip().lower()
    if env_device and env_compute:
        return env_device, env_compute
    if torch.cuda.is_available():
        return "cuda", "float16"
    return "cpu", "int8"


@lru_cache(maxsize=2)
def get_whisper_model(model_name: str = "small") -> WhisperModel:
    """Load and cache a faster-whisper model once per worker process."""
    if model_name not in ALLOWED_WHISPER_MODELS:
        raise ValueError(
            f"Unsupported Whisper model '{model_name}'. Allowed: {sorted(ALLOWED_WHISPER_MODELS)}"
        )
    device, compute_type = _resolve_device_and_compute()
    return WhisperModel(model_name, device=device, compute_type=compute_type)


def _load_wav_float32(wav_path: Path) -> np.ndarray:
    """Load a 16 kHz mono 16-bit PCM WAV file into a normalized float32 numpy array."""
    with wave.open(str(wav_path), "rb") as wf:
        frames = wf.readframes(wf.getnframes())
    audio_i16 = np.frombuffer(frames, dtype=np.int16)
    return audio_i16.astype(np.float32) / 32768.0


def _compute_confidence(avg_logprob: float, no_speech_prob: float) -> float:
    """Map Whisper avg_logprob and no_speech_prob into a [0.0, 1.0] confidence score."""
    prob_score = math.exp(max(-5.0, min(0.0, avg_logprob)))
    speech_score = max(0.0, min(1.0, 1.0 - no_speech_prob))
    return round(max(0.0, min(1.0, prob_score * speech_score)), 3)


def _clean_segment_text(text: str) -> str | None:
    """Post-process a raw Whisper segment to remove hallucinated loops and collapse fillers."""
    cleaned = text.strip()
    if not cleaned:
        return None

    # Drop repeated n-gram hallucination loops (e.g. "ごめんなさいごめんなさいごめんなさいごめんなさい")
    if _REPEATED_NGRAM_RE.search(cleaned):
        # If the entire string is mostly the loop, drop it; otherwise collapse to single occurrence
        collapsed = _REPEATED_NGRAM_RE.sub(r"\1", cleaned).strip()
        if len(collapsed) <= 2 or len(collapsed) < len(cleaned) * 0.35:
            return None
        cleaned = collapsed

    # Collapse long runs of filler characters like "んんんんんん" -> "ん…"
    cleaned = _FILLER_RUN_RE.sub(r"\1…", cleaned)

    # Cap absurdly long segments (likely runaway decoding)
    if len(cleaned) > 150:
        cut = cleaned[:150]
        last_punct = max(cut.rfind("。"), cut.rfind("、"), cut.rfind("！"), cut.rfind("？"))
        if last_punct > 40:
            cleaned = cut[: last_punct + 1]
        else:
            cleaned = cut.rstrip() + "…"

    return cleaned or None


def transcribe_chunk(
    audio_path: Path,
    model_name: str = "small",
    source_language: str | None = "ja",
    offset_seconds: float = 0.0,
    initial_prompt: str | None = None,
) -> Iterator[TranscribedSegment]:
    """Transcribe an audio file/chunk with tuned Silero VAD and anti-hallucination settings.

    No profanity filtering or token suppression is applied.
    """
    model = get_whisper_model(model_name)
    lang_arg = None if not source_language or source_language == "auto" else source_language
    audio_array = _load_wav_float32(audio_path)

    prompt_arg = initial_prompt.strip() if initial_prompt and initial_prompt.strip() else None

    segments_iter, info = model.transcribe(
        audio_array,
        language=lang_arg,
        beam_size=5,
        temperature=(0.0, 0.2, 0.4, 0.6, 0.8, 1.0),
        condition_on_previous_text=False,
        no_speech_threshold=0.75,
        compression_ratio_threshold=2.2,
        log_prob_threshold=-1.5,
        initial_prompt=prompt_arg,
        vad_filter=True,
        vad_parameters={
            "threshold": 0.2,
            "min_speech_duration_ms": 100,
            "min_silence_duration_ms": 500,
            "speech_pad_ms": 200,
        },
    )

    detected_lang = getattr(info, "language", None) or (lang_arg or "ja")
    prev_filler_only = False

    for seg in segments_iter:
        avg_logprob = float(getattr(seg, "avg_logprob", -0.5))
        no_speech_prob = float(getattr(seg, "no_speech_prob", 0.0))

        # Drop likely silence/breathing hallucinations
        if no_speech_prob > 0.85 and avg_logprob < -1.3:
            continue

        cleaned = _clean_segment_text(seg.text)
        if not cleaned:
            continue
        if _is_hallucinated_boilerplate(cleaned, prompt_arg):
            continue

        # Collapse consecutive pure-filler segments ("ん…", "あ…") into one line
        is_filler_only = bool(_ONLY_FILLER_RE.match(cleaned))
        if is_filler_only and prev_filler_only:
            continue
        prev_filler_only = is_filler_only

        start_ts = round(seg.start + offset_seconds, 3)
        end_ts = round(min(seg.end, seg.start + 20.0) + offset_seconds, 3)
        confidence = _compute_confidence(avg_logprob, no_speech_prob)

        yield TranscribedSegment(
            start=start_ts,
            end=end_ts,
            text=cleaned,
            detected_language=detected_lang,
            avg_logprob=round(avg_logprob, 3),
            no_speech_prob=round(no_speech_prob, 3),
            confidence=confidence,
        )
