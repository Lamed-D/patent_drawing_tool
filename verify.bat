@echo off
setlocal
cd /d "%~dp0"
title Patent Drawing Tool - Verify
rem Usage: verify.bat [--no-pause]
rem   Same checks as CI: lint, format, typecheck, unit tests, build, and a headless render of the
rem   example drawings with the real app (PNG / SVG output is checked).

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 22+ is required. https://nodejs.org/
  if /i "%~1" NEQ "--no-pause" pause
  exit /b 1
)

if not exist "node_modules" (
  echo [INFO] Installing dependencies...
  call npm install
  if errorlevel 1 goto :fail
)

echo [1/6] ESLint...
call npm run lint
if errorlevel 1 goto :fail

echo [2/6] Prettier format check...
call npm run format:check
if errorlevel 1 (
  echo [HINT] Run "npm run format" to fix formatting.
  goto :fail
)

echo [3/6] TypeScript typecheck...
call npm run typecheck
if errorlevel 1 goto :fail

echo [4/6] Unit and editor tests (Vitest)...
call npm test
if errorlevel 1 goto :fail

echo [5/6] Production build...
call npm run build
if errorlevel 1 goto :fail

echo [6/6] Headless render smoke test (examples\*.pbd)...
call npm run smoke
if errorlevel 1 goto :fail

echo.
echo [OK] All checks passed: lint, format, typecheck, tests, build, render.
if /i "%~1" NEQ "--no-pause" pause
exit /b 0

:fail
echo.
echo [FAIL] Verification stopped at the step above.
if /i "%~1" NEQ "--no-pause" pause
exit /b 1
