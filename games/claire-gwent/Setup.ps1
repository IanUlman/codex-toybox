# Standalone per-user installer and updater, compatible with Windows PowerShell 5.1.
param([switch]$Rollback)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$repo = 'IanUlman/codex-toybox'
$branch = 'claire-gwent-prototype'
$api = "https://api.github.com/repos/$repo"
$root = Join-Path $env:LOCALAPPDATA 'Programs\ClaireGwent'
$releases = Join-Path $root 'releases'
$state = Join-Path $root 'versions.json'
$headers = @{ 'User-Agent' = 'ClaireGwent-Windows-Setup' }

function Write-State($active, $previous) {
    $temp = Join-Path $root ([guid]::NewGuid().ToString())
    try {
        [IO.File]::WriteAllText($temp, (@{active=$active; previous=$previous} | ConvertTo-Json))
        if ([IO.File]::Exists($state)) { [IO.File]::Replace($temp,$state,"$state.bak") }
        else { [IO.File]::Move($temp,$state) }
    } finally { if (Test-Path $temp) { Remove-Item $temp } }
}

function Install-Shortcuts {
    $entry = Join-Path $root 'Start.ps1'
    $dispatcher = @'
param([ValidateSet("Play","Tools")]$Mode)
$ErrorActionPreference = "Stop"
try {
    $revision = (Get-Content -Raw (Join-Path $PSScriptRoot "versions.json") | ConvertFrom-Json).active
    if ($revision -cnotmatch "^[0-9a-f]{40}$") { throw "Invalid installed revision." }
    & (Join-Path $PSScriptRoot "releases\$revision\Launcher.ps1") $Mode
} catch { Write-Host $_.Exception.Message; Read-Host "Press Enter to close"; exit 1 }
if ($Mode -eq "Tools") { Read-Host "Press Enter to close" }
'@
    [IO.File]::WriteAllText($entry,$dispatcher)
    $shell = New-Object -ComObject WScript.Shell
    foreach ($mode in 'Play','Tools') {
        $name = if ($mode -eq 'Play') { 'Gwent Against Claire' } else { 'Gwent Against Claire Tools' }
        $shortcut = $shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) "$name.lnk"))
        $shortcut.TargetPath = Join-Path $PSHOME 'powershell.exe'
        $shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$entry`" $mode"
        $shortcut.WorkingDirectory = $root
        $shortcut.Save()
    }
}

function Get-BlobHash($file) {
    $bytes = [IO.File]::ReadAllBytes($file)
    $prefix = [Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)" + [char]0)
    $hash = [Security.Cryptography.SHA1]::Create()
    try {
        [void]$hash.TransformBlock($prefix,0,$prefix.Length,$prefix,0)
        [void]$hash.TransformFinalBlock($bytes,0,$bytes.Length)
        return [BitConverter]::ToString($hash.Hash).Replace('-','').ToLowerInvariant()
    } finally { $hash.Dispose() }
}

$mutex = [Threading.Mutex]::new($false,'Local\ClaireGwentSetup')
$locked = $false
$stage = $null
try {
    try { $locked = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'Another setup or update is running.' }
    [IO.Directory]::CreateDirectory($releases) | Out-Null
    $installed = if (Test-Path $state) { Get-Content -Raw $state | ConvertFrom-Json }
    if ($Rollback) {
        $old = $installed.previous
        if (!$old -or $old -cnotmatch '^[0-9a-f]{40}$' -or !(Test-Path "$releases\$old\Launcher.ps1")) {
            throw 'No previous installed release is available.'
        }
        Write-State $old $installed.active
        Write-Host 'Previous release selected. Restart the game when your match is finished.'
        return
    }
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (!$node -or [int]((& $node --version).TrimStart('v').Split('.')[0]) -lt 22) {
        throw 'Install Node.js LTS version 22 or newer from https://nodejs.org/ and run Setup again.'
    }
    $commit = Invoke-RestMethod "$api/commits/$branch" -Headers $headers
    $revision = $commit.sha
    if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Invalid revision from GitHub.' }
    if ($installed.active -eq $revision) { Install-Shortcuts; Write-Host 'Already up to date.'; return }
    $tree = Invoke-RestMethod "$api/git/trees/$($commit.commit.tree.sha)?recursive=1" -Headers $headers
    if ($tree.truncated) { throw 'Incomplete GitHub file listing.' }
    $prefix = 'games/claire-gwent/'
    $files = @($tree.tree | Where-Object { $_.type -ne 'tree' -and $_.path.StartsWith($prefix) })
    $stage = Join-Path $releases ([guid]::NewGuid().ToString())
    [IO.Directory]::CreateDirectory($stage) | Out-Null
    foreach ($file in $files) {
        $name = $file.path.Substring($prefix.Length)
        foreach ($part in $name.Split('/')) {
            if ($part -notmatch '^[a-z0-9_-][a-z0-9_.-]*$' -or $part.EndsWith('.') -or
                $part -match '^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)') { throw 'Unsafe download path.' }
        }
        if ($file.mode -notin '100644','100755' -or $file.type -ne 'blob') { throw 'Unexpected file type.' }
        $dest = Join-Path $stage $name
        if (Test-Path -LiteralPath $dest) { throw 'Duplicate download path.' }
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($dest)) | Out-Null
        Invoke-WebRequest "https://raw.githubusercontent.com/$repo/$revision/$($file.path)" -Headers $headers -UseBasicParsing -OutFile $dest
        if ((Get-BlobHash $dest) -cne $file.sha) { throw "Download verification failed for $name." }
    }
    foreach ($required in 'server.mjs','Launcher.ps1','Setup.ps1','diagnose.mjs','public/index.html','server.test.mjs') {
        if (!(Test-Path -LiteralPath (Join-Path $stage $required) -PathType Leaf)) { throw "Missing $required." }
    }
    Push-Location $stage
    try {
        & $node --test
        if ($LASTEXITCODE -ne 0) { throw 'Release tests failed.' }
    } finally { Pop-Location }
    $target = Join-Path $releases $revision
    if (Test-Path $target) {
        # A rollback can leave this revision installed. Verify the existing copy before reuse.
        foreach ($file in $files) {
            if ((Get-BlobHash (Join-Path $target $file.path.Substring($prefix.Length))) -cne $file.sha) {
                throw 'Previously installed release failed verification.'
            }
        }
    } else { [IO.Directory]::Move($stage,$target) }
    Install-Shortcuts
    Write-State $revision $installed.active
    Write-Host "Installed $revision. Open Gwent Against Claire on your desktop."
} finally {
    if ($stage -and (Test-Path $stage)) { Remove-Item -LiteralPath $stage -Recurse -Force }
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
