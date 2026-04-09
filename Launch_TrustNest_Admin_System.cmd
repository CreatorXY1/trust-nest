@echo off
setlocal

cd /d "%~dp0"

set "ADMIN_EXE=admin_system\dist\TrustNestAdminSystem.exe"
set "ADMIN_PY=admin_system\admin_app.py"

if exist "%ADMIN_EXE%" (
  start "" "%ADMIN_EXE%"
  exit /b 0
)

echo [TrustNest Admin Launcher] Compiled app not found at:
echo   %ADMIN_EXE%
echo.
echo Trying Python fallback...

where py >nul 2>&1
if %errorlevel%==0 (
  start "" py -3 "%ADMIN_PY%"
  exit /b 0
)

where python >nul 2>&1
if %errorlevel%==0 (
  start "" python "%ADMIN_PY%"
  exit /b 0
)

echo.
echo [Error] Could not start TrustNest Admin System.
echo - Missing compiled exe: %ADMIN_EXE%
echo - Python launcher (py/python) not found in PATH.
echo.
echo To build the admin app executable, run:
echo   npm run admin:build
echo.
pause
exit /b 1

