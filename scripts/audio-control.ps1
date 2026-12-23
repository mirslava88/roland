param(
    [ValidateSet('list', 'list-base64', 'set', 'get-default', 'get-default-base64')]
    [string]$Action = 'list',
    [string]$DeviceId = ''
)

# Interop ships prebuilt in lib\Pdm.PsNative.dll (sources: native\powershell\src,
# built by scripts\build-powershell-assembly.mjs) instead of being compiled at
# every start.
if (-not ('AudioControl.AudioManager' -as [type])) {
    $pdmNative = Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'
    if (-not (Test-Path -LiteralPath $pdmNative)) { throw "Missing $pdmNative. Run: npm run build:powershell" }
    [void][System.Reflection.Assembly]::LoadFrom($pdmNative)
}

function ConvertTo-Utf8Base64 {
    param([string]$Text)
    # Base64 contains ASCII only, so redirected Windows PowerShell stdout can
    # no longer corrupt Cyrillic device names through an OEM/ANSI code page.
    return [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($Text))
}

if ($Action -eq 'list') {
    [AudioControl.AudioManager]::ListDevices()
}
elseif ($Action -eq 'list-base64') {
    ConvertTo-Utf8Base64 ([AudioControl.AudioManager]::ListDevices())
}
elseif ($Action -eq 'get-default') {
    [AudioControl.AudioManager]::GetDefault()
}
elseif ($Action -eq 'get-default-base64') {
    ConvertTo-Utf8Base64 ([AudioControl.AudioManager]::GetDefault())
}
elseif ($Action -eq 'set') {
    if ($DeviceId -eq '') {
        Write-Error "DeviceId required"
        exit 1
    }
    [AudioControl.AudioManager]::SetDefaultDevice($DeviceId)
    Write-Output '{"Status":"ok"}'
}
