"""API tests for upload validation, job lifecycle, history, export, and deletion."""

from pathlib import Path

from app.models import Job, TranscriptSegment


def test_health_and_languages(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}

    lang_res = client.get("/api/languages")
    assert lang_res.status_code == 200
    codes = {item["code"] for item in lang_res.json()}
    assert {"en", "hi", "mr", "es", "fr", "de", "ko", "zh"}.issubset(codes)


def test_upload_validation_rejects_unsupported_extension(client):
    res = client.post(
        "/api/jobs",
        files={"file": ("notes.txt", b"hello", "text/plain")},
        data={"target_lang": "en", "source_lang": "ja"},
    )
    assert res.status_code == 415


def test_upload_and_job_lifecycle(client, db_session, monkeypatch):
    enqueued: list[str] = []
    monkeypatch.setattr("app.api.jobs.process_audio_job.delay", lambda job_id: enqueued.append(job_id))

    sample_path = Path(__file__).parent / "fixtures" / "sample_ja.mp3"
    with sample_path.open("rb") as f:
        res = client.post(
            "/api/jobs",
            files={"file": ("sample_ja.mp3", f, "audio/mpeg")},
            data={
                "target_lang": "en",
                "source_lang": "ja",
                "whisper_model": "small",
                "include_romaji": "true",
            },
        )

    assert res.status_code == 201
    job_id = res.json()["job_id"]
    assert enqueued == [job_id]

    # Verify job appears in history
    list_res = client.get("/api/jobs")
    assert list_res.status_code == 200
    assert any(j["id"] == job_id for j in list_res.json())

    # Simulate completed segments for export and audio streaming tests
    job = db_session.get(Job, job_id)
    job.status = "done"
    job.progress = 100
    job.duration_seconds = 8.0
    job.detected_lang = "ja"
    db_session.add(
        TranscriptSegment(
            job_id=job_id,
            segment_index=0,
            start_time=0.0,
            end_time=4.5,
            original_text="こんにちは。",
            romaji_text="konnichiha.",
            translated_text="Hello.",
        )
    )
    db_session.commit()

    detail = client.get(f"/api/jobs/{job_id}")
    assert detail.status_code == 200
    assert len(detail.json()["segments"]) == 1

    # Exports
    for fmt in ("srt", "vtt", "txt", "json"):
        exp = client.get(f"/api/jobs/{job_id}/export?format={fmt}")
        assert exp.status_code == 200
        assert "こんにちは。" in exp.text
        assert "konnichiha." in exp.text
        assert "Hello." in exp.text

    # Audio stream
    audio_res = client.get(f"/api/jobs/{job_id}/audio")
    assert audio_res.status_code == 200
    assert len(audio_res.content) > 0

    # Delete job
    del_res = client.delete(f"/api/jobs/{job_id}")
    assert del_res.status_code == 204
    assert client.get(f"/api/jobs/{job_id}").status_code == 404
