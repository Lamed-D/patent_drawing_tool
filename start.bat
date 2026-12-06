@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Patent Drawing Tool
rem Usage: start.bat [drawing.pbd]
rem   Runs the editor in dev mode (hot reload). A .pbd path (or drag a file onto this bat) opens it.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 22+ is required. https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed.
    pause
    exit /b 1
  )
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo [INFO] Downloading Electron binary...
  node "node_modules\electron\install.js"
  if errorlevel 1 (
    echo [ERROR] Electron binary download failed.
    pause
    exit /b 1
  )
)

if "%~1"=="" (
  echo [START] Launching Patent Drawing Tool...
  call npm run dev
) else (
  if not exist "%~f1" (
    echo [ERROR] File not found: %~1
    pause
    exit /b 1
  )
  echo [START] Launching Patent Drawing Tool with %~nx1 ...
  call npm run dev -- -- "%~f1"
)
if errorlevel 1 (
  echo [ERROR] Failed to start Patent Drawing Tool.
  pause
  exit /b 1
)
endlocal
