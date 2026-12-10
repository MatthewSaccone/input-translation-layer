<#
Copies an installed MAC-AMP release folder into this project (vendor\mac-amp) so the application can
start it itself. The copy never includes your OpenAI key, Git history or caches.

MAC-AMP saves the OpenAI key you give it inside its own folder (config\openai-api-key.txt), so this
script refuses to put that folder anywhere under OneDrive. Move the project out of OneDrive first
(for example to C:\dev\research-agent-system), or pass -Destination with a folder outside it.
#>
[CmdletBinding()]
param(
    [string]$Source = 'C:\MAC-AMP',
    [string]$Destination = (Join-Path $PSScriptRoot 'vendor\mac-amp'),
    [switch]$AllowOneDrive
)
$ErrorActionPreference = 'Stop'
$ExpectedWeightsBytes = 340569639

function Test-UnderOneDrive([string]$Path) {
    $full = [IO.Path]::GetFullPath($Path)
    foreach ($root in @($env:OneDrive, $env:OneDriveConsumer, $env:OneDriveCommercial)) {
        if ($root) {
            $prefix = [IO.Path]::GetFullPath($root).TrimEnd('\') + '\'
            if ($full.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { return $true }
        }
    }
    return ($full -match '(?i)\\OneDrive[^\\]*\\')
}

$Source = [IO.Path]::GetFullPath($Source)
$Destination = [IO.Path]::GetFullPath($Destination)
$weights = 'checkpoints\pretrained\pytorch_model.bin'

if (-not (Test-Path -LiteralPath (Join-Path $Source 'ASSETS.json'))) { throw "STOP: $Source is not a MAC-AMP release folder (ASSETS.json is missing)." }
if (-not (Test-Path -LiteralPath (Join-Path $Source $weights))) { throw "STOP: $Source is missing $weights." }
$size = (Get-Item -LiteralPath (Join-Path $Source $weights)).Length
if ($size -ne $ExpectedWeightsBytes) { throw "STOP: the model weights are $size bytes; expected $ExpectedWeightsBytes (a small file is an unpulled Git LFS placeholder)." }
if ($Destination.TrimEnd('\') -ieq $Source.TrimEnd('\') -or $Destination.StartsWith($Source.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'STOP: the destination must not be inside the source folder.'
}
if ((Test-UnderOneDrive $Destination) -and -not $AllowOneDrive) {
    throw "STOP: $Destination is under OneDrive, and MAC-AMP stores your OpenAI key in that folder. Move the project out of OneDrive, or use -Destination with a folder outside it."
}

Write-Host "Copying $Source -> $Destination (about 340 MB of weights; this can take a minute)..."
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
# Never copy Git history, caches or the key file. Robocopy exit codes below 8 mean success.
robocopy $Source $Destination /E /XD .git __pycache__ /XF openai-api-key.txt /NFL /NDL /NP /R:1 /W:1 | Out-Null
if ($LASTEXITCODE -ge 8) { throw "STOP: copying failed (robocopy exit code $LASTEXITCODE)." }

# MAC-AMP's release list expects the key file to exist and be empty. It writes the key there later.
New-Item -ItemType Directory -Force -Path (Join-Path $Destination 'config') | Out-Null
Set-Content -LiteralPath (Join-Path $Destination 'config\openai-api-key.txt') -Value '' -NoNewline

$copied = (Get-Item -LiteralPath (Join-Path $Destination $weights)).Length
if ($copied -ne $ExpectedWeightsBytes) { throw "STOP: the copied weights are $copied bytes; expected $ExpectedWeightsBytes." }
$a = (Get-FileHash -LiteralPath (Join-Path $Source 'ASSETS.json')).Hash
$b = (Get-FileHash -LiteralPath (Join-Path $Destination 'ASSETS.json')).Hash
if ($a -ne $b) { throw 'STOP: ASSETS.json differs after copying.' }

$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (Test-Path -LiteralPath $python) {
    Write-Host 'Verifying every file against MAC-AMP''s own release list...'
    Push-Location $Destination
    try { & $python 'deployment\verify_bundle.py' --hash; $verified = ($LASTEXITCODE -eq 0) } finally { Pop-Location }
    if (-not $verified) { throw 'STOP: MAC-AMP''s bundle verification failed. Read the message above.' }
}

Write-Host ''
Write-Host "Done. MAC-AMP is at $Destination"
Write-Host 'Next: set HULAB_MACAMP=1 (and optionally HULAB_MACAMP_AUTOSTART=1), start the app, open Settings and press Start MAC-AMP.'
Write-Host "Your old $Source folder still holds your OpenAI key in config\openai-api-key.txt. Delete the folder or empty that file once the new copy works."
