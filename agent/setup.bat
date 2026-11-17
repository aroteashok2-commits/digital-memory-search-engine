@echo off
setlocal
title Digital Memory Search Engine — Agent Installer

echo ======================================================
echo   DIGITAL MEMORY SEARCH ENGINE - WINDOWS INSTALLER
echo ======================================================
echo.

node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in your PATH.
    echo Please install Node.js 22+ from https://nodejs.org and rerun this script.
    pause
    exit /b 1
)

echo [1/3] Verifying Node.js...
node -v

echo.
echo [2/3] Executing PowerShell agent installer...
powershell -ExecutionPolicy Bypass -File "%~dp0install-agent.ps1"

echo.
echo [3/3] Installation complete!
echo.
pause

