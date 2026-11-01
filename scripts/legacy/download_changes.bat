@echo off
title Download PMO AI Agent Updates
echo Starting download of updated files from GitHub...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0download_changes.ps1"
echo.
echo Process complete. Press any key to exit.
pause > nul
