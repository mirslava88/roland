param(
    [int]$DisplayX = 0,
    [int]$DisplayY = 0,
    [int]$DisplayWidth = 1920,
    [int]$DisplayHeight = 1080,
    [int]$DisplayScalePercent = 100,
    [string]$DataFile = "",
    [string]$StateFile = ""
)

if (-not $DataFile) {
    Write-Error "DataFile parameter is required"
    exit 1
}

Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName System.Windows.Forms

# Interop ships prebuilt in lib\Pdm.PsNative.dll (sources: native\powershell\src,
# built by scripts\build-powershell-assembly.mjs) instead of being compiled at
# every start.
if (-not ('TimerOverlay' -as [type])) {
    $pdmNative = Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'
    if (-not (Test-Path -LiteralPath $pdmNative)) { throw "Missing $pdmNative. Run: npm run build:powershell" }
    [void][System.Reflection.Assembly]::LoadFrom($pdmNative)
}

[TimerOverlay]::EnablePerMonitorDpiAwareness()
$overlay = New-Object TimerOverlay
$overlay.Run($DisplayX, $DisplayY, $DisplayWidth, $DisplayHeight, $DisplayScalePercent, $DataFile, $StateFile)
