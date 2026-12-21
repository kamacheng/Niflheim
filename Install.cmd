@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 LTS from https://nodejs.org/
  pause
  exit /b 1
)
node "%~dp0scripts\manage.cjs" install %*
set "rc=%errorlevel%"
if not "%rc%"=="0" echo Niflheim install failed.
pause
exit /b %rc%
