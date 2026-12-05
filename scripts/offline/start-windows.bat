@echo off
rem Serves this folder at http://localhost:8765/ and opens the browser. Close this window to stop.
cd /d "%~dp0"
set PORT=8765
echo VRP-Learn: http://localhost:%PORT%/  (close this window to stop)
where py >nul 2>nul && (start "" http://localhost:%PORT%/ & py -3 -m http.server %PORT% --bind 127.0.0.1 & goto :eof)
python -c "import sys; sys.exit(sys.version_info[0] < 3)" >nul 2>nul && (start "" http://localhost:%PORT%/ & python -m http.server %PORT% --bind 127.0.0.1 & goto :eof)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1" -Port %PORT%
pause
