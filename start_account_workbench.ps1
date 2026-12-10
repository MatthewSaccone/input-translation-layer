[CmdletBinding()]
param([switch]$CreateOwner,[switch]$Check,[switch]$NoResearch)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Application .venv not found.' }
    $arguments = @('owner_workbench.py')
    if ($CreateOwner) { $arguments += '--create-owner' }
    if ($Check) { $arguments += '--check' }
    if ($NoResearch) { $arguments += '--no-research' }
    & $python @arguments
    exit $LASTEXITCODE
} finally { Pop-Location }
