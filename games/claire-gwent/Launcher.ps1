param([ValidateSet('Play','Diagnose','Tools')][string]$Mode = 'Play')
$ErrorActionPreference = 'Stop'
$dataDir = Join-Path $env:LOCALAPPDATA 'ClaireGwentData'
$keyFile = Join-Path $dataDir 'openai.dpapi'

function Read-Key {
    $secret = Read-Host 'OpenAI API key (hidden)' -AsSecureString
    if ([Net.NetworkCredential]::new('', $secret).Password -cnotmatch '\Ask-[A-Za-z0-9_-]{40,}\z') {
        $secret.Dispose()
        throw 'Key looks incomplete. Copy the whole key without spaces.'
    }
    return $secret
}

function Save-Key($secret) {
    [IO.Directory]::CreateDirectory($dataDir) | Out-Null
    $temp = Join-Path $dataDir ([guid]::NewGuid().ToString())
    try {
        [IO.File]::WriteAllText($temp, (ConvertFrom-SecureString $secret))
        if ([IO.File]::Exists($keyFile)) { [IO.File]::Replace($temp,$keyFile,"$temp.bak") }
        else { [IO.File]::Move($temp,$keyFile) }
    } finally { foreach ($file in $temp,"$temp.bak") { if (Test-Path $file) { Remove-Item $file } } }
}

function Set-ProcessKey {
    if ($env:OPENAI_API_KEY) {
        if ($env:OPENAI_API_KEY -cnotmatch '\Ask-[A-Za-z0-9_-]{40,}\z') { throw 'OPENAI_API_KEY looks incomplete.' }
        return
    }
    if (Test-Path $keyFile) {
        try { $secret = ConvertTo-SecureString ([IO.File]::ReadAllText($keyFile)) }
        catch { throw 'Saved key could not be decrypted. Use Tools to replace or forget it.' }
    } else {
        $secret = Read-Key
    }
    try {
        if (!(Test-Path $keyFile) -and (Read-Host 'Remember this key for your Windows account? [y/N]') -eq 'y') { Save-Key $secret }
        $env:OPENAI_API_KEY = [Net.NetworkCredential]::new('', $secret).Password
    } finally { $secret.Dispose() }
}

if ($Mode -eq 'Tools') {
    switch (Read-Host 'D Diagnostics | U Update | B Roll back | R Replace saved key | F Forget saved key') {
        'D' { $Mode = 'Diagnose' }
        'U' { & "$PSScriptRoot\Setup.ps1"; return }
        'B' { & "$PSScriptRoot\Setup.ps1" -Rollback; return }
        'R' { $secret = Read-Key; try { Save-Key $secret } finally { $secret.Dispose() }; Write-Host 'Key saved.'; return }
        'F' { if (Test-Path $keyFile) { Remove-Item $keyFile }; Write-Host 'Saved key cleared.'; return }
        default { return }
    }
}

$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (!$node -or [int]((& $node --version).TrimStart('v').Split('.')[0]) -lt 22) {
    throw 'Install Node.js LTS version 22 or newer from https://nodejs.org/'
}
if ($Mode -eq 'Diagnose') {
    Set-ProcessKey
    & $node (Join-Path $PSScriptRoot 'diagnose.mjs')
    exit $LASTEXITCODE
}

$port = if ($env:PORT) { [int]$env:PORT } else { 8787 }
if ($port -lt 1 -or $port -gt 65535) { throw 'PORT must be between 1 and 65535.' }
$url = "http://127.0.0.1:$port/"
function Is-Ready {
    try { return (Invoke-RestMethod ($url + 'health') -TimeoutSec 1).app -eq 'claire-gwent' }
    catch { return $false }
}
$mutex = [Threading.Mutex]::new($false, "Local\ClaireGwentLaunch$port")
$locked = $false
try {
    try { $locked = $mutex.WaitOne(60000) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Another launcher is starting. Try again shortly.' }
    if (Is-Ready) { Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue; Start-Process $url; return }
    Set-ProcessKey
    $env:CLAIRE_DATA_DIR = $dataDir
    $server = Start-Process $node -ArgumentList 'server.mjs' -WorkingDirectory $PSScriptRoot -NoNewWindow -PassThru
    Remove-Item Env:OPENAI_API_KEY -ErrorAction SilentlyContinue
    for ($i = 0; $i -lt 50; $i++) {
        if ($server.HasExited) { throw 'Server exited during startup. Check the terminal and port.' }
        if (Is-Ready) { break }
        Start-Sleep -Milliseconds 200
    }
    if (!(Is-Ready)) { $server.Kill(); throw 'Local server failed its readiness check.' }
    Start-Process $url
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
$server.WaitForExit()
exit $server.ExitCode
