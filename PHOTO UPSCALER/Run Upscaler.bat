@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to run the local upscaler.
  echo Install Node.js, then double-click this file again.
  pause
  exit /b 1
)
node "%~dp0web\local-server.js"
if errorlevel 1 pause
