@echo off
rem PCO launcher (target of the "PCO" shortcut). Starts the local server and opens the app.
cd /d "%~dp0.."
title PCO - Precast Crane Optimizer (close this window to stop)
set "PATH=C:\Program Files\nodejs;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install the LTS version from https://nodejs.org then run this again.
  pause
  exit /b 1
)

rem Create or refresh the desktop / folder shortcuts (also fixes them after the folder is moved).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0make-shortcuts.ps1" >nul 2>nul

rem Already running? Just open the browser.
curl -s -o nul --max-time 2 http://localhost:5173/
if not errorlevel 1 (
  start "" http://localhost:5173/
  exit /b 0
)

if not exist node_modules (
  echo Installing dependencies - first run only, this takes a few minutes...
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)

echo Starting PCO... the app opens in your browser. Keep this window open while you work.
call npm run dev -- --open
pause
