import assert from 'node:assert/strict'
import { access, readFile } from 'node:fs/promises'
import test from 'node:test'
import { stageGuide } from '../src/stage-guide.ts'
import { PART, checkCode, drawCast, partsOf, symbolFrom } from '../src/coder.ts'
import { handleApi } from '../src/api.ts'
import { BIO } from '../src/bio.ts'
import { normaliseStoryboard } from '../src/director.ts'
import { LANGUAGES, LANGUAGE_CODES } from '../src/languages.ts'
import { LAYOUTS, PALETTES, layoutsFrom, lookFrom } from '../src/looks.ts'
import { BOXES, kit } from '../web/kit.js'
import { LANGUAGES as PAGE_LANGUAGES } from '../web/languages.js'

const web = new URL('../web/', import.meta.url)
const light = (hex: string) =>
  hex
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

test('the server, the page and its buttons know the same eleven languages', async () => {
  assert.equal(LANGUAGE_CODES.length, 11)
  assert.deepEqual(Object.keys(PAGE_LANGUAGES), LANGUAGE_CODES)
  const html = await readFile(new URL('video.html', web), 'utf8')
  const buttons = [...html.matchAll(/value="([a-z]{2}-IN)"(?: checked)?><span lang="([a-z]{2})">([^<]+)</g)]
  assert.deepEqual(buttons.map((x) => x[1]).sort(), [...LANGUAGE_CODES].sort())
  for (const [, code, lang, name] of buttons) {
    assert.equal(lang, PAGE_LANGUAGES[code as keyof typeof PAGE_LANGUAGES].lang)
    assert.match(name, new RegExp(LANGUAGES[code as keyof typeof LANGUAGES].script.source, 'iu'))
  }
})
test('every language has a speaker of that language and font files that exist', async () => {
  for (const code of LANGUAGE_CODES) {
    const tag = code === 'od-IN' ? 'or' : code.slice(0, 2)
    assert.equal(LANGUAGES[code].speaker.split('_')[1], tag)
    for (const [file] of PAGE_LANGUAGES[code].fonts) await access(new URL(`fonts/${file}.woff2`, web))
  }
})
test('Marathi is not mistaken for Hindi, or the other way round', () => {
  const board = (lines: string[]) => ({
    title: 'T',
    scenes: lines.map((narration) => ({ narration, heading: 'x', items: [], visual: 'v' })),
  })
  const hindi = [
      'यह पैसा बैंक में है और हर साल थोड़ा थोड़ा करके धीरे बढ़ता रहता है।',
      'पहले महीने आपको जो ब्याज मिलता है वह भी अगली बार कमाई करने लगता है।',
      'इसलिए जल्दी शुरू करने वाले लोग देर वालों से काफी आगे निकल जाते हैं।',
      'आज ही छोटी रकम अलग रखिए और उसे बिना छुए कई सालों तक छोड़ दीजिए।',
    ],
    marathi = [
      'हे पैसे बँकेत आहेत आणि ते दर वर्षी थोडे थोडे करून हळूहळू वाढत राहतात.',
      'पहिल्या महिन्यात तुम्हाला जे व्याज मिळते ते सुद्धा पुढच्या वेळी कमाई करू लागते.',
      'म्हणून लवकर सुरुवात करणारे लोक उशिरा येणाऱ्यांच्या खूप पुढे निघून जातात आहेत.',
      'आजच छोटी रक्कम बाजूला ठेवा आणि तिला हात न लावता अनेक वर्षे सोडून द्या.',
    ]
  assert.throws(() => normaliseStoryboard(board(hindi), 'mr-IN'), /Marathi/)
  assert.throws(() => normaliseStoryboard(board(marathi), 'hi-IN'), /Hindi/)
  assert.equal(normaliseStoryboard(board(marathi), 'mr-IN').scenes.length, 4)
  assert.equal(normaliseStoryboard(board(hindi), 'hi-IN').scenes.length, 4)
})
test('every palette is easy to read, and every art direction can be drawn', () => {
  for (const [style, set] of Object.entries(PALETTES))
    for (const [name, look] of Object.entries(set)) {
      assert.ok(contrast(look.bg, look.ink) >= 4.5, `${style}/${name} text`)
      assert.ok(contrast(look.bg, look.accent) >= 2.4, `${style}/${name} accent`)
      assert.deepEqual(lookFrom(`${style}/${name}`, 't'), { style, ...look })
      assert.match(kit({ style }).css, /\.tag\{/)
    }
  assert.deepEqual(lookFrom('nonsense', 'same'), lookFrom(undefined, 'same'))
})
test('layouts never repeat side by side, and the page agrees on where the picture goes', () => {
  for (const wanted of [['left', 'left', 'left', 'left', 'left'], ['x', undefined, 'top', 'top'], ['wide', 'wide', 'low', 'low']]) {
    const got = layoutsFrom(wanted)
    assert.equal(got.length, wanted.length)
    got.forEach((x, i) => assert.notEqual(x, got[i - 1]))
  }
  for (const [name, { art }] of Object.entries(LAYOUTS)) assert.deepEqual(BOXES[name as keyof typeof BOXES].art, art)
})
test('a drawing may hold plain shapes only', () => {
  const shape = '<path d="M20 230H380L330 340Q200 362 70 340Z" fill="var(--accent)"/>'.repeat(3)
  assert.match(symbolFrom('boat', `<svg viewBox="0 0 1 1">${shape}</svg>`)!, /^<symbol id="boat" [^>]+><path/)
  assert.doesNotMatch(symbolFrom('boat', shape.replace('<path', '<path id="x" class="y"'))!, /class=|id="x"/)
  for (const bad of [
    `${shape}<script>1</script>`,
    `${shape}<foreignObject></foreignObject>`,
    shape.replace('fill=', 'onclick="x" fill='),
    shape.replace('var(--accent)', 'url(http://x.test/a)'),
    `${shape}<use href="#other"/>`,
    '<path d="M0 0"/>',
    undefined,
  ])
    assert.equal(symbolFrom('boat', bad), undefined)
})
test('a drawing keeps the names of its parts, so that a label can point at one', () => {
  const shape = '<path d="M20 230H380L330 340Q200 362 70 340Z" fill="var(--accent)"/>'
  const drawing = symbolFrom('boat', `<g data-part="Hull" class="x">${shape}${shape}</g><g data-part='main sail'>${shape}</g><g data-part="a&quot;b">${shape}</g>`)!
  assert.match(drawing, /<g class="boat-hull">/)
  assert.doesNotMatch(drawing, /data-part|class="x"/)
  assert.deepEqual(partsOf('boat', drawing), ['hull', 'main-sail'])
  const guide = stageGuide(lookFrom('paper/mango', 't'), 'left', [{ id: 'boat', draw: 'a boat' }], { boat: ['hull', 'main-sail'] })
  assert.match(guide, /Its parts: \.boat-hull, \.boat-main-sail/)
})

test('every library drawing passes the same checks as a drawn one, under an id that the whole chain accepts', async () => {
  for (const { id, draw, svg } of BIO) {
    const symbol = symbolFrom(id, svg)
    assert.ok(symbol, id)
    assert.ok(draw.length <= 300, id)
    assert.match(id, PART)
    const parts = partsOf(id, symbol)
    assert.ok(parts.length && parts.every((x) => PART.test(x)), id)
  }
  const cast = [{ id: 'red-blood-cell', draw: 'cells' }]
  const reply = await handleApi('/api/scene', { scene: { id: 's1', narration: 'n', heading: 'h', items: [], visual: 'v', layout: 'left' }, look: lookFrom('science/journal', 't'), language: 'en-IN', duration: 6, cast, parts: { 'red-blood-cell': ['cell'] } }, {
    chatJson: async (x: any) => {
      assert.match(x.system, /<use href="#red-blood-cell".*Its parts: \.red-blood-cell-cell/)
      return { css: '', html: '<svg><use href="#red-blood-cell"/></svg>', js: "tl.wipe('svg', {}, 0)" }
    },
  } as any)
  assert.equal(reply.status, 200)
})

test('library drawings are not drawn again, and survive a model that fails', async () => {
  const shape = '<path d="M20 230H380L330 340Q200 362 70 340Z" fill="var(--accent)"/>'
  const library = (id: string) => (id === 'lab-thing' ? { id, group: 'lab' as const, draw: 'd', also: [], svg: `<g data-part="body">${shape.repeat(3)}</g>` } : undefined)
  const look = lookFrom('science/journal', 't')
  const thing = { id: 'lab-thing', draw: 'd' },
    boat = { id: 'boat', draw: 'a boat' }
  let asked: string[] = []
  const model = { chatJson: async (x: any): Promise<any> => (asked.push(x.user), { boat: shape.repeat(3) }) }
  assert.deepEqual((await drawCast({ cast: [thing], look }, model, library)).drawn, ['lab-thing'])
  assert.equal(asked.length, 0)
  const both = await drawCast({ cast: [boat, thing], look }, model, library)
  assert.deepEqual(both.drawn, ['boat', 'lab-thing'])
  assert.deepEqual(both.parts['lab-thing'], ['body'])
  assert.doesNotMatch(asked[0], /lab-thing/)
  const failing = { chatJson: async (): Promise<any> => { throw new Error('busy') } }
  assert.deepEqual((await drawCast({ cast: [boat, thing], look }, failing, library)).drawn, ['lab-thing'])
  await assert.rejects(drawCast({ cast: [boat], look }, failing, library), /busy/)
})

test('the new motion is allowed in scene code and explained to the Scene Coder', () => {
  const guide = stageGuide(lookFrom('science/microscope', 't'), 'top', [])
  for (const name of ['camera', 'stream', 'morph', 'wipe', 'burst']) {
    assert.match(guide, new RegExp(`- tl\\.${name}\\(`))
    assert.deepEqual(checkCode({ style: '.a{top:0}', stage: '<svg></svg>', animation: `tl.${name}('.a', { from: 'top' }, 1)` }), [])
  }
})

test('a graph or a list stays whole, in the script and in every scene', async () => {
  const guide = stageGuide(lookFrom('paper/mango', 't'), 'left', [])
  assert.match(guide, /All of it is there within 0\.6 seconds and stays until the scene ends/)
  assert.match(guide, /short name of each node/)
  const { readFile } = await import('node:fs/promises')
  assert.match(await readFile(new URL('../src/director.ts', import.meta.url), 'utf8'), /The whole structure stays visible from the first second to the last/)
})
