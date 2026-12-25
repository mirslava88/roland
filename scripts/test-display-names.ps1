$ErrorActionPreference = 'Stop'

# Read-only helper for test-powershell-assembly.mjs: which monitor the display configuration
# attaches to each screen. Nothing is switched or shown.
Add-Type -AssemblyName System.Windows.Forms
if (-not ('DispQuery' -as [type])) {
    [void][System.Reflection.Assembly]::LoadFrom((Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'))
}

$targets = @{}
foreach ($target in [DispQuery]::MonitorTargets()) {
    if ($target.deviceName) { $targets[$target.deviceName] = $target }
}

$result = foreach ($screen in [System.Windows.Forms.Screen]::AllScreens) {
    $target = $targets[$screen.DeviceName]
    [PSCustomObject]@{
        deviceName = $screen.DeviceName
        primary = [bool]$screen.Primary
        monitorName = if ($target) { [string]$target.friendlyName } else { $null }
        monitorPath = if ($target) { [string]$target.monitorPath } else { $null }
    }
}
ConvertTo-Json -InputObject @($result) -Compress
