@echo off
REM Task Scheduler entry point for dsh-sync-daily.ps1.
REM Kept as a .cmd so the scheduled task action stays a single unquoted path.
setlocal
chcp 65001 >nul
set "KIT=%~dp0"
if not exist "%KIT%logs" mkdir "%KIT%logs"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%KIT%dsh-sync-daily.ps1" -Kit "%KIT%." >> "%KIT%logs\dsh-sync-daily.out.log" 2>&1
exit /b %ERRORLEVEL%
