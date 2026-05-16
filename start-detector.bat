@echo off
title CLASS-PASS Camera Detection System v4.0
color 0B
echo.
echo  ╔═══════════════════════════════════════════════╗
echo  ║   CLASS-PASS Camera Detection System v4.0     ║
echo  ║   Smart Classroom Occupancy Detection          ║
echo  ╚═══════════════════════════════════════════════╝
echo.

REM Check Python
python --version >nul 2>&1
if errorlevel 1 (
    echo  ❌ ERROR: Python is not installed or not in PATH
    echo     Install Python from https://python.org
    echo.
    pause
    exit /b 1
)

REM Install dependencies if needed
echo  ⏳ Checking dependencies...
pip install opencv-python requests numpy >nul 2>&1
echo  ✅ Dependencies OK
echo.

echo  Select detection mode:
echo.
echo    1. 🎥 Single Camera (DroidCam) — Demo with preview + web stream
echo    2. 📹 Multi Camera (Laptop + DroidCam) — Both cameras at once
echo    3. 🔍 Find Cameras — Scan all camera indices
echo    4. 🧪 Quick Test — Verify camera + backend connection
echo    5. 🌐 Single Camera + Web Stream Only (no desktop window)
echo.
set /p choice="  Enter choice (1-5): "

if "%choice%"=="1" (
    echo.
    set /p room="  Enter room number (e.g. 34-401): "
    set /p cam="  Enter camera index (0=laptop, 1=droidcam, auto=auto-detect): "
    echo.
    echo  Starting detector with preview + web stream...
    echo  Press Q in preview window to quit.
    echo  Web stream: http://localhost:8080
    echo.
    python camera/detector.py --room %room% --camera %cam% --preview --stream
) else if "%choice%"=="2" (
    echo.
    echo  Starting multi-camera detector with preview + web stream...
    echo  Web dashboard: http://localhost:8080
    echo.
    python camera/multi_detector.py --preview --stream
) else if "%choice%"=="3" (
    echo.
    python camera/find_camera.py
) else if "%choice%"=="4" (
    echo.
    python camera/quick_test.py
) else if "%choice%"=="5" (
    echo.
    set /p room="  Enter room number (e.g. 34-401): "
    set /p cam="  Enter camera index (0=laptop, 1=droidcam, auto=auto-detect): "
    echo.
    echo  Starting headless detector with web stream only...
    echo  View feed at: http://localhost:8080
    echo  Press Ctrl+C to quit.
    echo.
    python camera/detector.py --room %room% --camera %cam% --stream
) else (
    echo  Invalid choice. Running default single camera...
    python camera/detector.py --room 34-401 --camera auto --preview --stream
)

echo.
pause
