"""Audio extraction, normalization, whisper-enhancement, duration probing, and chunking via ffmpeg."""

import json
import subprocess
from pathlib import Path

WHISPER_ENHANCE_AF = "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11"


def normalize_audio(
    input_path: Path,
    output_path: Path,
    enhance_audio: bool = True,
) -> Path:
    """Extract audio and normalize to 16 kHz mono 16-bit PCM WAV using ffmpeg."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        str(input_path),
        "-vn",
    ]
    if enhance_audio:
        cmd.extend(["-af", WHISPER_ENHANCE_AF])
    cmd.extend([
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        str(output_path),
    ])
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg normalization failed: {result.stderr.strip()}")
    return output_path


def extract_wav_chunk(
    input_path: Path,
    output_wav: Path,
    start_sec: float,
    duration_sec: float,
    enhance_audio: bool = True,
) -> Path:
    """Fast-seek and extract a single 16 kHz mono PCM WAV chunk using ffmpeg."""
    output_wav.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg",
        "-y",
        "-ss",
        str(start_sec),
        "-t",
        str(duration_sec),
        "-i",
        str(input_path),
        "-vn",
    ]
    if enhance_audio:
        cmd.extend(["-af", WHISPER_ENHANCE_AF])
    cmd.extend([
        "-acodec",
        "pcm_s16le",
        "-ar",
        "16000",
        "-ac",
        "1",
        str(output_wav),
    ])
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"ffmpeg chunk extraction failed at {start_sec}s: {result.stderr.strip()}")
    return output_wav


def get_audio_duration(audio_path: Path) -> float:
    """Return audio duration in seconds using ffprobe."""
    cmd = [
        "ffprobe",
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        str(audio_path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {result.stderr.strip()}")
    data = json.loads(result.stdout)
    duration_str = data.get("format", {}).get("duration")
    if duration_str is None:
        return 0.0
    return float(duration_str)


def split_audio_chunks(
    wav_path: Path,
    chunk_dir: Path,
    chunk_duration_sec: int = 600,
) -> list[tuple[Path, float]]:
    """Split a normalized WAV into sequential chunks for bounded-memory long-audio processing."""
    total_duration = get_audio_duration(wav_path)
    if total_duration <= chunk_duration_sec or total_duration <= 0:
        return [(wav_path, 0.0)]

    chunk_dir.mkdir(parents=True, exist_ok=True)
    chunks: list[tuple[Path, float]] = []
    offset = 0.0
    idx = 0

    while offset < total_duration:
        chunk_path = chunk_dir / f"chunk_{idx:04d}.wav"
        cmd = [
            "ffmpeg",
            "-y",
            "-ss",
            str(offset),
            "-t",
            str(chunk_duration_sec),
            "-i",
            str(wav_path),
            "-acodec",
            "copy",
            str(chunk_path),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            raise RuntimeError(f"ffmpeg chunking failed at {offset}s: {result.stderr.strip()}")
        chunks.append((chunk_path, offset))
        offset += chunk_duration_sec
        idx += 1

    return chunks
