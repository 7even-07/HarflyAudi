"""End-to-end test running the real ML pipeline on sample_ja.mp3 through the API."""

from pathlib import Path

from app.ml.pipeline import run_ml_pipeline
from app.models import Job, TranscriptSegment


def test_e2e_sample_audio_pipeline_and_api(client, db_session, monkeypatch):
    def run_inline(job_id: str) -> None:
        job = db_session.get(Job, job_id)
        assert job is not None
        segments, duration, detected = run_ml_pipeline(
            input_audio_path=Path(job.file_path),
            target_lang=job.target_lang,
            source_lang=job.source_lang,
            whisper_model=job.whisper_model,
            include_romaji=job.include_romaji,
        )
        for seg in segments:
            db_session.add(
                TranscriptSegment(
                    job_id=job_id,
                    segment_index=seg.index,
                    start_time=seg.start_time,
                    end_time=seg.end_time,
                    original_text=seg.original_text,
                    romaji_text=seg.romaji_text,
                    translated_text=seg.translated_text,
                )
            )
        job.status = "done"
        job.progress = 100
        job.duration_seconds = duration
        job.detected_lang = detected
        db_session.commit()

    monkeypatch.setattr("app.api.jobs.process_audio_job.delay", run_inline)

    sample_path = Path(__file__).parent / "fixtures" / "sample_ja.mp3"
    with sample_path.open("rb") as f:
        upload_res = client.post(
            "/api/jobs",
            files={"file": ("sample_ja.mp3", f, "audio/mpeg")},
            data={
                "target_lang": "en",
                "source_lang": "ja",
                "whisper_model": "small",
                "include_romaji": "true",
            },
        )

    assert upload_res.status_code == 201
    job_id = upload_res.json()["job_id"]

    job_res = client.get(f"/api/jobs/{job_id}")
    assert job_res.status_code == 200
    data = job_res.json()
    assert data["status"] == "done"
    assert data["progress"] == 100
    assert data["detected_lang"] == "ja"
    assert len(data["segments"]) >= 1

    first = data["segments"][0]
    assert first["original_text"]
    assert first["romaji_text"]
    assert first["translated_text"]

    srt_res = client.get(f"/api/jobs/{job_id}/export?format=srt")
    assert srt_res.status_code == 200
    assert first["original_text"] in srt_res.text
    assert first["translated_text"] in srt_res.text
