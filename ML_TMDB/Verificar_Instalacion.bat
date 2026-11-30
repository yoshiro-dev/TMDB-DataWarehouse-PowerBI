@echo off
setlocal
cd /d "%~dp0"
set "NODE_PATH="
set "NODE_OPTIONS="
"runtime\node.exe" verify-portable.js --smoke
if errorlevel 1 (echo Verificacion fallida. & pause & exit /b 1)
echo Verificacion completada.
pause
