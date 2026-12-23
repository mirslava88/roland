@echo off
set ELECTRON_RUN_AS_NODE=
node scripts\build-powershell-assembly.mjs
if errorlevel 1 exit /b 1
npx electron-vite dev
