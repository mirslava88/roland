[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Windows.Forms

# Interop ships prebuilt in lib\Pdm.PsNative.dll (sources: native\powershell\src,
# built by scripts\build-powershell-assembly.mjs) instead of being compiled at
# every start.
if (-not ('DispQuery' -as [type])) {
    $pdmNative = Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'
    if (-not (Test-Path -LiteralPath $pdmNative)) { throw "Missing $pdmNative. Run: npm run build:powershell" }
    [void][System.Reflection.Assembly]::LoadFrom($pdmNative)
}

function Get-DevMode {
    $m = New-Object DispQuery+DEVMODE
    $m.dmSize = [int16][System.Runtime.InteropServices.Marshal]::SizeOf($m)
    return $m
}

# A screen is named after the monitor attached to its device. The display configuration knows
# that pairing; the WMI monitor list has its own order, which is not the order of the screens.
$targets = @{}
foreach ($target in [DispQuery]::MonitorTargets()) {
    if ($target.deviceName) { $targets[$target.deviceName] = $target }
}
$monitorIds = $null

$result = @()
foreach ($screen in [System.Windows.Forms.Screen]::AllScreens) {
    $current = Get-DevMode
    [void][DispQuery]::EnumDisplaySettings($screen.DeviceName, -1, [ref]$current)

    $modesMap = @{}
    $j = 0
    while ($true) {
        $mode = Get-DevMode
        if (-not [DispQuery]::EnumDisplaySettings($screen.DeviceName, $j, [ref]$mode)) { break }
        $j++
        if ($mode.dmBitsPerPel -lt 32) { continue }
        $key = "$($mode.dmPelsWidth)x$($mode.dmPelsHeight)x$($mode.dmDisplayFrequency)"
        if (-not $modesMap.ContainsKey($key)) {
            $modesMap[$key] = [PSCustomObject]@{
                width = [int]$mode.dmPelsWidth
                height = [int]$mode.dmPelsHeight
                frequency = [int]$mode.dmDisplayFrequency
            }
        }
    }

    $sortedModes = @($modesMap.Values | Sort-Object `
        -Property @{Expression = { $_.width * $_.height }; Descending = $true},
                  @{Expression = { $_.frequency }; Descending = $true})

    $friendlyName = $screen.DeviceName
    $attached = $targets[$screen.DeviceName]
    if ($attached) {
        if ($attached.friendlyName) {
            $friendlyName = $attached.friendlyName
        }
        elseif ($attached.monitorPath) {
            # The configuration gives no name for this monitor: read it from the monitor's own record.
            if ($null -eq $monitorIds) {
                $monitorIds = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID -ErrorAction SilentlyContinue)
            }
            $instance = $attached.monitorPath
            if ($instance.StartsWith('\\?\')) { $instance = $instance.Substring(4) }
            $suffix = $instance.IndexOf('#{')
            if ($suffix -ge 0) { $instance = $instance.Substring(0, $suffix) }
            $instance = $instance.Replace('#', '\')
            $m = $monitorIds | Where-Object { $_.InstanceName -and $_.InstanceName.StartsWith($instance, [StringComparison]::OrdinalIgnoreCase) } | Select-Object -First 1
            if ($m -and $m.UserFriendlyName) {
                $name = -join ($m.UserFriendlyName | Where-Object { $_ -gt 0 } | ForEach-Object { [char]$_ })
                if ($name) { $friendlyName = $name }
            }
        }
    }

    $result += [PSCustomObject]@{
        deviceName = $screen.DeviceName
        friendlyName = $friendlyName
        isPrimary = [bool]$screen.Primary
        current = [PSCustomObject]@{
            width = [int]$current.dmPelsWidth
            height = [int]$current.dmPelsHeight
            frequency = [int]$current.dmDisplayFrequency
        }
        modes = $sortedModes
    }
}

# Always emit JSON array, even for a single item
$json = ConvertTo-Json -InputObject @($result) -Depth 6 -Compress
Write-Output $json
