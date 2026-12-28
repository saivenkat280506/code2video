import test from 'node:test'
import assert from 'node:assert/strict'
import { createSarvam } from '../src/sarvam.ts'
import { handleApi } from '../src/api.ts'
import { createAppServer, requestOriginAllowed } from '../src/server.ts'
import { wavDuration, mapCaptionWords } from '../src/voice.ts'
import { checkCode } from '../src/coder.ts'
import { normaliseStoryboard } from '../src/director.ts'
import { ART_STYLES } from '../src/looks.ts'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'

test('API validates inputs before calling providers', async () => {
  const r = await handleApi('/api/plan', { topic: 'no', language: 'te-IN' }, {})
  assert.equal(r.status, 400)
  const v = await handleApi('/api/voice', { text: 'hello', language: 'xx' }, {})
  assert.equal(v.status, 400)
})
test('local server serves the bundled demo videos', async (t) => {
  const server = createAppServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address() as import('node:net').AddressInfo
  for (const name of ['code2video-demo.mp4', 'tutorial.mp4', 'lesson-pack-demo.mp4']) {
    const response = await fetch(`http://127.0.0.1:${address.port}/${name}`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'video/mp4')
    assert.ok((await response.arrayBuffer()).byteLength > 0)
  }
})
test('local video range requests support partial, suffix, invalid and HEAD responses', async (t) => {
  const server = createAppServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address() as import('node:net').AddressInfo
  const url = `http://127.0.0.1:${address.port}/tutorial.mp4`
  const full = await fetch(url)
  const size = Number(full.headers.get('content-length'))
  assert.ok(size > 10)
  const part = await fetch(url, { headers: { range: 'bytes=2-5' } })
  assert.equal(part.status, 206)
  assert.equal(part.headers.get('content-range'), `bytes 2-5/${size}`)
  assert.equal(part.headers.get('accept-ranges'), 'bytes')
  assert.equal(part.headers.get('content-length'), '4')
  assert.equal((await part.arrayBuffer()).byteLength, 4)
  assert.equal((await fetch(url, { headers: { range: 'bytes=-3' } })).status, 206)
  const invalid = await fetch(url, { headers: { range: `bytes=${size}-` } })
  assert.equal(invalid.status, 416)
  assert.equal(invalid.headers.get('content-range'), `bytes */${size}`)
  const head = await fetch(url, { method: 'HEAD', headers: { range: 'bytes=0-1' } })
  assert.equal(head.status, 206)
  assert.equal(head.headers.get('content-length'), '2')
  assert.equal((await head.arrayBuffer()).byteLength, 0)
})
test('local missing pages use the styled 404 and API errors stay JSON', async (t) => {
  const server = createAppServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const address = server.address() as import('node:net').AddressInfo
  const base = `http://127.0.0.1:${address.port}`
  const missing = await fetch(`${base}/a-wrong-link`)
  assert.equal(missing.status, 404)
  assert.match(missing.headers.get('content-type') ?? '', /text\/html/)
  assert.match(await missing.text(), /href="\/demo\/"/)
  const api = await fetch(`${base}/api/no-such-route`)
  assert.equal(api.status, 405)
  assert.match(api.headers.get('content-type') ?? '', /application\/json/)
})
test('Sarvam retries rate limits and hides upstream body and key', async () => {
  let calls = 0
  const s = createSarvam({
    apiKey: 'SECRET',
    delay: async () => {},
    fetch: async () => {
      calls++
      return calls < 3
        ? new Response('SECRET upstream detail', { status: 429 })
        : new Response(
            JSON.stringify({
              choices: [{ finish_reason: 'stop', message: { content: 'extra ```json\n{"ok":true}\n``` tail' } }],
            }),
            { status: 200 },
          )
    },
  })
  assert.deepEqual(await s.chatJson({ model: 'x', system: 's', user: 'u', maxTokens: 2 }), { ok: true })
  assert.equal(calls, 3)
  const bad = createSarvam({ apiKey: 'SECRET', fetch: async () => new Response('SECRET private body', { status: 402 }) })
  await assert.rejects(
    () => bad.chatJson({ model: 'x', system: '', user: '', maxTokens: 2 }),
    (e) => e.message === 'Sarvam credits have run out.' && !e.message.includes('SECRET'),
  )
})
test('WAV chunk walk reads byte rate and data size', () => {
  const b = new Uint8Array(12 + 8 + 16 + 8 + 8)
  const v = new DataView(b.buffer)
  const put = (at, s) => [...s].forEach((c, i) => (b[at + i] = c.charCodeAt(0)))
  put(0, 'RIFF')
  put(8, 'WAVE')
  put(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, 8000, true)
  v.setUint32(28, 8, true)
  v.setUint16(32, 1, true)
  v.setUint16(34, 8, true)
  put(36, 'data')
  v.setUint32(40, 0, true)
  assert.equal(wavDuration(b), 1)
})
test('captions keep script spelling and map mismatched word counts', () => {
  assert.deepEqual(
    mapCaptionWords(
      'My own text',
      [
        { text: 'mine', start: 1, end: 2 },
        { text: 'text', start: 2, end: 4 },
      ],
      5,
    ).map((x) => x.text),
    ['My', 'own', 'text'],
  )
  assert.deepEqual(
    mapCaptionWords(
      'My spelling',
      [
        { text: 'my', start: 0.5, end: 1 },
        { text: 'spelling', start: 1, end: 2 },
      ],
      3,
    ).map((x) => x.text),
    ['My', 'spelling'],
  )
})
test('code safety catches dangerous code and accepts innocent CSS words', () => {
  assert.ok(checkCode({ style: 'a{top:10px}', stage: '<div>ok</div>', animation: 'tl.to(".x", {top: 10}, 0)' }).length === 0)
  assert.ok(checkCode({ style: 'a{color:red}', stage: '<img src="x">', animation: 'console.log("hi")' }).length >= 2)
})
const TELUGU = [
  'వర్షం నీరు నేలలోకి ఇంకి బావులను మళ్లీ నింపుతుంది అని మీకు తెలుసా?',
  'పైకప్పు మీద పడే ప్రతి చుక్కను గొట్టం ద్వారా ఒక గుంతలోకి పంపవచ్చు.',
  'ఆ గుంతలో ఇసుక, రాళ్లు చెత్తను ఆపి శుభ్రమైన నీటిని కిందికి వదులుతాయి.',
  'కొన్ని నెలల తర్వాత వేసవిలో కూడా మీ బోరులో నీరు ఎక్కువ కాలం ఉంటుంది.',
  'ఈ చిన్న ఏర్పాటు మీ వీధికి అందరికీ పెద్ద మేలు చేస్తుంది.',
  'ఆరవ వాక్యం.',
]
test('plan normalisation clamps counts, varies layouts and always finds an art direction', () => {
  const scenes = Array.from({ length: 6 }, (_, i) => ({
    narration: TELUGU[i],
    heading: 'One two three four five six seven eight',
    items: ['one two three four five', 'two'],
    visual: 'A thing moves.',
  }))
  const p = normaliseStoryboard(
    { title: 'Title', art: 'oil/unknown', cast: [{ id: 'My Boat', draw: 'a boat' }, { id: 'my-boat', draw: 'again' }, {}], scenes },
    'te-IN',
  )
  assert.equal(p.scenes.length, 5)
  assert.equal(p.scenes[0].id, 's1')
  assert.equal(p.scenes[0].heading.split(' ').length, 7)
  assert.ok(p.look.style in ART_STYLES)
  assert.deepEqual(p.cast, [{ id: 'my-boat', draw: 'a boat' }])
  p.scenes.forEach((scene, i) => assert.notEqual(scene.layout, p.scenes[i - 1]?.layout))
})
test('server rejects hostile Host and Origin', () => {
  assert.equal(requestOriginAllowed('127.0.0.1:4848', undefined, '4848'), true)
  assert.equal(requestOriginAllowed('evil.test:4848', undefined, '4848'), false)
  assert.equal(requestOriginAllowed('127.0.0.1:4848', 'https://evil.test:4848', '4848'), false)
  assert.equal(requestOriginAllowed('localhost:4848', 'http://localhost:4848', '4848'), true)
})

test('a script in the wrong language is rejected', () => {
  const scenes = TELUGU.slice(0, 4).map((narration) => ({
    narration,
    heading: 'మాట',
    items: [],
    visual: 'A thing moves.',
  }))
  assert.throws(() => normaliseStoryboard({ title: 'T', look: {}, scenes }, 'hi-IN'), /Hindi/)
  assert.equal(normaliseStoryboard({ title: 'T', look: {}, scenes }, 'te-IN').scenes.length, 4)
})
test('scene code may not loop, but forEach and ordinary words are fine', () => {
  const code = (animation: string) => ({ style: '.a{top:0}', stage: '<b class="a">x</b>', animation })
  assert.match(checkCode(code("tl.to('.a',{x:1},0); while(true){}")).join(), /loops/)
  assert.match(checkCode(code("for(let i=0;i<9;i++) tl.to('.a',{x:i},i)")).join(), /loops/)
  assert.deepEqual(checkCode(code("['.a'].forEach((s,i)=>tl.from(s,{x:1,transformOrigin:'top'},i))")), [])
  assert.deepEqual(checkCode(code("tl.from('.top',{y:1},0).from('.for-parent',{x:1},1)")), [])
})
test('unexpected faults are not shown to the caller', async () => {
  const sarvam = {
    chatJson: async () => {
      throw new TypeError('secret detail')
    },
    speak: async () => {
      throw new TypeError('secret detail')
    },
  }
  const reply = await handleApi('/api/voice', { text: 'hello', language: 'en-IN' }, sarvam)
  assert.equal(reply.status, 500)
  assert.doesNotMatch(JSON.stringify(reply.body), /secret/)
})

test('a call that is too slow is not repeated', async () => {
  let calls = 0
  const slow = (async (_: string, init: RequestInit) => {
    calls++
    return new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))))
  }) as unknown as typeof fetch
  const realTimer = globalThis.setTimeout
  globalThis.setTimeout = ((run: () => void) => realTimer(run, 1)) as typeof setTimeout
  try {
    await assert.rejects(
      createSarvam({ apiKey: 'k', fetch: slow }).chatJson({ model: 'm', system: 's', user: 'u', maxTokens: 9 }),
      /too long/,
    )
  } finally {
    globalThis.setTimeout = realTimer
  }
  assert.equal(calls, 1)
})

test('a slow response body is inside the call time limit', async () => {
  const slowBody = (async (_: string, init: RequestInit) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        init.signal!.addEventListener('abort', () => controller.error(new Error('aborted')))
      },
    })
    return new Response(body)
  }) as unknown as typeof fetch
  const realTimer = globalThis.setTimeout
  globalThis.setTimeout = ((run: () => void) => realTimer(run, 1)) as typeof setTimeout
  try {
    await assert.rejects(createSarvam({ apiKey: 'k', fetch: slowBody }).call('/x', {}, 5, false), /Sarvam took too long to answer/)
  } finally {
    globalThis.setTimeout = realTimer
  }
})

test('the live site lets browsers keep fonts and libraries, but asks again for our own code', async () => {
  const { headers } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'))
  const cached = headers.filter((rule: any) => rule.headers.some(({ key }: any) => key === 'Cache-Control')).map((rule: any) => rule.source)
  assert.deepEqual(cached, ['/fonts/(.*)', '/vendor/(.*)'])
})
test('.env.example names every setting that the public site reads', async () => {
  const api = await readFile(new URL('../api/[step].ts', import.meta.url), 'utf8')
  const example = await readFile(new URL('../.env.example', import.meta.url), 'utf8')
  const read = [...api.matchAll(/process\.env\.([A-Z_]+)|positive\('([A-Z_]+)'/g)].map((x) => x[1] ?? x[2])
  // VERCEL_ENV is set by Vercel, and the UPSTASH names are the store's other spelling of the KV ones.
  const missing = [...new Set(read)].filter((name) => name !== 'VERCEL_ENV' && !name.startsWith('UPSTASH_') && !new RegExp(`^${name}=`, 'm').test(example))
  assert.deepEqual(missing, [])
})
