@echo off
setlocal
pushd "%~dp0" || exit /b 1
where node.exe >nul 2>&1 || goto :needNode
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 goto :needNode

set "entry=server.mjs"
if /i "%~1"=="diagnose" set "entry=diagnose.mjs"
powershell.exe -NoProfile -Command "$ErrorActionPreference = 'Stop'; if ([string]::IsNullOrWhiteSpace($env:OPENAI_API_KEY)) { $secret = Read-Host 'OpenAI API key (hidden)' -AsSecureString; try { $env:OPENAI_API_KEY = [System.Net.NetworkCredential]::new('', $secret).Password } finally { $secret.Dispose() } }; if ($env:OPENAI_API_KEY -cnotmatch '\Ask-[A-Za-z0-9_-]{40,}\z') { throw 'Key format looks incomplete. Copy the full API secret without quotes or spaces and rerun.' }; node.exe ./%entry%; exit $LASTEXITCODE"
set "result=%errorlevel%"
if not "%result%"=="0" pause
popd
exit /b %result%

:needNode
echo Install Node.js LTS version 22 or newer from https://nodejs.org/ and reopen Play.cmd.
pause
popd
exit /b 1
