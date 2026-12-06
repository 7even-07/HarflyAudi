# HarflyAudi — Japanese Audio-to-Transcript & Multilingual Translator

A full-stack web application for transcribing Japanese (or auto-detected) audio/video into **three synchronized layers**:
1. **Original Script** (Japanese kanji/kana)
2. **Hepburn Romaji**
3. **Unfiltered Translation** in your chosen target language (English, Hindi, Marathi, Spanish, French, German, Korean, Chinese, and more)

All transcription (`faster-whisper`), romanization (`pykakasi`), and translation (`facebook/nllb-200-distilled-600M` or `Helsinki-NLP/opus-mt-ja-en`) run **100% locally** with zero profanity filtering, content moderation, or word masking.

---

## Quick Start (Docker Compose)

1. **Copy environment variables**:
   ```bash
   cp .env.example .env
   ```
2. **Start all services** (`postgres`, `redis`, `api`, `worker`, `frontend`):
   ```bash
   docker compose up --build
   ```
3. **Open the app**:
   - Web UI: `http://localhost:3000`
   - API Docs (Swagger): `http://localhost:8000/docs`

> Note: On the first job, the Celery worker downloads the configured Whisper model (`small` by default) and `facebook/nllb-200-distilled-600M` into the persistent `hf_cache` Docker volume.

---

## Running Locally Without Docker

### Prerequisites
- Python 3.11+
- Node.js 20+
- `ffmpeg` & `ffprobe` on `PATH`
- PostgreSQL 16+ & Redis 7+ running locally

### 1. Backend API & Celery Worker
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

# Configure .env at repo root (see .env.example)
alembic upgrade head

# Terminal 1: FastAPI server
uvicorn app.main:app --reload --port 8000

# Terminal 2: Celery worker (use --pool=solo on Windows)
celery -A app.worker.celery_app worker --loglevel=info --concurrency=1
```

### 2. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.

---

## Running Tests
From the repository root:
```bash
# Windows PowerShell
$env:PYTHONPATH="backend"
backend\.venv\Scripts\pytest.exe backend\tests -v

# macOS/Linux
PYTHONPATH=backend pytest backend/tests -v
```

---

## Environment Variables (`.env.example`)
| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgresql+psycopg://harfly:harfly@localhost:5432/harflyaudi` | SQLAlchemy database URL |
| `REDIS_URL` | `redis://localhost:6379/0` | Redis URL for SSE pub/sub |
| `CELERY_BROKER_URL` | `redis://localhost:6379/0` | Celery broker URL |
| `CELERY_RESULT_BACKEND` | `redis://localhost:6379/1` | Celery result backend URL |
| `UPLOAD_DIR` | `./data/uploads` | Directory for uploaded media files |
| `MAX_UPLOAD_SIZE_MB` | `200` | Maximum upload size in MB |
| `RETENTION_HOURS` | `24` | Hours before uploaded audio files are cleaned up |
| `DEFAULT_WHISPER_MODEL` | `small` | Default Whisper model (`small`, `medium`, `large-v3`) |
| `USE_FAST_EN_MODEL` | `false` | Use `Helsinki-NLP/opus-mt-ja-en` instead of NLLB-200 for English |
| `CHUNK_DURATION_SEC` | `600` | Chunk size in seconds for long audio (up to 2 hours) |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000/api` | Backend API base URL for the frontend |

---

## Assumptions Made
1. **Unauthenticated v1**: JWT authentication is omitted for v1 as specified; [`_optional_user`](backend/app/api/jobs.py) is placed as a FastAPI dependency hook on all job endpoints so v2 auth can be added without refactoring routes.
2. **Romanizer choice**: `pykakasi` is used instead of `cutlet` so the backend installs cleanly on both Linux containers and Windows without requiring native MeCab C++ build tools.
3. **Chunking for long audio**: Audio longer than `CHUNK_DURATION_SEC` (default 10 minutes) is split into sequential WAV chunks via `ffmpeg` and then transcribed with `faster-whisper`'s built-in Silero VAD (`vad_filter=True`), keeping memory bounded for 2-hour files while emitting segments incrementally.
4. **Viewer-only explicit blur**: The optional "Blur explicit words" toggle is client-side only, defaults to `OFF`, and never alters stored transcripts or exports.
