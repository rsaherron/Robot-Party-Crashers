$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$nodeDir = Join-Path $repoRoot '.tools\node'
if (Test-Path $nodeDir) {
    $env:PATH = "$nodeDir;$env:PATH"
}
& npx.cmd @args
exit $LASTEXITCODE
