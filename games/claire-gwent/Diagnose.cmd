@echo off
call "%~dp0Play.cmd" diagnose
if not errorlevel 1 pause
