@echo off
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=
node scripts\build-powershell-assembly.mjs
if errorlevel 1 exit /b 1
node_modules\electron\dist\electron.exe .
