// Copying or moving into a folder of the library never replaces what is already there without the
// operator's consent. The file operations run for real in a temporary folder, the renderer function
// runs with a fake window.api; no Electron launch and nothing outside the temporary folder is touched.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { copyFilesToFolder, copyItemsToFolder, moveFile, moveItem } from '../src/main/library-files.ts'
import { placeLibraryItems } from '../src/renderer/src/library-place.ts'

// ── The operations themselves ───────────────────────────────────────────────────────────────────
const root = await mkdtemp(join(tmpdir(), 'pdm-place-'))
const put = async (relative, text) => {
  await mkdir(join(root, relative, '..'), { recursive: true })
  await writeFile(join(root, relative), text)
}
const read = (relative) => readFile(join(root, relative), 'utf8')
const names = async (relative) => (await readdir(join(root, relative))).sort()
const item = (relative) => join(root, relative)
try {
  await put('src/a.txt', 'NEW')
  await put('src/b.txt', 'B')
  await put('src/c.txt', 'C')
  await put('src/m.txt', 'M')
  await put('src/n.txt', 'N')
  await put('src/f/x.txt', 'X')
  await put('src/g/x.txt', 'GX')
  await put('dst/a.txt', 'OLD')
  await put('dst/c.txt', 'OLD-C')
  await put('dst/m.txt', 'OLD-M')
  await put('dst/f/y.txt', 'Y')
  await put('dst/g/y.txt', 'GY')
  await put('dst/d/keep.txt', 'KEEP')

  // Files from Explorer: the new one is copied, the one that is already there stays as it is.
  assert.deepEqual(await copyFilesToFolder([item('src/a.txt'), item('src/b.txt')], item('dst')), [
    { success: false, name: 'a.txt', exists: true, isFolder: false },
    { success: true, name: 'b.txt' }
  ])
  assert.equal(await read('dst/a.txt'), 'OLD')
  assert.equal(await read('dst/b.txt'), 'B')
  assert.deepEqual(await copyFilesToFolder([item('src/a.txt')], item('dst'), true), [{ success: true, name: 'a.txt' }])
  assert.equal(await read('dst/a.txt'), 'NEW')

  // The same file is already in the folder: nothing to copy, and it is not offered for replacement.
  const sameFile = await copyFilesToFolder([item('dst/a.txt')], item('dst'))
  assert.equal(sameFile[0].same, true)
  assert.equal(sameFile[0].exists, undefined)
  assert.equal(await read('dst/a.txt'), 'NEW')

  // A copied folder merges into the one that is already there only when told to.
  assert.deepEqual(await copyItemsToFolder([item('src/f')], item('dst')), [
    { success: false, name: 'f', exists: true, isFolder: true }
  ])
  assert.deepEqual(await names('dst/f'), ['y.txt'])
  assert.deepEqual(await copyItemsToFolder([item('src/f')], item('dst'), true), [{ success: true, name: 'f' }])
  assert.deepEqual(await names('dst/f'), ['x.txt', 'y.txt'])
  assert.equal((await copyItemsToFolder([item('dst/f')], item('dst')))[0].same, true)

  // Moving keeps both sides untouched until the operator agrees; a new name needs no consent.
  assert.deepEqual(await moveItem(item('src/c.txt'), item('dst')), { success: false, name: 'c.txt', exists: true, isFolder: false })
  assert.ok(existsSync(item('src/c.txt')))
  assert.equal(await read('dst/c.txt'), 'OLD-C')
  assert.deepEqual(await moveItem(item('src/c.txt'), item('dst'), true), { success: true, name: 'c.txt', newPath: item('dst/c.txt') })
  assert.equal(existsSync(item('src/c.txt')), false)
  assert.equal(await read('dst/c.txt'), 'C')
  assert.equal((await moveItem(item('src/n.txt'), item('dst'))).success, true)
  assert.equal(await read('dst/n.txt'), 'N')

  // A moved folder merges into the existing one, also only when told to.
  assert.deepEqual(await moveItem(item('src/g'), item('dst')), { success: false, name: 'g', exists: true, isFolder: true })
  assert.ok(existsSync(item('src/g/x.txt')))
  assert.deepEqual(await names('dst/g'), ['y.txt'])
  assert.equal((await moveItem(item('src/g'), item('dst'), true)).success, true)
  assert.deepEqual(await names('dst/g'), ['x.txt', 'y.txt'])
  assert.equal(existsSync(item('src/g')), false)

  // Moving an item into the folder it lies in has always changed nothing.
  assert.equal((await moveItem(item('dst/a.txt'), item('dst'))).success, true)
  assert.equal(await read('dst/a.txt'), 'NEW')

  // Drag-and-drop onto a folder: rename inside one drive, same rule.
  assert.deepEqual(await moveFile(item('src/m.txt'), item('dst')), { success: false, name: 'm.txt', exists: true, isFolder: false })
  assert.equal(await read('dst/m.txt'), 'OLD-M')
  assert.equal((await moveFile(item('src/m.txt'), item('dst'), true)).success, true)
  assert.equal(await read('dst/m.txt'), 'M')
  assert.equal(existsSync(item('src/m.txt')), false)
  assert.equal((await moveFile(item('dst/a.txt'), item('dst'))).success, true)

  // A file named like an existing folder is a collision too, and the folder survives even a "yes".
  await put('src/d', 'NOT A FOLDER')
  const overFolder = await copyFilesToFolder([item('src/d')], item('dst'))
  assert.deepEqual(overFolder, [{ success: false, name: 'd', exists: true, isFolder: true }])
  const confirmedOverFolder = await copyFilesToFolder([item('src/d')], item('dst'), true)
  assert.equal(confirmedOverFolder[0].success, false)
  assert.ok(confirmedOverFolder[0].error)
  assert.deepEqual(await names('dst/d'), ['keep.txt'])
} finally {
  await rm(root, { recursive: true, force: true })
}
assert.equal(existsSync(root), false)

// ── The operator's question ─────────────────────────────────────────────────────────────────────
const asked = []
let answer = false
const calls = []
const dest = 'C:\\Мероприятие\\Материалы'
const source = (name) => `C:\\Мероприятие\\Исходники\\${name}`
const collides = new Set()
const broken = new Set()
// Behaves like the real handlers: a collision is reported unless the call brings the flag.
const reply = (paths, overwrite) => paths.map((path) => {
  const name = basename(path)
  if (!overwrite && collides.has(name)) return { success: false, name, exists: true, isFolder: !name.includes('.') }
  if (broken.has(name)) return { success: false, name, error: 'EPERM' }
  return { success: true, name }
})
globalThis.window = {
  confirm: (question) => { asked.push(question); return answer },
  api: {
    moveItem: (path, folder, overwrite) => { calls.push(['move', [path], folder, overwrite]); return Promise.resolve(reply([path], overwrite)[0]) },
    copyItemsToFolder: (paths, folder, overwrite) => { calls.push(['copy', paths, folder, overwrite]); return Promise.resolve(reply(paths, overwrite)) },
    copyFilesToFolder: (paths, folder, overwrite) => { calls.push(['drop', paths, folder, overwrite]); return Promise.resolve(reply(paths, overwrite)) }
  }
}
const fresh = { done: 1, skipped: 0, alreadyThere: 0, failed: 0 }

// New items: one call without the flag, and no question — whichever way they arrive.
for (const mode of ['copy', 'move', 'drop']) {
  calls.length = 0
  assert.deepEqual(await placeLibraryItems([source('01 - Доклад.pptx')], dest, mode), fresh)
  assert.deepEqual(calls, [[mode, [source('01 - Доклад.pptx')], dest, false]])
}
assert.equal(asked.length, 0)

// Declined: the question names the file, nothing is sent again, the count says it was skipped.
collides.add('01 - Доклад.pptx')
answer = false
calls.length = 0
assert.deepEqual(await placeLibraryItems([source('01 - Доклад.pptx')], dest, 'copy'), { done: 0, skipped: 1, alreadyThere: 0, failed: 0 })
assert.equal(asked.pop(), 'В папке уже есть файл «01 - Доклад.pptx». Заменить его?')
assert.deepEqual(calls, [['copy', [source('01 - Доклад.pptx')], dest, false]])

// Confirmed: exactly one more call, for that item, with the flag.
answer = true
calls.length = 0
assert.deepEqual(await placeLibraryItems([source('01 - Доклад.pptx')], dest, 'move'), fresh)
assert.equal(asked.pop(), 'В папке уже есть файл «01 - Доклад.pptx». Заменить его?')
assert.deepEqual(calls, [
  ['move', [source('01 - Доклад.pptx')], dest, false],
  ['move', [source('01 - Доклад.pptx')], dest, true]
])

// A folder says so, and says what "yes" means for it.
collides.clear()
collides.add('Фото')
await placeLibraryItems([source('Фото')], dest, 'move')
assert.equal(asked.pop(), 'В папке уже есть папка «Фото». Объединить папки и заменить в ней совпадающие файлы?')

// Several files from Explorer: one question for all collisions; the new ones are not sent again.
collides.clear()
collides.add('01 - Доклад.pptx')
collides.add('02 - Схема.pdf')
const three = [source('01 - Доклад.pptx'), source('02 - Схема.pdf'), source('03 - Видео.mp4')]
answer = false
calls.length = 0
assert.deepEqual(await placeLibraryItems(three, dest, 'drop'), { done: 1, skipped: 2, alreadyThere: 0, failed: 0 })
assert.equal(asked.pop(), 'В папке уже есть 2 объекта с такими же именами. Заменить их?')
assert.deepEqual(calls, [['drop', three, dest, false]])
answer = true
calls.length = 0
assert.deepEqual(await placeLibraryItems(three, dest, 'drop'), { done: 3, skipped: 0, alreadyThere: 0, failed: 0 })
assert.equal(asked.pop(), 'В папке уже есть 2 объекта с такими же именами. Заменить их?')
assert.deepEqual(calls[1], ['drop', [source('01 - Доклад.pptx'), source('02 - Схема.pdf')], dest, true])

// The count is spelled in Russian.
for (const [count, word] of [[5, 'объектов'], [11, 'объектов'], [14, 'объектов'], [21, 'объект'], [22, 'объекта']]) {
  const many = Array.from({ length: count }, (_, index) => source(`${index + 1}.txt`))
  many.forEach((path) => collides.add(basename(path)))
  await placeLibraryItems(many, dest, 'drop')
  assert.equal(asked.pop(), `В папке уже есть ${count} ${word} с такими же именами. Заменить их?`)
}

// Windows refuses: reported as failed, never offered as a replacement.
collides.clear()
broken.add('03 - Видео.mp4')
assert.deepEqual(await placeLibraryItems([source('03 - Видео.mp4')], dest, 'copy'), { done: 0, skipped: 0, alreadyThere: 0, failed: 1 })
assert.equal(asked.length, 0)

// Already in that folder: nothing to ask, nothing replaced.
window.api.copyItemsToFolder = (paths, folder, overwrite) => { calls.push(['copy', paths, folder, overwrite]); return Promise.resolve(paths.map((path) => ({ success: false, name: basename(path), same: true }))) }
assert.deepEqual(await placeLibraryItems([source('03 - Видео.mp4')], dest, 'copy'), { done: 0, skipped: 0, alreadyThere: 1, failed: 0 })
assert.equal(asked.length, 0)

// A held-down Ctrl+V queues extra presses behind the question: the second request is dropped.
let release
calls.length = 0
window.api.moveItem = (path, folder, overwrite) => { calls.push(['move', path, folder, overwrite]); return new Promise((resolve) => { release = resolve }) }
const first = placeLibraryItems([source('04 - Музыка.mp3')], dest, 'move')
assert.equal(await placeLibraryItems([source('04 - Музыка.mp3')], dest, 'move'), null)
release({ success: true, name: '04 - Музыка.mp3' })
assert.deepEqual(await first, fresh)
assert.equal(calls.length, 1)

// ── Nothing reaches these operations another way ────────────────────────────────────────────────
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
const operations = /api\.(moveItem|copyItemsToFolder|copyFilesToFolder|moveFile)\(/
const callers = (await sources(renderer)).filter(([, text]) => operations.test(text)).map(([file]) => file)
assert.equal(callers.length, 1, `only library-place.ts may copy or move: ${callers.join(', ')}`)
assert.ok(callers[0].endsWith('library-place.ts'), `unexpected caller: ${callers[0]}`)
const library = await readFile(join(renderer, 'components', 'Library', 'FileLibrary.tsx'), 'utf8')
assert.equal((library.match(/placeLibraryItems\(/g) || []).length, 3, 'paste, drop onto a folder and Explorer drop all go through the question')
assert.equal(operations.test(library), false, 'FileLibrary.tsx must not copy or move on its own')
// A message shown after the question must not be wiped by the timer of the message shown before it:
// the page runs no timers while the native question is open. Every message goes through showFeedback.
assert.equal((library.match(/setCopyFeedback\(/g) || []).length, 2, 'only showFeedback may set or clear the library message')

const main = fileURLToPath(new URL('../src/main/', import.meta.url))
const handlers = await readFile(join(main, 'ipc-handlers.ts'), 'utf8')
for (const [channel, operation] of [['move-file', 'moveFile'], ['copy-files-to-folder', 'copyFilesToFolder'], ['copy-items-to-folder', 'copyItemsToFolder'], ['move-item', 'moveItem']]) {
  assert.match(handlers, new RegExp(`handleControl\\('${channel}',[^]*?\\n\\s*${operation}\\([^)]*, overwrite\\)\\)`), `${channel} must go through ${operation} with the flag`)
}
assert.doesNotMatch(handlers, /await (copyFile|cp)\(/, 'ipc-handlers.ts must not copy files itself')
const preload = await readFile(join(main, '..', 'preload', 'index.ts'), 'utf8')
for (const channel of ['copy-files-to-folder', 'copy-items-to-folder', 'move-item']) {
  assert.match(preload, new RegExp(`ipcRenderer.invoke\\('${channel}',[^\\n]*overwrite === true\\)`), `${channel} must forward the flag`)
}
console.log('PASS: copying and moving into a library folder never replace an existing item without a yes')
