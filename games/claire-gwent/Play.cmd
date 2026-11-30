@echo off
setlocal
set "mode=Play"
if /i "%~1"=="diagnose" set "mode=Diagnose"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Launcher.ps1" %mode%
if errorlevel 1 pause
