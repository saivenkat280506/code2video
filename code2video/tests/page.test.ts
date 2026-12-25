import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import test from 'node:test'

const web = new URL('../web/', import.meta.url)

test('the video page has one stylesheet, in place before anything is drawn', async () => {
  const html = await readFile(new URL('video.html', web), 'utf8')
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((x) => x[1])
  assert.deepEqual(sheets, ['style.css'])
  assert.ok(html.indexOf('style.css') < html.indexOf('<body'))
  await assert.rejects(access(new URL('embedded.css', web)))
  // A class added by app.js would restyle a page the viewer has already seen.
  assert.doesNotMatch(await readFile(new URL('app.js', web), 'utf8'), /document\.body\.classList\.add/)
})
