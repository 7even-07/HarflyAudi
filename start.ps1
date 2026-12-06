$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RootDir

Write-Host "=== HarflyAudi Local Launcher ===" -ForegroundColor Cyan

# 1. Create local .env (SQLite + WSL/Local Redis) if missing
$EnvFile = Join-Path $RootDir ".env"
if (-not (Test-Path $EnvFile)) {
    Write-Host "Creating .env for local SQLite + Redis..." -ForegroundColor Yellow
    @"
DATABASE_URL=sqlite:///./data/harflyaudi.db
REDIS_URL=redis://localhost:6379/0
CELERY_BROKER_URL=redis://localhost:6379/0
CELERY_RESULT_BACKEND=redis://localhost:6379/1
UPLOAD_DIR=./data/uploads
MAX_UPLOAD_SIZE_MB=200
NEXT_PUBLIC_MAX_UPLOAD_MB=200
RETENTION_HOURS=24
DEFAULT_WHISPER_MODEL=small
USE_FAST_EN_MODEL=true
CHUNK_DURATION_SEC=60
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=qwen2.5:7b
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
NEXT_PUBLIC_API_URL=http://localhost:8000/api
"@ | Set-Content -Path $EnvFile -Encoding UTF8
}

# 2. Ensure data directory exists
New-Item -ItemType Directory -Force -Path (Join-Path $RootDir "data\uploads") | Out-Null

# 3. Ensure Python virtual environment exists
$VenvPython = Join-Path $RootDir "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    Write-Host "Creating Python virtual environment and installing dependencies..." -ForegroundColor Yellow
    python -m venv (Join-Path $RootDir "backend\.venv")
    & $VenvPython -m pip install --upgrade pip
    & $VenvPython -m pip install -r (Join-Path $RootDir "backend\requirements.txt")
}

# 4. Ensure frontend node_modules exists
$NodeModules = Join-Path $RootDir "frontend\node_modules"
if (-not (Test-Path $NodeModules)) {
    Write-Host "Installing frontend npm dependencies..." -ForegroundColor Yellow
    Push-Location (Join-Path $RootDir "frontend")
    npm install
    Pop-Location
}

# 5. Check Redis connectivity on localhost:6379
$RedisOk = $false
try {
    $tcp = New-Object System.Net.Sockets.TcpClient
    $async = $tcp.BeginConnect("127.0.0.1", 6379, $null, $null)
    $RedisOk = $async.AsyncWaitHandle.WaitOne(1000, $false) -and $tcp.Connected
    $tcp.Close()
} catch {
    $RedisOk = $false
}

if (-not $RedisOk) {
    Write-Host "WARNING: Redis is not reachable on localhost:6379." -ForegroundColor Red
    Write-Host "In your Ubuntu terminal, make sure Redis is running (e.g. 'redis-server --daemonize yes')." -ForegroundColor Red
} else {
    Write-Host "Redis detected on localhost:6379." -ForegroundColor Green
}

$env:PYTHONPATH = Join-Path $RootDir "backend"
$env:PYTHONUTF8 = "1"

Write-Host "Starting Backend API (port 8000), Celery Worker, and Frontend (port 3000)..." -ForegroundColor Cyan

$ApiProc = Start-Process -FilePath $VenvPython -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $RootDir -PassThru -NoNewWindow
$WorkerProc = Start-Process -FilePath $VenvPython -ArgumentList "-m", "celery", "-A", "app.worker.celery_app", "worker", "--loglevel=info", "--pool=solo", "--concurrency=1" -WorkingDirectory $RootDir -PassThru -NoNewWindow
$FrontendProc = Start-Process -FilePath "npm.cmd" -ArgumentList "run", "dev" -WorkingDirectory (Join-Path $RootDir "frontend") -PassThru -NoNewWindow

Write-Host ""
Write-Host "HarflyAudi is running!" -ForegroundColor Green
Write-Host "  Web UI:   http://localhost:3000" -ForegroundColor White
Write-Host "  API Docs: http://localhost:8000/docs" -ForegroundColor White
Write-Host "Press Ctrl+C to stop all services." -ForegroundColor Yellow
Write-Host ""

try {
    while ($true) {
        Start-Sleep -Seconds 1
        if ($ApiProc.HasExited -or $WorkerProc.HasExited -or $FrontendProc.HasExited) {
            break
        }
    }
} finally {
    Write-Host "Stopping services..." -ForegroundColor Yellow
    foreach ($p in @($ApiProc, $WorkerProc, $FrontendProc)) {
        if ($p -and -not $p.HasExited) {
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Write-Host "All services stopped." -ForegroundColor Green
}
