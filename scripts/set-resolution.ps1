param(
    [Parameter(Mandatory = $true)][string]$DeviceName,
    [Parameter(Mandatory = $true)][int]$Width,
    [Parameter(Mandatory = $true)][int]$Height,
    [int]$Frequency = 0
)

# Interop ships prebuilt in lib\Pdm.PsNative.dll (sources: native\powershell\src,
# built by scripts\build-powershell-assembly.mjs) instead of being compiled at
# every start.
if (-not ('DispApply' -as [type])) {
    $pdmNative = Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'
    if (-not (Test-Path -LiteralPath $pdmNative)) { throw "Missing $pdmNative. Run: npm run build:powershell" }
    [void][System.Reflection.Assembly]::LoadFrom($pdmNative)
}

$mode = New-Object DispApply+DEVMODE
$mode.dmSize = [int16][System.Runtime.InteropServices.Marshal]::SizeOf($mode)
[void][DispApply]::EnumDisplaySettings($DeviceName, [DispApply]::ENUM_CURRENT_SETTINGS, [ref]$mode)

$mode.dmPelsWidth  = $Width
$mode.dmPelsHeight = $Height
$fields = [DispApply]::DM_PELSWIDTH -bor [DispApply]::DM_PELSHEIGHT
if ($Frequency -gt 0) {
    $mode.dmDisplayFrequency = $Frequency
    $fields = $fields -bor [DispApply]::DM_DISPLAYFREQUENCY
}
$mode.dmFields = $fields

$flags = [DispApply]::CDS_UPDATEREGISTRY -bor [DispApply]::CDS_GLOBAL
$rc = [DispApply]::ChangeDisplaySettingsEx($DeviceName, [ref]$mode, [IntPtr]::Zero, $flags, [IntPtr]::Zero)
exit $rc
