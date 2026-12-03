@echo off
setlocal
set "KIT_DIR=%~dp0"
node "%KIT_DIR%dsh-git-plugin-sync.mjs" %*
exit /b %ERRORLEVEL%
