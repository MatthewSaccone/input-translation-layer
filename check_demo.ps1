# Check an already running local HU LAB application without starting or stopping it.
[CmdletBinding()]
param([switch]$Offline, [switch]$Background)
$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    Write-Error 'Application .venv not found. Set up the application environment first.'
    exit 1
}
$checkArgs = @((Join-Path $PSScriptRoot 'check_demo.py'))
if ($Offline) { $checkArgs += '--offline' }
if ($Background) { $checkArgs += '--background' }
& $python @checkArgs
exit $LASTEXITCODE
