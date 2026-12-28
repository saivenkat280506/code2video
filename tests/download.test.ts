import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PHONE, PHONE_PRESENTER, studioLook, TURNS as turns, captionAt, cut, fileName, fit, momentAt, phoneCaptions, phoneTitle, pictures, wrap } from '../web/frame.js'
import { mp4, webm } from '../web/mux.js'

const FPS = 30
/** A made-up film: every chunk is filled with its own number, so a wrong offset is noticed. */
const film = (frames = 65) => {
  const chunk = (n: number, size: number, time: number, key = true) => ({ data: new Uint8Array(size).fill(n % 251), key, time })
  return {
    fps: FPS,
    video: {
      width: 1280,
      height: 720,
      description: Uint8Array.of(1, 100, 0, 31, 255),
      colour: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
      chunks: Array.from({ length: frames }, (_, i) => chunk(i, 40 + (i % 7), i / FPS, i % 60 === 0)),
    },
    audio: {
      rate: 48000,
      channels: 1,
      description: Uint8Array.of(17, 136),
      delay: 2112,
      seconds: frames / FPS,
      chunks: Array.from({ length: Math.ceil((frames / FPS) * 48000 / 1024) + 3 }, (_, i) => chunk(100 + i, 20 + (i % 5), (i * 1024) / 48000)),
    },
  }
}

const u32 = (bytes: Uint8Array, at: number) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at)
type Box = { type: string; at: number; body: Uint8Array }
function boxes(bytes: Uint8Array, base = 0): Box[] {
  const out: Box[] = []
  for (let at = 0; at < bytes.length; ) {
    const size = u32(bytes, at)
    assert.ok(size >= 8 && at + size <= bytes.length, 'a box must fit in the one around it')
    out.push({ type: String.fromCharCode(...bytes.subarray(at + 4, at + 8)), at: base + at, body: bytes.subarray(at + 8, at + size) })
    at += size
  }
  return out
}
const find = (bytes: Uint8Array, ...path: string[]): Uint8Array =>
  path.reduce((body, type) => boxes(body).find((box) => box.type === type)!.body, bytes)
const table = (body: Uint8Array, from: number, n: number) => Array.from({ length: n }, (_, i) => u32(body, from + i * 4))

test('an MP4 has its index first, and every sample is where the index says', () => {
  const source = film(),
    file = mp4(source)
  assert.deepEqual(boxes(file).map(({ type }) => type), ['ftyp', 'moov', 'mdat'])
  const tracks = boxes(find(file, 'moov')).filter(({ type }) => type === 'trak')
  assert.equal(tracks.length, 2)
  for (const [i, chunks] of [source.video.chunks, source.audio.chunks].entries()) {
    const stbl = find(tracks[i].body, 'mdia', 'minf', 'stbl')
    const sizes = find(stbl, 'stsz'),
      runs = find(stbl, 'stsc'),
      places = find(stbl, 'stco')
    assert.equal(u32(sizes, 8), chunks.length)
    assert.deepEqual(table(find(stbl, 'stts'), 4, 2), [1, chunks.length])
    let n = 0
    for (let run = 0; run < u32(places, 4); run++) {
      let at = u32(places, 8 + run * 4)
      for (let k = 0; k < u32(runs, 8 + run * 12 + 4); k++, n++) {
        const size = u32(sizes, 12 + n * 4)
        assert.deepEqual(file.slice(at, at + size), chunks[n].data)
        at += size
      }
    }
    assert.equal(n, chunks.length)
  }
})
test('an MP4 skips what the sound encoder put before the voice, and marks its key pictures', () => {
  const [picture, sound] = boxes(find(mp4(film()), 'moov')).filter(({ type }) => type === 'trak')
  assert.deepEqual(table(find(picture.body, 'edts', 'elst'), 4, 3), [1, 2167, 0])
  assert.deepEqual(table(find(sound.body, 'edts', 'elst'), 4, 3), [1, 2167, 2112])
  assert.deepEqual(table(find(picture.body, 'mdia', 'minf', 'stbl', 'stss'), 4, 3), [2, 1, 61])
})
test('pictures out of order are refused instead of making a broken file', () => {
  const wrong = film()
  ;[wrong.video.chunks[1], wrong.video.chunks[2]] = [wrong.video.chunks[2], wrong.video.chunks[1]]
  assert.throws(() => mp4(wrong), /out of order/)
  assert.throws(() => webm(wrong), /out of order/)
})

function elements(bytes: Uint8Array) {
  const out: { id: number; at: number; body: Uint8Array }[] = []
  for (let at = 0; at < bytes.length; ) {
    const start = at,
      length = Math.clz32(bytes[at]) - 23
    let id = 0
    for (let i = 0; i < length; i++) id = id * 256 + bytes[at++]
    assert.equal(bytes[at], 1)
    const size = u32(bytes, at + 4)
    at += 8
    assert.ok(at + size <= bytes.length)
    out.push({ id, at: start, body: bytes.subarray(at, at + size) })
    at += size
  }
  return out
}
test('a WebM holds every chunk, and its index points at the clusters', () => {
  const source = film(),
    file = elements(webm(source))
  assert.deepEqual(file.map(({ id }) => id), [0x1a45dfa3, 0x18538067])
  const inside = elements(file[1].body)
  const clusters = inside.filter(({ id }) => id === 0x1f43b675)
  assert.equal(clusters.length, 2)
  const cues = elements(inside.find(({ id }) => id === 0x1c53bb6b)!.body)
  assert.deepEqual(cues.map(({ body }) => u32(elements(elements(body)[1].body)[1].body, 0)), clusters.map(({ at }) => at))
  const blocks = clusters.flatMap(({ body }) => elements(body).filter(({ id }) => id === 0xa3))
  assert.equal(blocks.length, source.video.chunks.length + source.audio.chunks.length)
  const seen = blocks.filter(({ body }) => body[0] === 0x81).map(({ body }) => body.slice(4))
  assert.deepEqual(seen, source.video.chunks.map(({ data }) => data))
})

test('a moment knows its scene, and what it comes in over', () => {
  const scenes = [{ start: 0 }, { start: 5 }]
  assert.deepEqual(momentAt(scenes, 0.1, 0.5), { index: 0, local: 0.1, before: undefined, part: momentAt(scenes, 0.1, 0.5).part })
  assert.equal(momentAt(scenes, 5.25, 0.5).before, 0)
  assert.equal(momentAt(scenes, 5.25, 0.5).part, 0.875)
  assert.equal(momentAt(scenes, 5.5, 0.5).before, undefined)
})
test('captions follow the words', () => {
  const lines = [[{ text: 'one', start: 0.2 }, { text: 'two', start: 0.6 }], [{ text: 'three', start: 1 }]]
  assert.deepEqual(captionAt(lines, 0), { words: ['one', 'two'], said: -1 })
  assert.deepEqual(captionAt(lines, 0.7), { words: ['one', 'two'], said: 1 })
  assert.deepEqual(captionAt(lines, 0.96), { words: ['three'], said: -1 })
  assert.equal(captionAt([], 1), undefined)
})
test('a caption too wide for the picture takes another line', () => {
  const rows = wrap(['aaaa', 'bbb', 'cc'], 8, (text: string) => text.length)
  assert.deepEqual(rows.map(({ width, words }: any) => [width, words.map(({ text, x, index }: any) => [text, x, index])]), [
    [8, [['aaaa', 0, 0], ['bbb', 5, 1]]],
    [2, [['cc', 0, 2]]],
  ])
})
/** Every letter half as wide as it is high. */
const measure = (text: string, size: number) => (text.length * size) / 2

test('a text shrinks until its rows, its height and its longest word all fit', () => {
  const rules = { room: 100, from: 20, least: 10, leading: 1 }
  assert.equal(fit(['abcd'], rules, measure).size, 20)
  assert.equal(fit(['abcdefghijklmnop'], rules, measure).size, 12)
  assert.equal(fit(['abcdefgh', 'abcdefgh'], { ...rules, count: 1 }, measure).size, 10)
  assert.equal(fit(['abcdefgh', 'abcdefgh'], { ...rules, height: 30 }, measure).size, 14)
})
test('the title of a phone video stays in its zone, on three rows at most', () => {
  for (const title of ['Bees', 'How the honey bee tells the others where the flowers are '.repeat(2)]) {
    const { rows, line, top, size } = phoneTitle(title, measure)
    assert.ok(rows.length <= 3 && size <= 104)
    assert.ok(top >= PHONE.title.top && top + rows.length * line <= PHONE.title.bottom)
    assert.ok(rows.every((row: any) => row.width <= PHONE.width - 2 * PHONE.margin))
  }
  assert.equal(phoneTitle('Bees', measure).size, 104)
})
test('the captions of a phone video stay large, and the second one takes the room that is left', () => {
  const { first, second } = phoneCaptions(['one', 'two', 'three'], 'short words', measure)
  assert.deepEqual([first.size, second!.size], [76, 46])
  assert.equal(second!.top, first.top + first.rows.length * first.line + 36)
  assert.equal(phoneCaptions(['a'.repeat(30)], undefined, measure).first.size, 62)
  // The whole text of a scene, which is shown when its sentences cannot be matched.
  const long = phoneCaptions(['one', 'two'], 'many words of a whole scene '.repeat(14), measure).second!
  assert.ok(long.size < 46 && long.top + long.rows.length * long.line <= PHONE.caption.bottom)
})
test('every scene change of the player can be drawn on a canvas', () => {
  assert.deepEqual(cut(turns.paper(0.25), 1280, 720), { points: [[0, 540], [1280, 540], [1280, 720], [0, 720]] })
  assert.deepEqual(cut(turns.blueprint(0.25), 1280, 720), { points: [[0, 0], [320, 0], [320, 720], [0, 720]] })
  assert.deepEqual(cut(turns.poster(0.5), 1000, 100), { points: [[0, 0], [650, 0], [350, 100], [0, 100]] })
  assert.deepEqual(cut(turns.glow(0.3), 1280, 720), { alpha: 0.3 })
  const { circle } = cut(turns.folk(0.5), 1280, 720)
  assert.deepEqual(circle.map(Math.round), [640, 331, 415])
  assert.equal(Object.keys(turns).length, 6)
})
test('file names keep Indian letters and lose what a disk refuses', () => {
  assert.equal(fileName('தினசரி சேமிப்பு', 'Tamil', 'mp4'), 'தினசரி சேமிப்பு (Tamil).mp4')
  assert.equal(fileName('../a: "b" <c>?\n', 'English', 'webm'), 'a b c (English).webm')
  assert.equal(fileName('///', 'English', 'mp4'), 'Code2Video (English).mp4')
})
test('a scene cannot step out of its picture', () => {
  const address = pictures(['a::before{content:"</style><b>&"}'], 'en"><x', 1280, 720)('<body>\ud800</body>')
  const svg = decodeURIComponent(address.slice(address.indexOf(',') + 1))
  assert.ok(address.startsWith('data:image/svg+xml'))
  assert.ok(svg.includes('&lt;/style&gt;&lt;b&gt;&amp;') && svg.includes('lang="en&quot;&gt;&lt;x"'))
})
test('making a file gives a scene no new permission', async () => {
  const read = (name: string) => readFile(new URL(`../web/${name}`, import.meta.url), 'utf8')
  assert.match(await read('scene.js'), /default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:`/)
  assert.match(await read('download.js'), /setAttribute\('sandbox', 'allow-scripts'\)/)
})

test('on a phone the presenter stands on the picture at the right, and the title keeps to the left of it', () => {
  assert.equal(PHONE_PRESENTER.y + PHONE_PRESENTER.size, PHONE.picture.y)
  assert.ok(PHONE_PRESENTER.x + PHONE_PRESENTER.size <= PHONE.width && PHONE_PRESENTER.y >= 0)
  const measure = (text: string, size: number) => text.length * size * 0.55
  for (const title of ['Bees', 'How compound interest makes a small sum grow over many years', 'Antidisestablishmentarianism explained']) {
    const set = phoneTitle(title, measure, PHONE_PRESENTER)
    assert.ok(set.rows.length <= 3, title)
    for (const row of set.rows) {
      assert.ok(set.centre - row.width / 2 >= PHONE.margin - 0.01, title)
      assert.ok(set.centre + row.width / 2 < PHONE_PRESENTER.x, title)
    }
    assert.ok(set.top >= PHONE.title.top && set.top + set.rows.length * set.line <= PHONE.title.bottom, title)
  }
  // Without a presenter the title stays where it was.
  assert.equal(phoneTitle('Bees', measure).centre, PHONE.width / 2)
})

test('a film without an art direction still gets every colour of the studio', () => {
  for (const key of ['bg', 'ink', 'accent', 'soft', 'pop']) assert.ok((studioLook({}) as Record<string, string>)[key], key)
  const look = { style: 'paper', bg: '#fff' }
  assert.equal(studioLook(look), look)
})
