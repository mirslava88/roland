# Only the external-picture warning is auto-approved, at the user's request.
# Never change Trust Center/registry settings or accept macro/ActiveX prompts.
if (-not ('PdmOffice.LinkedPicturesGuard' -as [type])) {
    try {
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase -ErrorAction Stop
    # Interop ships prebuilt in lib\Pdm.PsNative.dll (sources: native\powershell\src,
    # built by scripts\build-powershell-assembly.mjs) instead of being compiled at
    # every start.
    $pdmNative = Join-Path $PSScriptRoot 'lib\Pdm.PsNative.dll'
    if (-not (Test-Path -LiteralPath $pdmNative)) { throw "Missing $pdmNative. Run: npm run build:powershell" }
    [void][System.Reflection.Assembly]::LoadFrom($pdmNative)
    } catch { [Console]::Error.WriteLine("PowerPoint linked-picture automation unavailable: $($_.Exception.GetType().Name)") }
}

function Start-PdmLinkedPicturesGuard([long]$ProcessId, [string]$Path, [long]$ExpectedStartTicks = 0) {
    if ($ProcessId -le 0 -or [string]::IsNullOrWhiteSpace($Path)) { return $null }
    try {
        $process = Get-Process -Id $ProcessId -ErrorAction Stop
        if ($process.ProcessName -ine 'POWERPNT') { return $null }
        if ($ExpectedStartTicks -ne 0 -and $process.StartTime.ToUniversalTime().Ticks -ne $ExpectedStartTicks) { return $null }
        if (-not (Test-PdmLinkedPictures $Path)) { return $null }
        $transparentEditor = $ExpectedStartTicks -gt 0
        $scope = 0L
        if ($transparentEditor) { $scope = [PptDaemon.Native]::BeginLinkedPicturesEditorScope($ProcessId) }
        return New-Object PdmOffice.LinkedPicturesGuard([int]$ProcessId, $process.StartTime.ToUniversalTime().Ticks, [IO.Path]::GetFileName($Path), $transparentEditor, $scope)
    } catch { return $null }
}

function Test-PdmLinkedPictures([string]$Path) {
    # Inspect relationships only. Do not fetch targets or modify the PPTX.
    # Enable Content can approve multiple content types. Never auto-click it in
    # macro-capable/legacy files, even when their visible bar mentions pictures.
    if ([IO.Path]::GetExtension($Path) -notin @('.pptx','.ppsx','.potx')) { return $false }
    $archive = $null
    try {
        Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
        $archive = [IO.Compression.ZipFile]::OpenRead($Path)
        foreach ($entry in $archive.Entries) {
            if ($entry.FullName -match '(?i)(^|/)vbaProject\.bin$') { return $false }
        }
        $total = 0L
        foreach ($entry in $archive.Entries) {
            if (-not $entry.FullName.StartsWith('ppt/') -or -not $entry.FullName.EndsWith('.rels')) { continue }
            $total += $entry.Length
            if ($entry.Length -gt 2MB -or $total -gt 16MB) { return $false }
            $reader = New-Object IO.StreamReader($entry.Open())
            try {
                $settings = New-Object Xml.XmlReaderSettings
                $settings.DtdProcessing = [Xml.DtdProcessing]::Prohibit
                $settings.XmlResolver = $null
                $xmlReader = [Xml.XmlReader]::Create($reader, $settings)
                try {
                    while ($xmlReader.Read()) {
                        if ($xmlReader.NodeType -eq [Xml.XmlNodeType]::Element -and $xmlReader.LocalName -eq 'Relationship' -and
                            $xmlReader.GetAttribute('TargetMode') -eq 'External' -and $xmlReader.GetAttribute('Type').EndsWith('/image')) { return $true }
                    }
                } finally { $xmlReader.Dispose() }
            } finally { $reader.Dispose() }
        }
    } catch { return $false } finally { if ($archive) { $archive.Dispose() } }
    return $false
}

function Open-PdmPowerPointPresentation($Ppt, [string]$Path, [int]$ReadOnly = 0, [int]$WithWindow = 0) {
    $guard = $null
    try {
        $processId = 0L
        if ($script:pptOwnedByRoland) { $processId = [long]$script:pptOwnedProcessId }
        else { try { $processId = [long][PptDaemon.Native]::GetWindowProcessId((Get-PPEditorHwnd $Ppt)) } catch {} }
        $guard = $script:commandLinkedPicturesGuard
        if (-not $guard) {
            $guard = Start-PdmLinkedPicturesGuard $processId $Path ([long]$script:pptOwnedProcessStartTimeUtcTicks)
            $script:commandLinkedPicturesGuard = $guard
        }
        $linked = Test-PdmLinkedPictures $Path
        # Linked pictures need a document message bar to expose Enable Content.
        # The PDM editor guard already hides frames synchronously. Never create
        # an extra visible document window in a borrowed user's PowerPoint.
        if ($linked -and $guard -and $script:pptOwnedByRoland) { $WithWindow = -1 }
        $presentation = $Ppt.Presentations.Open($Path, $ReadOnly, 0, $WithWindow)
        if ($linked -and $guard) {
            $deadline = [DateTime]::UtcNow.AddMilliseconds(1500)
            while ($guard.Clicks -eq 0 -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 50 }
        }
        return $presentation
    } finally {
        if ($script:pptOwnedByRoland) { Hide-PPEditor $Ppt }
    }
}
