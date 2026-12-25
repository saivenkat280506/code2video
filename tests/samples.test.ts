import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { codeOf } from '../web/languages.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'samples')
const samples = JSON.parse(await readFile(join(root, 'index.json'), 'utf8'))

test('sample index is a non-empty list with unique, safe ids', () => {
  assert.ok(Array.isArray(samples) && samples.length > 0)
  const ids = samples.map(({ id }) => id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.match(id, /^[a-z0-9-]+$/)
})

for (const { id } of samples) {
  test(`sample ${id} has its scene code and voice files`, async () => {
    const [scene, voice] = await Promise.all([
      stat(join(root, `${id}.json`)),
      stat(join(root, `${id}.mp3`)),
    ])
    assert.ok(scene.isFile() && scene.size > 0, `${id}.json must be a non-empty file`)
    assert.ok(voice.isFile() && voice.size > 0, `${id}.mp3 must be a non-empty file`)
  })
}

for (const { id, languages } of samples) {
  test(`sample ${id} has every language it lists, its own first`, async () => {
    const read = async (name: string) => JSON.parse(await readFile(join(root, `${name}.json`), 'utf8'))
    const original = await read(id)
    assert.ok(Array.isArray(languages) && languages.length > 0)
    assert.equal(new Set(languages).size, languages.length)
    assert.equal(codeOf(languages[0]), original.board.language)
    for (const lang of languages.slice(1)) {
      const variant = await read(`${id}.${lang}`)
      assert.equal(variant.board.language, codeOf(lang))
      assert.equal(variant.board.scenes.length, original.board.scenes.length)
      assert.equal(variant.scenes.length, original.scenes.length)
      assert.ok((await stat(join(root, `${id}.${lang}.mp3`))).size > 0)
    }
  })
}
