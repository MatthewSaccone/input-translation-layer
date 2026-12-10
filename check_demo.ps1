# Check account mode by default, or the explicitly selected preview.
[CmdletBinding()]
param([switch]$Preview,[switch]$Background,[switch]$FrontendOnly)
$ErrorActionPreference = 'Stop'
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Application .venv not found.' }
Push-Location $PSScriptRoot
try {
    if ($Preview -or $FrontendOnly) {
        $checkArgs = @('check_workbench.py')
        if ($FrontendOnly) { $checkArgs += '--frontend-only' }
    } else {
        $checkArgs = @('check_account_workbench.py')
    }
    if ($Background) { $checkArgs += '--background' }
    & $python @checkArgs
    $code = $LASTEXITCODE
} finally { Pop-Location }
exit $code
