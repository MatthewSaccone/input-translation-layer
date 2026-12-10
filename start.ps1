# Account workbench is the primary interface. Preview is an explicit fallback.
[CmdletBinding()]
param([switch]$Check,[switch]$Preview,[switch]$FrontendOnly,[switch]$Offline,[switch]$NoNative,[switch]$NoResearch,[switch]$CreateOwner)
$ErrorActionPreference = 'Stop'
if ($CreateOwner -and ($Preview -or $FrontendOnly -or $Check)) { throw '-CreateOwner must be used separately.' }
$launchArgs = @{}
if ($Check) { $launchArgs.Check = $true }
if ($Preview -or $FrontendOnly) {
    if ($FrontendOnly) { $launchArgs.FrontendOnly = $true }
    & (Join-Path $PSScriptRoot 'start_workbench.ps1') @launchArgs
} else {
    if ($CreateOwner) { $launchArgs.CreateOwner = $true }
    # In account mode, -NoNative and -NoResearch both start without algorithm execution.
    if ($NoResearch -or $NoNative) { $launchArgs.NoResearch = $true }
    & (Join-Path $PSScriptRoot 'start_account_workbench.ps1') @launchArgs
}
exit $LASTEXITCODE
