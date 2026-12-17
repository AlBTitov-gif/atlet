@echo off
setlocal
set "shell=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
set "bundled=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\native\powershell\pwsh.exe"
if exist "%bundled%" set "shell=%bundled%"
if exist "%ProgramFiles%\PowerShell\7\pwsh.exe" set "shell=%ProgramFiles%\PowerShell\7\pwsh.exe"
"%shell%" -NoProfile -STA -File "%~dp0setup.ps1"
if errorlevel 1 pause
