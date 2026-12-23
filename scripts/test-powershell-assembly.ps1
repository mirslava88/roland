param([string]$Scripts, [string]$AssemblyPath = (Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'))
$ErrorActionPreference = 'Stop'

# Loads the interop assembly exactly as the shipped scripts do, then checks that
# every type, nested type, static member and constructor they name still exists
# in it.  Read-only: nothing is compiled and no window, device or display is touched.
$assembly = [System.Reflection.Assembly]::LoadFrom($AssemblyPath)
if ($assembly.GetName().Name -ne 'Pdm.PsNative') { throw "Unexpected assembly '$($assembly.GetName().Name)'" }
$memberFlags = [System.Reflection.BindingFlags]'Public, NonPublic, Static, Instance, IgnoreCase'
$typeNames = ($assembly.GetTypes() | Where-Object { $_.IsPublic -and -not $_.IsNested } |
    ForEach-Object { [regex]::Escape($_.FullName) } | Sort-Object Length -Descending) -join '|'
if (-not $typeNames) { throw 'The interop assembly exposes no types' }

function Resolve-InteropType([string]$Name, [string]$Nested) {
    $resolved = $assembly.GetType($Name, $true)
    foreach ($part in @($Nested -split '\+' | Where-Object { $_ })) {
        $resolved = $resolved.GetNestedType($part, [System.Reflection.BindingFlags]'Public, NonPublic')
        if (-not $resolved) { throw "Missing nested type '$Name$Nested'" }
    }
    return $resolved
}

$pattern = '(?:\[(?<type>' + $typeNames + ')(?<nested>(?:\+\w+)*)\]::(?<member>\w+)|New-Object\s+(?<type>' + $typeNames + ')(?<nested>(?:\+\w+)*))'
$references = 0
foreach ($entry in @($Scripts -split ',' | Where-Object { $_ })) {
    $scriptName, $guard = $entry -split '=', 2
    [void]$assembly.GetType($guard, $true)
    $text = Get-Content -LiteralPath (Join-Path $PSScriptRoot $scriptName) -Raw
    $found = 0
    foreach ($match in [regex]::Matches($text, $pattern)) {
        $target = Resolve-InteropType $match.Groups['type'].Value $match.Groups['nested'].Value
        $name = $match.Groups['type'].Value + $match.Groups['nested'].Value
        $member = $match.Groups['member'].Value
        if ($member) {
            if (@($target.GetMember($member, $memberFlags)).Count -eq 0) { throw "$scriptName uses [$name]::$member, which the assembly does not have" }
        } elseif (-not $target.IsValueType -and @($target.GetConstructors([System.Reflection.BindingFlags]'Public, Instance')).Count -eq 0) {
            throw "$scriptName constructs $name, which has no public constructor"
        }
        $found++
    }
    if ($found -eq 0) { throw "No interop reference found in $scriptName" }
    $references += $found
}
Write-Output "PASS: interop assembly loaded; $references script references to its types and members resolve"
