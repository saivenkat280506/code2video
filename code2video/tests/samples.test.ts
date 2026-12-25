import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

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
