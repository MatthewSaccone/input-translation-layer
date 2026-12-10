# Primary local account app; preview remains an explicit fallback.
[CmdletBinding()]
param([switch]$Check,[switch]$Preview,[switch]$FrontendOnly,[switch]$CreateOwner)
$ErrorActionPreference = 'Stop'
if ($CreateOwner -and ($Preview -or $FrontendOnly -or $Check)) { throw '-CreateOwner must be used separately.' }
$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Application .venv not found.' }
Push-Location $PSScriptRoot
try {
    if ($Preview -or $FrontendOnly) {
        $launchArgs = @('launch_workbench.py')
        if ($FrontendOnly) { $launchArgs += '--frontend-only' }
    } else {
        $launchArgs = @('owner_workbench.py')
        if ($CreateOwner) { $launchArgs += '--create-owner' }
    }
    if ($Check) { $launchArgs += '--check' }
    & $python @launchArgs
    $code = $LASTEXITCODE
} finally { Pop-Location }
exit $code
