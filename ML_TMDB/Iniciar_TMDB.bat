@echo off
setlocal
cd /d "%~dp0"
set "NODE_PATH="
set "NODE_OPTIONS="
if not exist "runtime\node.exe" (echo Falta runtime\node.exe & pause & exit /b 1)
echo Abre http://localhost:3000 en el navegador. Ctrl+C detiene el servidor.
"runtime\node.exe" app.js
if errorlevel 1 pause
