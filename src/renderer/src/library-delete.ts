/** Deleting from the library always asks the operator first: Del moves to the recycle bin, Shift+Del is permanent. */
export type LibraryDeleteOutcome = 'deleted' | 'cancelled' | 'failed'

let pending = false

/** The only way from the library to `delete-items`: confirmation first, deletion second. */
export async function deleteLibraryItem(
  path: string,
  isFolder: boolean,
  permanent: boolean
): Promise<LibraryDeleteOutcome> {
  // A held-down Delete key queues extra key presses behind the dialog; one request is enough.
  if (pending) return 'cancelled'
  pending = true
  try {
    const name = path.split(/[\\/]/).pop() || path
    const target = isFolder ? `папку «${name}»` : `файл «${name}»`
    const question = permanent
      ? `Удалить безвозвратно ${target}${isFolder ? ' со всем содержимым' : ''}?`
      : `Переместить ${target} в корзину?`
    if (!window.confirm(question)) return 'cancelled'
    const results = await window.api.deleteItems([path], permanent)
    return results[0]?.success ? 'deleted' : 'failed'
  } finally {
    pending = false
  }
}
