@echo off
title Rentgen
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0rentgen\server.ps1"
if errorlevel 1 pause
