import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createInterface } from 'node:readline'

const shippedScripts = [
  'audio-control.ps1', 'document-preview.ps1', 'get-display-modes.ps1', 'manage-window.ps1',
  'powerpoint-daemon.ps1', 'powerpoint-linked-pictures.ps1', 'render-pdf-page.ps1',
  'set-resolution.ps1', 'timer-overlay.ps1', 'window-enumerator-daemon.ps1'
]
// Each of these loads the prebuilt interop assembly behind a guard for its own type.
const interopScripts = {
  'audio-control.ps1': 'AudioControl.AudioManager',
  'get-display-modes.ps1': 'DispQuery',
  'manage-window.ps1': 'WinMgr',
  'powerpoint-daemon.ps1': 'PptDaemon.Native',
  'powerpoint-linked-pictures.ps1': 'PdmOffice.LinkedPicturesGuard',
  'set-resolution.ps1': 'DispApply',
  'timer-overlay.ps1': 'TimerOverlay',
  'window-enumerator-daemon.ps1': 'Pdm.NativeWindows.WindowApi'
}
const sources = [
  'AudioControl.cs', 'GetDisplayModes.cs', 'ManageWindow.cs', 'PowerPointDaemon.cs',
  'PowerPointLinkedPictures.cs', 'SetResolution.cs', 'TimerOverlay.cs', 'WindowEnumerator.cs'
]
const assembly = 'scripts/lib/Pdm.PsNative.dll'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const resource = pkg.build.extraResources.find((entry) => entry.to === 'scripts')
assert.deepEqual([...resource.filter].sort(), [...shippedScripts, 'lib/Pdm.PsNative.dll'].sort(), 'the installer must ship exactly the runtime scripts and the interop assembly')
assert.deepEqual(readdirSync('native/powershell/src').filter((name) => name.endsWith('.cs')).sort(), sources)
for (const [script, guard] of Object.entries(interopScripts)) {
  const text = readFileSync(`scripts/${script}`, 'utf8')
  assert.ok(text.includes(`if (-not ('${guard}' -as [type])) {`), `${script} must guard the interop load`)
  assert.ok(text.includes("Join-Path $PSScriptRoot 'lib\\Pdm.PsNative.dll'"), `${script} must load the prebuilt interop next to itself`)
  assert.ok(text.includes('[System.Reflection.Assembly]::LoadFrom($pdmNative)'), `${script} must load the prebuilt interop`)
}
for (const script of shippedScripts) {
  const text = readFileSync(`scripts/${script}`, 'utf8')
  assert.doesNotMatch(text, /\bAdd-Type\b(?![^\r\n]*-AssemblyName)/, `${script} must not compile C# at run time`)
  assert.doesNotMatch(text, /Invoke-Expression|\biex\b/, `${script} must not evaluate strings as code`)
  assert.doesNotMatch(text, /Bypass/, `${script} must not relax the PowerShell execution policy`)
}

if (process.platform !== 'win32') {
  console.log('PASS: PowerShell interop static contracts (runtime checks are Windows only)')
  process.exit(0)
}

const build = spawnSync(process.execPath, ['scripts/build-powershell-assembly.mjs'], { stdio: 'inherit', windowsHide: true })
assert.equal(build.status, 0, 'PowerShell interop assembly build failed')
const builtAt = statSync(assembly).mtimeMs
for (const input of ['scripts/build-powershell-assembly.mjs', ...sources.map((name) => `native/powershell/src/${name}`)]) {
  assert.ok(builtAt >= statSync(input).mtimeMs, `${assembly} is older than ${input}`)
}

function powershell(args) {
  // Same arguments as the main process: RemoteSigned, never Bypass.
  return spawnSync('powershell.exe', ['-ExecutionPolicy', 'RemoteSigned', '-NoProfile', '-File', ...args], { encoding: 'utf8', windowsHide: true, timeout: 60000 })
}

const reflection = powershell([
  'scripts/test-powershell-assembly.ps1',
  '-Scripts', Object.entries(interopScripts).map(([script, guard]) => `${script}=${guard}`).join(',')
])
assert.equal(reflection.status, 0, `Interop reflection check failed:\n${reflection.stdout}${reflection.stderr}`)
process.stdout.write(reflection.stdout)

// Read-only runs of the real helpers; nothing is switched, moved or shown.
const audio = powershell(['scripts/audio-control.ps1', '-Action', 'list-base64'])
assert.equal(audio.status, 0, `audio-control failed:\n${audio.stderr}`)
const encoded = audio.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1)
const devices = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'))
assert.ok(Array.isArray(devices), 'audio devices must be a JSON array')
for (const device of devices) {
  assert.equal(typeof device.id, 'string')
  assert.equal(typeof device.name, 'string')
  assert.equal(typeof device.isDefault, 'boolean')
}

const modes = powershell(['scripts/get-display-modes.ps1'])
assert.equal(modes.status, 0, `get-display-modes failed:\n${modes.stderr}`)
const displays = JSON.parse(modes.stdout.trim())
assert.ok(Array.isArray(displays) && displays.length > 0, 'display modes must list every screen')
for (const display of displays) {
  assert.ok(display.current.width > 0 && display.current.height > 0, 'the current mode must be reported')
  assert.ok(Array.isArray(display.modes), 'the mode list must be reported')
  assert.equal(typeof display.friendlyName, 'string')
  assert.ok(display.friendlyName.length > 0, 'each screen must have a name')
}

// A screen carries the name of the monitor attached to its own device, never a name picked by list position.
const displayModeScript = readFileSync('scripts/get-display-modes.ps1', 'utf8')
assert.ok(displayModeScript.includes('[DispQuery]::MonitorTargets()'), 'get-display-modes must read monitor names from the display configuration')
assert.doesNotMatch(displayModeScript, /\$monitors\[\$num - 1\]/, 'get-display-modes must not pair monitors with screens by list position')
const attachment = powershell(['scripts/test-display-names.ps1'])
assert.equal(attachment.status, 0, `display name lookup failed:\n${attachment.stdout}${attachment.stderr}`)
const screens = JSON.parse(attachment.stdout.trim())
assert.equal(screens.length, displays.length, 'one display configuration entry per screen')
for (const screen of screens) {
  const display = displays.find((entry) => entry.deviceName === screen.deviceName)
  assert.ok(display, `no modes reported for ${screen.deviceName}`)
  assert.equal(display.isPrimary, screen.primary, `${screen.deviceName} primary flag changed`)
  if (screen.monitorName) {
    assert.equal(display.friendlyName, screen.monitorName, `${screen.deviceName} must carry the name of its own monitor`)
  }
}

const enumerator = await new Promise((resolve, reject) => {
  const child = spawn('powershell.exe', [
    '-ExecutionPolicy', 'RemoteSigned', '-NoLogo', '-NoProfile', '-File', 'scripts/window-enumerator-daemon.ps1'
  ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  const replies = []
  let stderr = ''
  const timer = setTimeout(() => {
    child.kill()
    reject(new Error(`window enumerator timed out${stderr}`))
  }, 30000)
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { stderr += chunk })
  child.on('error', (error) => { clearTimeout(timer); reject(error) })
  child.on('exit', (code) => { clearTimeout(timer); resolve({ code, replies, stderr }) })
  // Windows PowerShell 5 swallows the first redirected stdin record in -File mode.
  child.stdin.write(`${JSON.stringify({ id: -1, cmd: 'ping' })}\n`)
  createInterface({ input: child.stdout }).on('line', (line) => {
    let message
    try { message = JSON.parse(line) } catch { return }
    if (message.event === 'ready') {
      for (const [id, cmd] of [[1, 'ping'], [2, 'list'], [3, 'exit']]) child.stdin.write(`${JSON.stringify({ id, cmd })}\n`)
    } else if (Number.isInteger(message.id) && message.id > 0) {
      replies.push(message)
      if (message.id === 3) child.stdin.end()
    }
  })
})
const reply = (id) => enumerator.replies.find((message) => message.id === id)
assert.equal(enumerator.code, 0, `window enumerator exited with ${enumerator.code}: ${enumerator.stderr}`)
assert.equal(reply(1)?.ok, true, 'window enumerator ping failed')
const listed = reply(2)
assert.equal(listed?.ok, true, `window enumeration failed: ${listed?.error}`)
assert.ok(Array.isArray(listed.windows), 'window enumeration must return an array')
for (const window of listed.windows) {
  for (const key of ['hwnd', 'pid', 'threadId', 'title', 'className', 'processName', 'visible', 'minimized', 'bounds', 'normalBounds']) {
    assert.ok(key in window, `enumerated window lacks ${key}`)
  }
  assert.equal(typeof window.bounds.width, 'number')
}
assert.equal(reply(3)?.ok, true, 'window enumerator exit failed')

// Windows replaces the first ShowWindow of a process started with a hidden window with SW_HIDE.
// The daemon spends that call at start; otherwise the first placement it puts back would hide a browser.
const daemonScript = readFileSync('scripts/window-enumerator-daemon.ps1', 'utf8')
assert.ok(daemonScript.includes('[Pdm.NativeWindows.WindowApi]::PrimeShowWindow()'), 'the window daemon must spend its replaced first ShowWindow at start')
const firstShow = powershell(['scripts/test-first-show-window.ps1'])
assert.equal(firstShow.status, 0, `a placement put back hid the window:\n${firstShow.stdout}${firstShow.stderr}`)
process.stdout.write(firstShow.stdout)

console.log(`PASS: prebuilt PowerShell interop: shipped script set, guarded loads, fresh assembly, ${devices.length} audio devices, ${displays.length} displays with monitor names, ${listed.windows.length} windows enumerated`)
