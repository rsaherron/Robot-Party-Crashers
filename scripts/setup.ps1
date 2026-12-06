[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$version = (Get-Content (Join-Path $repoRoot '.node-version') -Raw).Trim()
$toolsDir = Join-Path $repoRoot '.tools'
$nodeDir = Join-Path $toolsDir 'node'
$nodeExe = Join-Path $nodeDir 'node.exe'

$needsInstall = $true
if (Test-Path $nodeExe) {
    $currentVersion = (& $nodeExe -v).Trim()
    if ($currentVersion -eq "v$version") {
        $needsInstall = $false
        Write-Host "Local Node.js $currentVersion already installed in .tools/node"
    }
}

if ($needsInstall) {
    Write-Host "Installing portable Node.js v$version into .tools/node..."
    New-Item -ItemType Directory -Force -Path $toolsDir | Out-Null
    $zipPath = Join-Path $toolsDir 'node.zip'
    $extractDir = Join-Path $toolsDir '_extract'

    if (Test-Path $nodeDir) { Remove-Item -Recurse -Force $nodeDir }
    if (Test-Path $extractDir) { Remove-Item -Recurse -Force $extractDir }
    if (Test-Path $zipPath) { Remove-Item -Force $zipPath }

    $url = "https://nodejs.org/dist/v$version/node-v$version-win-x64.zip"
    Invoke-WebRequest -Uri $url -OutFile $zipPath -UseBasicParsing
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force

    $extractedRoot = Join-Path $extractDir "node-v$version-win-x64"
    if (-not (Test-Path $extractedRoot)) {
        throw "Expected extracted folder not found at $extractedRoot"
    }

    Move-Item -Path $extractedRoot -Destination $nodeDir
    Remove-Item -Force $zipPath
    Remove-Item -Recurse -Force $extractDir
    Write-Host "Installed Node.js $(& $nodeExe -v) locally."
}

$env:PATH = "$nodeDir;$env:PATH"

$packageJson = Join-Path $repoRoot 'package.json'
if (Test-Path $packageJson) {
    $lockFile = Join-Path $repoRoot 'package-lock.json'
    Push-Location $repoRoot
    try {
        if (Test-Path $lockFile) {
            Write-Host "Installing npm dependencies via npm ci..."
            & (Join-Path $nodeDir 'npm.cmd') ci
        } else {
            Write-Host "Installing npm dependencies via npm install..."
            & (Join-Path $nodeDir 'npm.cmd') install
        }
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } finally {
        Pop-Location
    }
}
