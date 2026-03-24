@echo off
title PermaScribe Server Launcher
color 0B

echo.
echo  ========================================
echo   PermaScribe Server Startup
echo  ========================================
echo.

:: ─── CONFIGURATION ───────────────────────────
:: Update these paths to match your Python installation.
:: Find your cublas path by running:
::   python -c "import nvidia.cublas; print(nvidia.cublas.__path__[0])"
set CUBLAS_PATH=
set CUDNN_PATH=

:: Hugging Face token for speaker diarization (optional).
:: Get your token at https://huggingface.co/settings/tokens
:: Accept pyannote terms at https://huggingface.co/pyannote/speaker-diarization-3.1
set HF_TOKEN=

:: Server config
set WHISPER_MODEL=large-v3
set WHISPER_DEVICE=cuda
set WHISPER_COMPUTE=float16
set DIARIZE=true

:: Project directory — update this to where you cloned the repo
set PROJECT_DIR=%~dp0

:: ─── CUDA Libraries Path ───────────────────
if defined CUBLAS_PATH set PATH=%PATH%;%CUBLAS_PATH%\bin
if defined CUDNN_PATH set PATH=%PATH%;%CUDNN_PATH%\bin

:: ─── Start Server ────────────────────────────
echo  [1/2] Starting Whisper + RAG server on port 8787...
echo.
start "PermaScribe Server" cmd /k "cd /d "%PROJECT_DIR%" && set HF_TOKEN=%HF_TOKEN% && set WHISPER_MODEL=%WHISPER_MODEL% && set WHISPER_DEVICE=%WHISPER_DEVICE% && set WHISPER_COMPUTE=%WHISPER_COMPUTE% && set DIARIZE=%DIARIZE% && python server\server.py"

echo  Waiting for server to initialize...
timeout /t 5 /nobreak >nul

:: ─── Start ngrok ─────────────────────────────
echo  [2/2] Starting ngrok tunnel...
echo.
start "PermaScribe ngrok" cmd /k "ngrok http 8787"

timeout /t 3 /nobreak >nul

echo  ========================================
echo   NEXT STEPS:
echo  ========================================
echo.
echo   1. Wait for "Model loaded." in the server window
echo   2. Copy the ngrok URL from the ngrok window
echo      (looks like https://xxxx.ngrok-free.app)
echo   3. Update the Server URL in the PermaScribe app settings
echo   4. Start recording!
echo.
echo   TIP: Get a free static ngrok domain at
echo        https://dashboard.ngrok.com/domains
echo        Then use: ngrok http 8787 --domain=your-name.ngrok-free.app
echo.
echo  ========================================
echo.
pause
