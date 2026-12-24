/** Copying or moving into a folder never replaces what is already there without the operator's
 * consent: the first call writes only the new items, a question names the rest, a second call
 * replaces them. Declining leaves them as they are. */
import type { PlacementResult } from '../../shared/library-files'

export type LibraryPlacement = {
  /** Written to the folder. */
  done: number
  /** The folder already had this item and the operator declined to replace it. */
  skipped: number
  /** Source and destination are the same item, so there was nothing to do. */
  alreadyThere: number
  failed: number
}

type Mode = 'copy' | 'move' | 'drop'

let pending = false

/** The only way from the library to copy or move files: new items first, then the operator's word. */
export async function placeLibraryItems(paths: string[], destFolder: string, mode: Mode): Promise<LibraryPlacement | null> {
  // A held-down Ctrl+V queues extra presses behind the question; one request is enough.
  if (pending) return null
  pending = true
  try {
    const results = await place(paths, destFolder, mode, false)
    const collisions = results.map((result, index) => (result.exists ? index : -1)).filter((index) => index >= 0)
    if (collisions.length > 0 && window.confirm(questionFor(results, collisions))) {
      const replaced = await place(collisions.map((index) => paths[index]), destFolder, mode, true)
      collisions.forEach((index, order) => { if (replaced[order]) results[index] = replaced[order] })
    }
    const count = (matches: (result: PlacementResult) => boolean): number => results.filter(matches).length
    return {
      done: count((result) => result.success),
      skipped: count((result) => result.exists === true),
      alreadyThere: count((result) => result.same === true),
      failed: count((result) => !result.success && !result.exists && !result.same)
    }
  } finally {
    pending = false
  }
}

function place(paths: string[], destFolder: string, mode: Mode, overwrite: boolean): Promise<PlacementResult[]> {
  if (mode === 'move') return window.api.moveItem(paths[0], destFolder, overwrite).then((result) => [result])
  if (mode === 'drop') return window.api.copyFilesToFolder(paths, destFolder, overwrite)
  return window.api.copyItemsToFolder(paths, destFolder, overwrite)
}

function questionFor(results: PlacementResult[], collisions: number[]): string {
  if (collisions.length === 1) {
    const { name, isFolder } = results[collisions[0]]
    return isFolder
      ? `В папке уже есть папка «${name}». Объединить папки и заменить в ней совпадающие файлы?`
      : `В папке уже есть файл «${name}». Заменить его?`
  }
  return `В папке уже есть ${collisions.length} ${objects(collisions.length)} с такими же именами. Заменить их?`
}

function objects(count: number): string {
  const ten = count % 10
  const hundred = count % 100
  if (ten === 1 && hundred !== 11) return 'объект'
  return ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14) ? 'объекта' : 'объектов'
}
