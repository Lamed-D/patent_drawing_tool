@echo off
setlocal
cd /d "%~dp0"
title Patent Drawing Tool - Build Windows exe
rem Usage: build.bat [all^|installer^|portable^|zip^|dir] [--no-pause]
rem   all       (default) installer + portable exe + zip
rem   installer PatentDrawingTool-Setup-{version}.exe
rem   portable  PatentDrawingTool-Portable-{version}.exe (single exe, no install)
rem   zip       PatentDrawingTool-{version}-win-x64.zip
rem   dir       unpacked folder only (fast, for testing)
rem   macOS / Linux packages are built by GitHub Actions (push a v* tag), see docs\BUILD.md.

set "TARGET=%~1"
if "%TARGET%"=="" set "TARGET=all"
if /i "%TARGET%"=="--no-pause" set "TARGET=all"
set "SCRIPT=dist"
if /i "%TARGET%"=="installer" set "SCRIPT=dist:installer"
if /i "%TARGET%"=="portable" set "SCRIPT=dist:portable"
if /i "%TARGET%"=="zip" set "SCRIPT=dist:zip"
if /i "%TARGET%"=="dir" set "SCRIPT=dist:dir"
if /i not "%TARGET%"=="all" if "%SCRIPT%"=="dist" (
  echo [ERROR] Unknown target "%TARGET%". Use all, installer, portable, zip or dir.
  exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 22+ is required. https://nodejs.org/
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/4] Installing dependencies...
  call npm install
  if errorlevel 1 goto :fail
) else (
  echo [1/4] Dependencies already installed.
)

echo [2/4] TypeScript typecheck...
call npm run typecheck
if errorlevel 1 goto :fail

echo [3/4] Running tests...
call npm test
if errorlevel 1 goto :fail

echo [4/4] Packaging (%TARGET%) - first run downloads build tools...
call npm run %SCRIPT%
if errorlevel 1 (
  echo [FAIL] Packaging failed. See docs\BUILD.md - "Troubleshooting".
  goto :fail
)

echo.
echo [OK] Done. Output in dist\:
if /i "%TARGET%"=="dir" (
  dir /b "dist\win-unpacked\*.exe"
) else (
  dir /b "dist\*.exe" "dist\*.zip" 2>nul
)
start "" "%~dp0dist"
echo %* | find /i "--no-pause" >nul || pause
exit /b 0

:fail
echo %* | find /i "--no-pause" >nul || pause
exit /b 1
