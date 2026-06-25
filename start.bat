@echo off
title Transcript Maker
echo.
echo  =====================================================
echo   Transcript Maker - AI Video Transcription
echo  =====================================================
echo.

REM Check Python
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo  ERROR: Python not found. Install from https://python.org
    pause
    exit /b 1
)

REM Check ffmpeg
ffmpeg -version >nul 2>&1
if %errorlevel% neq 0 (
    echo  ERROR: ffmpeg not found!
    echo.
    echo  Install it by running this in a terminal:
    echo    winget install ffmpeg
    echo.
    echo  Then restart this script.
    pause
    exit /b 1
)

REM Install dependencies if needed
if not exist ".deps_installed" (
    echo  Installing Python dependencies ^(first run only^)...
    echo  This may take a few minutes to download PyTorch + Whisper...
    echo.
    pip install -r requirements.txt
    if errorlevel 1 (
        echo  ERROR: Failed to install dependencies.
        pause
        exit /b 1
    )
    echo installed > .deps_installed
)

echo  Starting app at http://localhost:5000
echo  Press Ctrl+C to stop.
echo.
start "" http://localhost:5000
python app.py
pause
