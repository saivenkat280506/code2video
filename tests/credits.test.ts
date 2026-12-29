import assert from 'node:assert/strict'
import test from 'node:test'
import { access, readFile } from 'node:fs/promises'
import { creditsGone, hasCredits, markEmpty, memoryNote } from '../src/credits.ts'
import { createSarvam } from '../src/sarvam.ts'

const MINUTE = 60_000
const START = 1_798_500_000_000

test('a site with credits is never asked about them', async () => {
  let calls = 0
  assert.equal(await creditsGone(memoryNote(), async () => (calls++, true)), false)
  assert.equal(calls, 0)
})

test('a refusal closes the site, it is asked again after a while, and credits open it', async () => {
  const note = memoryNote()
  let calls = 0
  let credits: boolean | undefined = false
  const gone = (now: number) => creditsGone(note, async () => (calls++, credits), START + now)
  await markEmpty(note, START)
  assert.equal(await gone(MINUTE), true)
  assert.equal(calls, 0)
  assert.equal(await gone(4 * MINUTE), true)
  assert.equal(await gone(5 * MINUTE), true)
  assert.equal(calls, 1)
  // Nobody can tell: it stays closed.
  credits = undefined
  assert.equal(await gone(8 * MINUTE), true)
  credits = true
  assert.equal(await gone(12 * MINUTE), false)
  assert.equal(await gone(13 * MINUTE), false)
  assert.equal(calls, 3)
})

test('a store that fails leaves the site open', async () => {
  const broken = { read: async () => { throw new Error('x') }, write: async () => { throw new Error('x') }, clear: async () => {} }
  await markEmpty(broken)
  assert.equal(await creditsGone(broken, async () => false), false)
})

test('only a refusal for want of credits counts as one', async () => {
  let told = 0
  const with_ = (status: number, body = '{}') => createSarvam({ apiKey: 'k', delay: async () => {}, onEmpty: () => void told++, fetch: async () => new Response(body, { status }) })
  assert.equal(await hasCredits(with_(402)), false)
  assert.equal(told, 1)
  assert.equal(await hasCredits(with_(500)), undefined)
  assert.equal(await hasCredits(with_(200)), true)
  assert.equal(told, 1)
})

test('a visitor reads why nothing new can be made, and the status says it before they type', async () => {
  const had = { ...process.env }
  const real = globalThis.fetch
  const store = new Map<string, string>()
  globalThis.fetch = (async (url: any, init: any) => {
    if (String(url).startsWith('https://api.sarvam.ai')) return new Response('{}', { status: 402 })
    const [name, key, value] = JSON.parse(init.body)
    if (name === 'GET') return Response.json({ result: store.get(key) ?? null })
    if (name === 'SET') store.set(key, value)
    return Response.json({ result: 1 })
  }) as any
  try {
    Object.assign(process.env, { SARVAM_API_KEY: 'k', KV_REST_API_URL: 'https://store.test', KV_REST_API_TOKEN: 't' })
    const { GET, POST } = await import('../api/[step].ts')
    const status = async () => (await GET(new Request('https://x.test/api/status'))).json()
    assert.equal((await status()).making, true)
    const refused = await POST(new Request('https://x.test/api/plan', { method: 'POST', headers: { 'content-type': 'application/json', host: 'x.test', origin: 'https://x.test' }, body: JSON.stringify({ topic: 'Why is the sky blue?', language: 'en-IN' }) }))
    assert.equal(refused.status, 503)
    const body: any = await refused.json()
    assert.match(body.error, /credits have run out/)
    const after = await status()
    assert.deepEqual([after.making, after.paused], [false, 'credits'])
  } finally {
    globalThis.fetch = real
    for (const key of Object.keys(process.env)) if (!(key in had)) delete process.env[key]
    Object.assign(process.env, had)
  }
})

test('the ready films of the first screen have every language that the headline has', async () => {
  const greet = await readFile(new URL('../web/greet.js', import.meta.url), 'utf8')
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8')
  const codes = [...greet.match(/const PHRASES = \{([\s\S]+?)\n\}/)![1].matchAll(/^  (\w\w): '/gm)].map((m) => m[1])
  assert.equal(codes.length, 11)
  const menu = html.match(/<select name="language">[\s\S]*?<\/select>/)![0]
  assert.deepEqual([...menu.matchAll(/ lang="(\w\w)"/g)].map((m) => m[1]).sort(), [...codes].sort())
  const films = [...html.matchAll(/data-film="([\w-]+)"><img src="\/samples\/thumbs/g)].map((m) => m[1])
  assert.equal(films.length, 3)
  for (const film of films) for (const code of codes) await access(new URL(`../web/samples/${film}${code === 'en' ? '' : `.${code}`}.mp3`, import.meta.url))
})
