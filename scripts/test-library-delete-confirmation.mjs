// Files leave the library only after the operator confirms, and nothing else in the renderer
// reaches delete-items on its own. Runs the real renderer function with a fake window.api;
// no Electron launch and no file on disk is touched.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deleteLibraryItem } from '../src/renderer/src/library-delete.ts'

const asked = []
const deleted = []
let answer = false
let result = { success: true, path: '' }
globalThis.window = {
  confirm: (question) => { asked.push(question); return answer },
  api: {
    deleteItems: (paths, permanent) => {
      deleted.push({ paths, permanent })
      return Promise.resolve([result])
    }
  }
}

// Declined: the question names the file, and nothing reaches the disk.
answer = false
assert.equal(await deleteLibraryItem('C:\\Мероприятие\\01 - Доклад.pptx', false, true), 'cancelled')
assert.deepEqual(deleted, [])
assert.equal(asked.pop(), 'Удалить безвозвратно файл «01 - Доклад.pptx»?')

// Confirmed: exactly one call, with the mode the operator chose.
answer = true
assert.equal(await deleteLibraryItem('C:\\Мероприятие\\01 - Доклад.pptx', false, true), 'deleted')
assert.equal(asked.pop(), 'Удалить безвозвратно файл «01 - Доклад.pptx»?')
assert.deepEqual(deleted.pop(), { paths: ['C:\\Мероприятие\\01 - Доклад.pptx'], permanent: true })
assert.equal(await deleteLibraryItem('C:\\Мероприятие\\02 - Схема.pdf', false, false), 'deleted')
assert.equal(asked.pop(), 'Переместить файл «02 - Схема.pdf» в корзину?')
assert.deepEqual(deleted.pop(), { paths: ['C:\\Мероприятие\\02 - Схема.pdf'], permanent: false })

// A folder says so, and a permanent one warns about its contents.
assert.equal(await deleteLibraryItem('C:\\Мероприятие\\Фото', true, false), 'deleted')
assert.equal(asked.pop(), 'Переместить папку «Фото» в корзину?')
assert.deepEqual(deleted.pop(), { paths: ['C:\\Мероприятие\\Фото'], permanent: false })
assert.equal(await deleteLibraryItem('C:\\Мероприятие\\Фото', true, true), 'deleted')
assert.equal(asked.pop(), 'Удалить безвозвратно папку «Фото» со всем содержимым?')
assert.deepEqual(deleted.pop(), { paths: ['C:\\Мероприятие\\Фото'], permanent: true })
assert.equal(deleted.length, 0)

// Windows refuses (read-only, permissions): reported as failed, not as cancelled.
result = { success: false, path: 'C:\\Мероприятие\\01 - Доклад.pptx', error: 'EPERM' }
assert.equal(await deleteLibraryItem('C:\\Мероприятие\\01 - Доклад.pptx', false, false), 'failed')
assert.equal(asked.pop(), 'Переместить файл «01 - Доклад.pptx» в корзину?')
assert.deepEqual(deleted.pop(), { paths: ['C:\\Мероприятие\\01 - Доклад.pptx'], permanent: false })
assert.equal(asked.length + deleted.length, 0)

// Key auto-repeat queues extra presses behind the dialog: a second request neither asks nor deletes.
let release
window.api.deleteItems = (paths, permanent) => {
  deleted.push({ paths, permanent })
  return new Promise((resolve) => { release = resolve })
}
const first = deleteLibraryItem('C:\\Мероприятие\\03 - Видео.mp4', false, false)
assert.equal(await deleteLibraryItem('C:\\Мероприятие\\03 - Видео.mp4', false, false), 'cancelled')
release([{ success: true, path: 'C:\\Мероприятие\\03 - Видео.mp4' }])
assert.equal(await first, 'deleted')
assert.deepEqual(deleted, [{ paths: ['C:\\Мероприятие\\03 - Видео.mp4'], permanent: false }])

async function sources(directory) {
  const found = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name)
    if (entry.isDirectory()) found.push(...await sources(file))
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) found.push([file, await readFile(file, 'utf8')])
  }
  return found
}
const renderer = fileURLToPath(new URL('../src/renderer/src/', import.meta.url))
const callers = (await sources(renderer)).filter(([, text]) => /api\.deleteItems\(/.test(text)).map(([file]) => file)
assert.equal(callers.length, 1, `only library-delete.ts may call deleteItems: ${callers.join(', ')}`)
assert.ok(callers[0].endsWith('library-delete.ts'), `unexpected caller: ${callers[0]}`)
const library = await readFile(join(renderer, 'components', 'Library', 'FileLibrary.tsx'), 'utf8')
assert.equal((library.match(/deleteLibraryItem\(/g) || []).length, 2, 'the keyboard and the context-menu paths both confirm')
console.log('PASS: library deletion always asks first and is the only path to delete-items')
