# Launch the local review application with native scientific execution enabled by default.
[CmdletBinding()]
param(
    [switch]$Check,
    [switch]$Offline,
    [switch]$NoNative,
    [string]$NativeRunsDir,
    [string]$MacAmpDir,
    [string]$RlDiffusionDir
)
$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    Write-Error 'Application .venv not found. Set up the application environment first.'
    exit 1
}
$launchArgs = @((Join-Path $PSScriptRoot 'launch_local.py'))
if ($Check) { $launchArgs += '--check' }
if ($Offline) { $launchArgs += '--offline' }
if ($NoNative) { $launchArgs += '--no-native' }
if ($NativeRunsDir) { $launchArgs += @('--native-runs-dir', $NativeRunsDir) }
if ($MacAmpDir) { $launchArgs += @('--mac-amp-dir', $MacAmpDir) }
if ($RlDiffusionDir) { $launchArgs += @('--rl-diffusion-dir', $RlDiffusionDir) }
Push-Location -LiteralPath $PSScriptRoot
try {
    & $python @launchArgs
    $code = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $code