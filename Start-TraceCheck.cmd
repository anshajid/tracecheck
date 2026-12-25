@echo off
cd /d "%~dp0"
echo Open http://127.0.0.1:8787/ when ready. Close this window to stop TraceCheck.
node archive-server.mjs
if errorlevel 1 pause
