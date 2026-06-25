@echo off
title Update PMO AI Agent Login Names and Date Logic
echo ====================================================
echo   Updating Login Profiles and Reference Date Logic  
echo ====================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-Expression (Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/samaski1/Agent/main/download_changes.ps1' -UseBasicParsing).Content"
echo.
echo ====================================================
echo   Updates completed successfully!
echo ====================================================
echo Press any key to close.
pause > nul
