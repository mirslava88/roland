import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// Windows PowerShell 5.1 runs the .ps1 helpers on .NET Framework, so the interop
// assembly they load instead of compiling Add-Type at every start must target it.
if (process.platform !== 'win32') {
  console.log('PowerShell assembly build skipped: Windows only.')
  process.exit(0)
}

const root = resolve(import.meta.dirname, '..')
const sourceDir = resolve(root, 'native', 'powershell', 'src')
const outFile = resolve(root, 'scripts', 'lib', 'Pdm.PsNative.dll')
const framework = join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319')

// Add-Type in Windows PowerShell 5.1 compiles with the in-box C# 5 compiler, so
// building with it keeps the emitted code identical to what the scripts produced.
let csc = process.env.PDM_CSC_PATH
if (!csc) {
  const inBox = join(framework, 'csc.exe')
  csc = existsSync(inBox) ? inBox : undefined
}
if (!csc) {
  const vswhereCandidates = [
    'C:\\Program Files (x86)\\Microsoft Visual Studio\\Installer\\vswhere.exe',
    'C:\\Program Files\\Microsoft Visual Studio\\Installer\\vswhere.exe'
  ]
  const vswhere = vswhereCandidates.find((candidate) => existsSync(candidate))
  if (vswhere) {
    const located = spawnSync(vswhere, [
      '-latest',
      '-products', '*',
      '-find', 'MSBuild\\**\\Bin\\Roslyn\\csc.exe'
    ], { encoding: 'utf8', windowsHide: true })
    csc = located.status === 0
      ? located.stdout.split(/\r?\n/).map((value) => value.trim()).find((value) => value && existsSync(value))
      : undefined
  }
}
if (!csc) throw new Error('The .NET Framework C# compiler (csc.exe) is required to build the PowerShell interop assembly.')

const sources = readdirSync(sourceDir).filter((name) => name.endsWith('.cs')).sort()
if (sources.length === 0) throw new Error(`No C# sources found in ${sourceDir}`)

// A running PDM keeps this assembly loaded, so never rewrite a current one.
if (existsSync(outFile)) {
  const builtAt = statSync(outFile).mtimeMs
  const inputs = [fileURLToPath(import.meta.url), ...sources.map((name) => join(sourceDir, name))]
  if (inputs.every((path) => builtAt >= statSync(path).mtimeMs)) {
    console.log(`PowerShell assembly up to date: ${relative(root, outFile)}`)
    process.exit(0)
  }
}

const references = [
  'System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Xaml.dll',
  join('WPF', 'PresentationFramework.dll'), join('WPF', 'PresentationCore.dll'), join('WPF', 'WindowsBase.dll'),
  join('WPF', 'UIAutomationClient.dll'), join('WPF', 'UIAutomationTypes.dll')
].map((name) => {
  const path = join(framework, name)
  if (!existsSync(path)) throw new Error(`Missing .NET Framework assembly: ${path}`)
  return path
})

mkdirSync(dirname(outFile), { recursive: true })
const result = spawnSync(csc, [
  '/nologo', '/target:library', '/platform:anycpu', '/optimize+', '/debug-', '/warn:4', '/codepage:65001',
  `/out:${outFile}`,
  ...references.map((path) => `/reference:${path}`),
  ...sources.map((name) => join(sourceDir, name))
], { cwd: root, stdio: 'inherit', windowsHide: true })
if (result.error) throw result.error
if (result.status !== 0) process.exit(result.status || 1)
console.log(`PowerShell assembly built: ${relative(root, outFile)} from ${sources.length} sources (${statSync(outFile).size} bytes)`)
