// Copy and move operations of the material library. Nothing in the destination folder is replaced
// without `overwrite`: the operation answers `exists`, writes nothing, and the renderer asks the
// operator before it calls again (renderer: library-place.ts).
import { existsSync } from 'fs'
import { copyFile, cp, rename, rm, stat } from 'fs/promises'
import { basename, join, resolve } from 'path'
import type { PlacementResult } from '../shared/library-files'

type Target = { name: string; destPath: string; blocked?: 'exists' | 'same'; isFolder?: boolean }

async function targetFor(srcPath: string, destFolder: string): Promise<Target | undefined> {
  const name = basename(srcPath)
  const destPath = join(destFolder, name)
  if (!existsSync(destPath)) return { name, destPath }
  const key = (path: string): string => {
    const full = resolve(path)
    return process.platform === 'linux' ? full : full.toLowerCase()
  }
  if (key(srcPath) === key(destPath)) return { name, destPath, blocked: 'same' }
  try {
    return { name, destPath, blocked: 'exists', isFolder: (await stat(destPath)).isDirectory() }
  } catch {
    return undefined
  }
}

/** Null when the item may be written; otherwise the result to report instead of writing. */
async function checkPlacement(srcPath: string, destFolder: string, overwrite: boolean, moving: boolean): Promise<PlacementResult | null> {
  const name = basename(srcPath)
  const target = await targetFor(srcPath, destFolder)
  // Unable to look at the destination: do not write blind.
  if (!target) return { success: false, name, error: 'Не удалось проверить папку назначения' }
  if (target.blocked === 'same') {
    // Moving an item into the folder it lies in changes nothing and has always been a no-op.
    return moving ? { success: true, name, newPath: target.destPath } : { success: false, name, same: true }
  }
  if (target.blocked === 'exists' && !overwrite) return { success: false, name, exists: true, isFolder: target.isFolder }
  return null
}

/** Files dropped from Windows Explorer. */
export async function copyFilesToFolder(filePaths: string[], destFolder: string, overwrite = false): Promise<PlacementResult[]> {
  const results: PlacementResult[] = []
  for (const srcPath of filePaths) {
    const name = basename(srcPath)
    try {
      const refusal = await checkPlacement(srcPath, destFolder, overwrite, false)
      if (refusal) { results.push(refusal); continue }
      await copyFile(srcPath, join(destFolder, name))
      results.push({ success: true, name })
    } catch (error: unknown) {
      results.push({ success: false, name, error: String(error) })
    }
  }
  return results
}

/** Files and folders copied inside the library, recursively. */
export async function copyItemsToFolder(srcPaths: string[], destFolder: string, overwrite = false): Promise<PlacementResult[]> {
  const results: PlacementResult[] = []
  for (const srcPath of srcPaths) {
    const name = basename(srcPath)
    try {
      const refusal = await checkPlacement(srcPath, destFolder, overwrite, false)
      if (refusal) { results.push(refusal); continue }
      const destPath = join(destFolder, name)
      const s = await stat(srcPath)
      if (s.isDirectory()) {
        await cp(srcPath, destPath, { recursive: true })
      } else {
        await copyFile(srcPath, destPath)
      }
      results.push({ success: true, name })
    } catch (error: unknown) {
      results.push({ success: false, name, error: String(error) })
    }
  }
  return results
}

/** Rename inside one drive. */
export async function moveFile(srcPath: string, destFolder: string, overwrite = false): Promise<PlacementResult> {
  const name = basename(srcPath)
  const destPath = join(destFolder, name)
  try {
    const refusal = await checkPlacement(srcPath, destFolder, overwrite, true)
    if (refusal) return refusal
    await rename(srcPath, destPath)
    return { success: true, name, newPath: destPath }
  } catch (error: unknown) {
    return { success: false, name, error: String(error) }
  }
}

/** Move; a rename that fails (another drive) falls back to copy+delete. */
export async function moveItem(srcPath: string, destFolder: string, overwrite = false): Promise<PlacementResult> {
  const name = basename(srcPath)
  const destPath = join(destFolder, name)
  // Outside the try below: its fallback must never run for an unchecked destination.
  const refusal = await checkPlacement(srcPath, destFolder, overwrite, true)
  if (refusal) return refusal
  try {
    await rename(srcPath, destPath)
    return { success: true, name, newPath: destPath }
  } catch (error: unknown) {
    // rename fails across drives — fall back to copy+delete
    try {
      const s = await stat(srcPath)
      if (s.isDirectory()) {
        await cp(srcPath, destPath, { recursive: true })
        // NO force — respect read-only / NTFS permissions (see delete-items).
        await rm(srcPath, { recursive: true })
      } else {
        await copyFile(srcPath, destPath)
        await rm(srcPath)
      }
      return { success: true, name, newPath: destPath }
    } catch (err: unknown) {
      return { success: false, name, error: String(err) }
    }
  }
}
