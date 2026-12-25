$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Keep stdout machine-readable.  The Electron parent speaks one JSON object per
# line and must never have to guess whether a line came from PowerShell itself.
$utf8 = [System.Text.UTF8Encoding]::new($false)
[Console]::InputEncoding = $utf8
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8

# Interop ships prebuilt in lib\Pdm.PsNative.dll (sources: native\powershell\src,
# built by scripts\build-powershell-assembly.mjs) instead of being compiled at
# every start.
if (-not ('Pdm.NativeWindows.WindowApi' -as [type])) {
    $pdmNative = Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'
    if (-not (Test-Path -LiteralPath $pdmNative)) { throw "Missing $pdmNative. Run: npm run build:powershell" }
    [void][System.Reflection.Assembly]::LoadFrom($pdmNative)
}

# This process starts with a hidden window, so Windows replaces its first ShowWindow with SW_HIDE.
# Spend that call here, before it can hit a window PDM puts back after a full-screen TAKE.
[void][Pdm.NativeWindows.WindowApi]::PrimeShowWindow()

function Write-JsonLine {
    param([Parameter(Mandatory = $true)][object]$Value)
    $json = $Value | ConvertTo-Json -Compress -Depth 8
    [Console]::Out.WriteLine($json)
    [Console]::Out.Flush()
}

function ConvertTo-WindowHandle {
    param([Parameter(Mandatory = $true)][object]$Value)
    $text = ([string]$Value).Trim()
    if ($text.StartsWith('0x', [StringComparison]::OrdinalIgnoreCase)) {
        return [Convert]::ToUInt64($text.Substring(2), 16)
    }
    return [UInt64]::Parse($text, [Globalization.CultureInfo]::InvariantCulture)
}

Write-JsonLine ([ordered]@{
    event = 'ready'
    ok = $true
    protocol = 1
    pid = $PID
})

while ($null -ne ($line = [Console]::In.ReadLine())) {
    if ([String]::IsNullOrWhiteSpace($line)) { continue }

    $requestId = $null
    try {
        $request = $line | ConvertFrom-Json
        $requestId = $request.id
        switch ([string]$request.cmd) {
            'list' {
                $windows = @([Pdm.NativeWindows.WindowApi]::Enumerate())
                Write-JsonLine ([ordered]@{
                    id = $requestId
                    ok = $true
                    windows = $windows
                })
            }
            'restore' {
                $handle = ConvertTo-WindowHandle $request.hwnd
                $activate = $false
                if ($null -ne $request.activate) { $activate = [bool]$request.activate }
                $result = [Pdm.NativeWindows.WindowApi]::Restore($handle, $activate)
                Write-JsonLine ([ordered]@{
                    id = $requestId
                    ok = $true
                    result = $result
                })
            }
            'ensure-fullscreen' {
                $handle = ConvertTo-WindowHandle $request.hwnd
                [UInt32]$expectedProcessId = [Convert]::ToUInt32(
                    $request.pid,
                    [Globalization.CultureInfo]::InvariantCulture)
                [UInt32]$expectedThreadId = [Convert]::ToUInt32(
                    $request.threadId,
                    [Globalization.CultureInfo]::InvariantCulture)
                $fullscreenResult = [Pdm.NativeWindows.WindowApi]::EnsureFullscreen(
                    $handle,
                    $expectedProcessId,
                    $expectedThreadId)
                Write-JsonLine ([ordered]@{
                    id = $requestId
                    ok = $true
                    fullscreenResult = $fullscreenResult
                })
            }
            'exit-fullscreen' {
                $handle = ConvertTo-WindowHandle $request.hwnd
                [UInt32]$expectedProcessId = [Convert]::ToUInt32(
                    $request.pid,
                    [Globalization.CultureInfo]::InvariantCulture)
                [UInt32]$expectedThreadId = [Convert]::ToUInt32(
                    $request.threadId,
                    [Globalization.CultureInfo]::InvariantCulture)
                [UInt64]$returnFocusHandle = 0
                if ($null -ne $request.returnFocusHwnd) {
                    $returnFocusHandle = ConvertTo-WindowHandle $request.returnFocusHwnd
                }
                $fullscreenResult = [Pdm.NativeWindows.WindowApi]::ExitFullscreen(
                    $handle,
                    $expectedProcessId,
                    $expectedThreadId,
                    $returnFocusHandle)
                Write-JsonLine ([ordered]@{
                    id = $requestId
                    ok = $true
                    fullscreenResult = $fullscreenResult
                })
            }
            'ping' {
                Write-JsonLine ([ordered]@{ id = $requestId; ok = $true })
            }
            'exit' {
                $cleanupResults = [Pdm.NativeWindows.WindowApi]::RestoreAllOwnedFullscreenWindows()
                Write-JsonLine ([ordered]@{
                    id = $requestId
                    ok = $true
                    fullscreenCleanup = $cleanupResults
                })
                exit 0
            }
            default {
                throw "Unknown command '$($request.cmd)'"
            }
        }
    }
    catch {
        Write-JsonLine ([ordered]@{
            id = $requestId
            ok = $false
            error = $_.Exception.Message
        })
    }
}
