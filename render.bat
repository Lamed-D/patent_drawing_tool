@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
cd /d "%~dp0"
title Patent Drawing Tool - Render
rem Usage:
rem   render.bat drawing.pbd [out.png^|out.svg] [scale]   one drawing (default: drawing.png next to it, scale 3)
rem   render.bat folder [scale]                          every .pbd in the folder -> .png next to each
rem Headless: uses the app's own exporter in a hidden window; does not disturb an open editor.
rem scale 2 = review, 3 = filing (default). This is the KR_PATENT_SKILL render_pbd.mjs replacement.

if "%~1"=="" (
  echo Usage: render.bat drawing.pbd [out.png^|out.svg] [scale]
  echo        render.bat folder [scale]
  exit /b 1
)

if not exist "node_modules\electron\dist\electron.exe" (
  if not exist "node_modules" call npm install
  node "node_modules\electron\install.js"
)
if not exist "out\main\index.js" (
  echo [INFO] Building the app once...
  call npm run build >nul
  if errorlevel 1 (
    echo [ERROR] build failed.
    exit /b 1
  )
)
set "ELECTRON=node_modules\electron\dist\electron.exe"

if exist "%~f1\" (
  set "SCALE=%~2"
  if "!SCALE!"=="" set "SCALE=3"
  set /a N=0, BAD=0
  for %%F in ("%~f1\*.pbd") do (
    "%ELECTRON%" . --render "%%~fF" "%%~dpnF.png" --scale !SCALE!
    if errorlevel 1 (set /a BAD+=1 & echo [FAIL] %%~nxF) else (set /a N+=1 & echo [OK] %%~nF.png)
  )
  echo.
  echo Rendered !N! drawing^(s^), !BAD! failed.
  if !BAD! GTR 0 exit /b 1
  exit /b 0
)

if not exist "%~f1" (
  echo [ERROR] Not found: %~1
  exit /b 1
)
set "OUT=%~2"
set "SCALE=%~3"
if "!OUT!"=="" set "OUT=%~dpn1.png"
rem a bare number as the 2nd argument is the scale
echo !OUT!| findstr /r "^[0-9.][0-9.]*$" >nul && (set "SCALE=!OUT!" & set "OUT=%~dpn1.png")
if "!SCALE!"=="" set "SCALE=3"
"%ELECTRON%" . --render "%~f1" "!OUT!" --scale !SCALE!
if errorlevel 1 (
  echo [FAIL] render failed: %~nx1
  exit /b 1
)
echo [OK] !OUT!
endlocal
