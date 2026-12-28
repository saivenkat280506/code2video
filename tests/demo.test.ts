import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const web = new URL('../web/', import.meta.url)
const read = (file: string) => readFile(new URL(file, web), 'utf8')

test('the demos page takes only known presenters and keeps the choice in its links', async () => {
  const demo = await read('demo.js')
  assert.match(demo, /url\.searchParams\.set\('presenter', presenter \|\| 'none'\)/)
  assert.match(demo, /&presenter=\$\{presenter \|\| 'none'\}/)
  assert.match(demo, /if \(id && !isPresenter\(id\)\) return/)
  assert.match(demo, /presenter = isPresenter\(asked\) \? asked : asked !== 'none' && .* \? 'gajju' : ''/)
  assert.match(await read('demo/index.html'), /id="player-presenter"[^>]*role="group"/)
})

test('the player takes a presenter only from the page around it, without opening the film again', async () => {
  const app = await read('app.js')
  const heard = app.slice(app.indexOf('function playDemo'), app.indexOf('function status'))
  assert.match(heard, /source !== parent \|\| parent === window \|\| origin !== location\.origin/)
  // It returns before anything that could open another version of the film.
  assert.match(heard, /data\.presenter !== undefined[\s\S]*presenter\?\.choose\(wantedPresenter\)\s+return[\s\S]*watchIn/)
  // A film that was made expressive has no natural voice to switch to.
  assert.match(heard, /exists\(film, code, data\.voice\) \? data\.voice : film\.voice/)
  assert.match(await read('presenter.js'), /choose: \(id\) => \(id === '' \|\| isPresenter\(id\)\)/)
})
