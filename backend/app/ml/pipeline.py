"""End-to-end local ML pipeline: audio -> progressive chunks -> Whisper -> Romaji -> Translation."""

import argparse
import json
import shutil
import tempfile
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable

from app.ml.audio import extract_wav_chunk, get_audio_duration, normalize_audio
from app.ml.romanizer import to_romaji
from app.ml.transcriber import DEFAULT_JA_ASMR_PROMPT, TranscribedSegment, transcribe_chunk
from app.ml.translator import translate_window


@dataclass(frozen=True)
class ProcessedSegment:
    """A fully processed transcript segment with all three text layers and confidence."""

    index: int
    start_time: float
    end_time: float
    original_text: str
    romaji_text: str
    translated_text: str
    detected_language: str
    avg_logprob: float = -0.5
    no_speech_prob: float = 0.0
    confidence: float = 1.0


ProgressCallback = Callable[[str, int], None]
SegmentCallback = Callable[[ProcessedSegment], None]


def run_ml_pipeline(
    input_audio_path: Path,
    target_lang: str = "en",
    source_lang: str = "ja",
    whisper_model: str = "small",
    include_romaji: bool = True,
    use_fast_en_model: bool = False,
    chunk_duration_sec: int = 60,
    enhance_audio: bool = True,
    initial_prompt: str | None = None,
    translation_mode: str = "fast",
    scene_description: str | None = None,
    ollama_model: str | None = None,
    on_progress: ProgressCallback | None = None,
    on_segment: SegmentCallback | None = None,
) -> tuple[list[ProcessedSegment], float, str]:
    """Run the full local ML pipeline on an audio/video file.

    Uses progressive chunking (20s -> 40s -> 60s) and sliding-window translation (up to 10 segments)
    so segments appear quickly while preserving conversational context.
    """
    if not input_audio_path.exists():
        raise FileNotFoundError(f"Audio file not found: {input_audio_path}")

    def emit_progress(stage: str, percent: int) -> None:
        if on_progress is not None:
            on_progress(stage, max(0, min(100, percent)))

    tmp_dir = Path(tempfile.mkdtemp(prefix="harfly_ml_"))
    try:
        emit_progress("transcribing", 2)
        duration = get_audio_duration(input_audio_path)

        chunk_windows: list[tuple[float, float]] = []
        if duration <= 0 or duration <= 30:
            chunk_windows.append((0.0, max(duration, 30.0)))
        else:
            offset = 0.0
            first_sizes = [20.0, 40.0]
            steady_size = float(min(max(chunk_duration_sec, 30), 60))
            step_idx = 0
            while offset < duration:
                win = first_sizes[step_idx] if step_idx < len(first_sizes) else steady_size
                chunk_windows.append((offset, win))
                offset += win
                step_idx += 1

        results: list[ProcessedSegment] = []
        prev_context: list[tuple[str, str]] = []
        detected_language = source_lang if source_lang != "auto" else "ja"
        seg_index = 0
        window_size = 5

        for chunk_idx, (offset_sec, win_sec) in enumerate(chunk_windows):
            chunk_wav = tmp_dir / f"chunk_{chunk_idx:04d}.wav"
            if len(chunk_windows) == 1:
                normalize_audio(input_audio_path, chunk_wav, enhance_audio=enhance_audio)
            else:
                extract_wav_chunk(
                    input_audio_path,
                    chunk_wav,
                    offset_sec,
                    win_sec,
                    enhance_audio=enhance_audio,
                )

            base_pct = 5 + int((offset_sec / max(duration, 1.0)) * 90)
            emit_progress("transcribing", base_pct)

            raw_segments: list[TranscribedSegment] = list(
                transcribe_chunk(
                    chunk_wav,
                    model_name=whisper_model,
                    source_language=source_lang,
                    offset_seconds=offset_sec,
                    initial_prompt=initial_prompt,
                )
            )
            chunk_wav.unlink(missing_ok=True)

            if not raw_segments:
                continue

            detected_language = raw_segments[-1].detected_language

            # Process in sliding windows of ~10 segments for context-aware or batched translation
            for start_i in range(0, len(raw_segments), window_size):
                batch = raw_segments[start_i : start_i + window_size]
                end_ts = batch[-1].end
                est_pct = 5 + int((min(end_ts, duration) / duration) * 90) if duration > 0 else base_pct

                romajis: list[str] = []
                if include_romaji:
                    emit_progress("romanizing", est_pct)
                    romajis = [to_romaji(s.text) for s in batch]
                else:
                    romajis = [""] * len(batch)

                emit_progress("translating", est_pct)
                translations = translate_window(
                    lines=[s.text for s in batch],
                    target_lang=target_lang,
                    source_lang=detected_language,
                    translation_mode=translation_mode,
                    prev_context=prev_context,
                    scene_description=scene_description,
                    use_fast_en_model=use_fast_en_model,
                    ollama_model=ollama_model,
                )

                for raw_seg, romaji, translated in zip(batch, romajis, translations):
                    processed = ProcessedSegment(
                        index=seg_index,
                        start_time=raw_seg.start,
                        end_time=raw_seg.end,
                        original_text=raw_seg.text,
                        romaji_text=romaji,
                        translated_text=translated,
                        detected_language=raw_seg.detected_language,
                        avg_logprob=raw_seg.avg_logprob,
                        no_speech_prob=raw_seg.no_speech_prob,
                        confidence=raw_seg.confidence,
                    )
                    results.append(processed)
                    prev_context.append((raw_seg.text, translated))
                    if len(prev_context) > 4:
                        prev_context = prev_context[-2:]
                    if on_segment is not None:
                        on_segment(processed)
                    seg_index += 1

        emit_progress("done", 100)
        return results, duration, detected_language
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def main() -> None:
    """CLI entrypoint for standalone testing."""
    import sys

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Run local Japanese audio-to-transcript pipeline.")
    parser.add_argument("audio", type=Path, help="Path to input audio/video file")
    parser.add_argument("--target", default="en", help="Target language code (default: en)")
    parser.add_argument("--source", default="ja", help="Source language code or 'auto' (default: ja)")
    parser.add_argument("--model", default="small", help="Whisper model")
    parser.add_argument("--fast-en", action="store_true", help="Use Helsinki-NLP/opus-mt-ja-en for English")
    parser.add_argument("--no-enhance", action="store_true", help="Disable ffmpeg highpass + loudnorm")
    parser.add_argument("--prompt", default=DEFAULT_JA_ASMR_PROMPT, help="Optional Japanese initial_prompt")
    parser.add_argument("--translation-mode", default="fast", choices=["fast", "context_llm"])
    parser.add_argument("--scene", default="", help="Optional scene description for context_llm")
    args = parser.parse_args()

    segments, duration, detected = run_ml_pipeline(
        input_audio_path=args.audio,
        target_lang=args.target,
        source_lang=args.source,
        whisper_model=args.model,
        use_fast_en_model=args.fast_en,
        enhance_audio=not args.no_enhance,
        initial_prompt=args.prompt,
        translation_mode=args.translation_mode,
        scene_description=args.scene or None,
        on_progress=lambda stage, pct: print(f"[{pct:3d}%] {stage}", flush=True),
    )
    print(f"\nDuration: {duration:.2f}s | Detected language: {detected} | Segments: {len(segments)}")
    print(json.dumps([asdict(s) for s in segments], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
