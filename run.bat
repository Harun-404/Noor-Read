@echo off
title Noor Read - quick run
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 24 or newer is needed: https://nodejs.org & pause & exit /b 1)
if not exist "node_modules\.bin\electron.cmd" (
  echo First run: installing dependencies, this takes a few minutes...
  call npm ci || (echo Install failed. & pause & exit /b 1)
)
call npm start || (echo The app exited with an error. & pause & exit /b 1)
