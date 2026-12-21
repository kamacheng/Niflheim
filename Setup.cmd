@echo off
setlocal
chcp 65001 >nul
where git.exe >nul 2>&1
if errorlevel 1 (
  echo Please install Git for Windows from https://git-scm.com/
  goto :failed
)
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 LTS from https://nodejs.org/
  goto :failed
)
set "dest=%USERPROFILE%\Niflheim"
if exist "%dest%" (
  echo Folder already exists. Use Install.cmd or Update.cmd in your existing clone.
  echo "%dest%"
  goto :failed
)
echo Sign in to GitHub with an account that can access the private Niflheim repository.
git clone --branch main --single-branch https://github.com/kamacheng/Niflheim.git "%dest%"
if errorlevel 1 goto :failed
echo Installed tools in "%dest%"
echo Next time double-click Update.cmd in that folder.
call "%dest%\Install.cmd" %*
exit /b %errorlevel%

:failed
pause
exit /b 1
