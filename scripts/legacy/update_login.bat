@echo off
title Update PMO AI Agent Login Names and Date Logic
echo ====================================================
echo   Updating Login Profiles and Reference Date Logic  
echo ====================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0download_changes.ps1"
echo.
echo ====================================================
echo   Updates completed successfully!
echo ====================================================
echo Press any key to close.
pause > nul
