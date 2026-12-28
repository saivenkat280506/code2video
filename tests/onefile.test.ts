import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { FONTS_SLOT, POLICY, STAGE_SLOT, assemble, packFilm } from '../web/onefile.js'

const web = (name: string) => readFile(new URL(`../web/${name}`, import.meta.url), 'utf8')
const helpers = async () => ({ frame: await web('frame.js'), words: await web('words.js'), versions: await web('versions.js') })
const withPresenter = async () => ({ ...(await helpers()), avatar: await web('avatar.js') })

const version = (language: string, title = 'Bees') => ({
  language,
  title,
  style: 'paper',
  audio: 'SUQz',
  docs: [`<style>${FONTS_SLOT}</style><script>${STAGE_SLOT}</script>`],
  scenes: [{ length: 3, pictureLength: 3, narration: '</script><script>alert(1)</script>', lines: [[{ text: '</script>', start: 0 }]] }],
})
const STAGE = 'window.STAGE_MARK = "$& </script>"'
const pack = async (versions = [version('kn-IN'), version('ta-IN')]) =>
  packFilm(versions, {
    stageScript: STAGE,
    fonts: { 'anek-latin': 'LATINFONT', 'anek-kannada': 'KANNADAFONT', 'anek-tamil': 'TAMILFONT' },
    player: assemble(await web('onefile-player.js'), await helpers()),
    css: await web('onefile-player.css'),
  })
const dataOf = (html: string) => JSON.parse(html.match(/<script type="application\/json" id="data">(.*?)<\/script>/s)![1])

test('the stage script and each font are in the file once', async () => {
  const html = await pack()
  for (const once of ['STAGE_MARK', 'LATINFONT', 'KANNADAFONT', 'TAMILFONT']) assert.equal(html.split(once).length, 2, once)
  const data = dataOf(html)
  assert.equal(data.stage, 'window.STAGE_MARK = "$& <\\/script>"')
  assert.deepEqual(data.versions[0].fonts.map(([file]: string[]) => file), ['anek-latin', 'anek-kannada'])
  assert.equal(data.versions[1].own, 'தமிழ்')
})

test('text in a title or a narration cannot end the data early', async () => {
  const title = '</title></script><script>alert(1)</script>'
  const html = await pack([version('en-IN', title)])
  assert.equal(html.match(/<\/script>/g)!.length, 2)
  assert.equal(html.match(/<\/title>/g)!.length, 1)
  assert.equal(dataOf(html).versions[0].title, title)
})

test('the page can ask the network for nothing, and scenes stay in their sandbox', async () => {
  const html = await pack()
  assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${POLICY}">`))
  assert.ok(POLICY.startsWith("default-src 'none'") && !/https?:|'self'|\*/.test(POLICY))
  assert.ok(html.includes("setAttribute('sandbox', 'allow-scripts')"))
  assert.ok(!html.includes('allow-same-origin'))
  // Outside the data, the only address is the link to the site.
  const rest = html.replace(/<script type="application\/json".*?<\/script>/s, '')
  assert.deepEqual(rest.match(/https?:\/\/[^"'\s<)]+/g)?.filter((url) => !url.startsWith('http://www.w3.org/')), ['https://code2video-inky.vercel.app'])
  assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|\bimport[\s(]|<link|\ssrc=/.test(rest))
})

test('the helper modules import nothing, and the player with them is a script that can be read', async () => {
  const sources = await withPresenter()
  for (const [name, source] of Object.entries(sources)) assert.doesNotMatch(source, /^\s*(import\b|export\s*[{*])/m, name)
  const script = assemble(await web('onefile-player.js'), sources)
  assert.doesNotThrow(() => new Function(script))
  assert.doesNotMatch(script, /<!--|<script/)
})

test('a presenter goes into the file only when one is chosen, with a mouth track for each language', async () => {
  const [player, css] = [await web('onefile-player.js'), await web('onefile-player.css')]
  const without = await pack()
  assert.ok(!without.includes('function drawStudio') && !without.includes('function mouthTrack'))
  assert.ok(!('presenter' in dataOf(without)) && !('mouth' in dataOf(without).versions[0]))
  const mouth = { hop: 0.03, open: [0, 0.52], shape: [0, -1] }
  const versions = [version('kn-IN'), version('ta-IN')].map((v) => ({ ...v, mouth }))
  const html = packFilm(versions, { stageScript: STAGE, fonts: {}, player: assemble(player, await withPresenter()), css, presenter: 'mithu' })
  assert.ok(html.includes('function drawStudio'))
  assert.equal(dataOf(html).presenter, 'mithu')
  assert.deepEqual(dataOf(html).versions.map((v: { mouth: unknown }) => v.mouth), [mouth, mouth])
})

test('the assembled script of a film with a presenter can be read', async () => {
  const script = assemble(await web('onefile-player.js'), await withPresenter())
  assert.doesNotThrow(() => new Function(script))
  assert.doesNotMatch(script, /<!--|<script|\bfetch\(/)
})
