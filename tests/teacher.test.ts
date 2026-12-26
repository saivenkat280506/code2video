import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import { memoryCounters } from '../src/limits.ts'
import { handlePublic } from '../src/public.ts'
import { createTeacher } from '../src/teacher.ts'
import { LANGUAGES } from '../web/languages.js'

const KEY = 'agent-key-that-nobody-may-see'
const AGENT = 'org-1/space_2/app.3'
const URL_ONCE = 'wss://voice.sarvam.test/talk?token=once'
const ask = { play: 'heart', language: 'hi-IN' }
const context = { ip: '203.0.113.4', origin: 'https://x.test', host: 'x.test' }
const good = async () => Response.json({ url: URL_ONCE, reference_id: 'ref-1', secret: 'more' })

/** A public site with a stand-in for Sarvam. `sent` is every request that left it. */
function site({ answer = good as () => Promise<Response>, limits = {}, counters = memoryCounters(), key = KEY, agent = AGENT, timeout = 8000 } = {}) {
  const sent: { url: string; init: RequestInit }[] = []
  const teacher = createTeacher({ key, agent, timeout, fetch: (async (url: any, init: any) => {
    sent.push({ url: String(url), init })
    return Promise.race([answer(), new Promise((_, no) => init.signal.addEventListener('abort', () => no(init.signal.reason)))])
  }) as typeof fetch })
  const call = (body: unknown = ask, who: object = {}) => handlePublic('/api/teacher', body, { ...context, ...who }, { sarvam: undefined, counters, teacher, secret: 's', limits }) as Promise<{ status: number; body: any }>
  return { call, sent }
}
/** What was written to the log while `work` ran. */
async function logOf(work: () => Promise<unknown>) {
  const lines: string[] = [], had = { ...console }
  for (const name of ['log', 'warn', 'error', 'info'] as const) console[name] = (...said: unknown[]) => void lines.push(said.map((x) => (x instanceof Error ? x.stack : JSON.stringify(x))).join(' '))
  try {
    await work()
  } finally {
    Object.assign(console, had)
  }
  return lines.join('\n')
}

test('a talk gets the link of the one agent, and only what the page needs', async () => {
  const { call, sent } = site()
  let reply: any
  assert.equal(await logOf(async () => (reply = await call())), '')
  assert.deepEqual(reply, { status: 200, body: { url: URL_ONCE, reference_id: 'ref-1', language: 'Hindi', seconds: 110 } })
  assert.equal(sent[0].url, 'https://apps.sarvam.ai/api/app-runtime/orgs/org-1/workspaces/space_2/apps/app.3/url?interaction_type=call')
  assert.deepEqual(sent[0].init.headers, { 'X-API-Key': KEY })
  assert.equal(sent[0].init.redirect, 'error')
})

test('nothing from the browser reaches the address', async () => {
  const { call, sent } = site()
  await call({ ...ask, org: 'evil', workspace: 'evil', app: 'evil', app_id: 'evil', version: 7, url: 'https://evil.test', interaction_type: 'chat' })
  assert.equal(sent.length, 1)
  assert.doesNotMatch(sent[0].url + JSON.stringify(sent[0].init), /evil|version|chat/)
  for (const bad of [null, [], {}, { ...ask, play: '../heart' }, { ...ask, play: ['heart'] }, { play: 'heart' }, { ...ask, language: 'fr-FR' }, { ...ask, language: '__proto__' }])
    assert.equal((await call(bad)).status, 400)
  assert.equal(sent.length, 1)
  // Those were not counted: one of two talks is left.
  assert.equal((await call()).status, 200)
  assert.equal((await call()).status, 429)
})

test('every language has the name that the SDK knows', async () => {
  for (const [code, { name }] of Object.entries(LANGUAGES)) assert.equal((await site().call({ ...ask, language: code })).body.language, name)
})

test('talks are counted for the visitor, the day and in all', async () => {
  const a = site()
  assert.equal((await a.call()).status, 200)
  assert.equal((await a.call()).status, 200)
  const refused = await a.call()
  assert.equal(refused.status, 429)
  assert.equal(refused.body.limited, true)
  assert.match(refused.body.error, /2 times today/)
  assert.equal((await a.call(ask, { ip: '203.0.113.5' })).status, 200)
  assert.equal(a.sent.length, 3)

  const count = async (options: object) => {
    const { call } = site(options)
    let given = 0
    for (let i = 0; i < 100; i++) if ((await call(ask, { ip: `203.0.${i}.1` })).status === 200) given++
    return given
  }
  assert.equal(await count({}), 20)
  assert.equal(await count({ limits: { daily: 1000 } }), 80)
  assert.equal(await count({ limits: { daily: 7 } }), 7)
})

test('a guest has talks of their own, and videos are counted apart', async () => {
  const counters = memoryCounters()
  const { call } = site({ counters })
  for (let i = 0; i < 2; i++) assert.equal((await call()).status, 200)
  assert.equal((await call()).status, 429)
  for (let i = 0; i < 10; i++) assert.equal((await call(ask, { guest: true })).status, 200)
  assert.equal((await call(ask, { guest: true })).status, 429)
  // The third video is still there after twelve talks: it reaches the maker, which is missing in this test.
  const plan = await handlePublic('/api/plan', { topic: 'A useful idea', language: 'en-IN' }, context, { sarvam: {}, counters, secret: 's' })
  assert.notEqual(plan.status, 429)
})

test('no link, no charge, and the visitor reads plain words without the key', async () => {
  const answers: [string, () => Promise<Response>, RegExp][] = [
    ['401', async () => new Response(`bad ${KEY}`, { status: 401 }), /401\. Check SARVAM_AGENT_KEY/],
    ['403', async () => new Response(KEY, { status: 403 }), /403\. Check SARVAM_AGENT_KEY/],
    ['404', async () => new Response(KEY, { status: 404 }), /404\. Check SARVAM_AGENT, .*committed version/],
    ['500', async () => new Response(KEY, { status: 500 }), /answered 500/],
    ['words', async () => new Response(`<p>${KEY}`), /SyntaxError/],
    ['nothing', async () => Response.json(null), /without a link/],
    ['http', async () => Response.json({ url: `https://x.test/${KEY}`, reference_id: 'r' }), /without a link/],
    ['ws', async () => Response.json({ url: 'ws://x.test/once', reference_id: 'r' }), /without a link/],
    ['no id', async () => Response.json({ url: URL_ONCE }), /without a link/],
    ['network', async () => { throw new TypeError(`could not send ${KEY}`) }, /no answer from Sarvam \(TypeError\)/],
  ]
  for (const [name, answer, hint] of answers) {
    let broken = true
    const { call } = site({ answer: () => (broken ? answer() : good()), limits: { visitor: 1, daily: 1, total: 1 } })
    const log = await logOf(async () => {
      // More often than the refunds of a video, which were partly paid for.
      for (let i = 0; i < 9; i++) {
        const { status, body } = await call()
        assert.equal(status, 503, name)
        assert.deepEqual(body, { error: 'The teacher is not available now. The film still works.' }, name)
      }
    })
    assert.match(log, hint, name)
    assert.ok(!log.includes(KEY) && !log.includes(URL_ONCE), name)
    broken = false
    assert.equal((await call()).status, 200, name)
    assert.equal((await call()).status, 429, name)
  }
})

test('an agent that does not answer is not waited for', async () => {
  const { call } = site({ answer: () => new Promise(() => {}), timeout: 30 })
  // Node lets go of a test that waits only for such a timer.
  const awake = setInterval(() => {}, 1000)
  try {
    const log = await logOf(async () => assert.equal((await call()).status, 503))
    assert.match(log, /TimeoutError/)
  } finally {
    clearInterval(awake)
  }
})

test('another site, a broken store or missing settings: no talk', async () => {
  const { call, sent } = site()
  assert.equal((await call(ask, { origin: 'https://evil.test' })).status, 403)
  const closed = site({ counters: { take: async () => { throw new Error('store') }, give: async () => {} } })
  assert.equal((await closed.call()).status, 503)
  assert.equal(sent.length + closed.sent.length, 0)
  for (const agent of ['', 'a/b', 'a/b/c/d', 'a/../c', 'a/b/c?x=1', 'a/b/', 'https://x/y']) assert.equal(createTeacher({ key: KEY, agent }), undefined, agent)
  assert.equal(createTeacher({ agent: AGENT }), undefined)
  assert.equal(createTeacher({ key: 'two\nlines', agent: AGENT }), undefined)
})

test('the site shows the teacher only where a talk can start', async () => {
  const had = { ...process.env }, fetched = globalThis.fetch
  const { GET, POST } = await import('../api/[step].ts')
  const status = async () => (await GET(new Request('https://x.test/api/status'))).json()
  const talk = () => POST(new Request('https://x.test/api/teacher', { method: 'POST', headers: { 'content-type': 'application/json', host: 'x.test', origin: 'https://x.test' }, body: JSON.stringify(ask) }))
  try {
    for (const name of ['SARVAM_API_KEY', 'SARVAM_AGENT', 'SARVAM_AGENT_KEY', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[name]
    Object.assign(process.env, { SARVAM_AGENT_KEY: KEY, SARVAM_AGENT: AGENT })
    assert.ok(!('teacher' in (await status())))
    assert.equal((await talk()).status, 503)
    Object.assign(process.env, { KV_REST_API_URL: 'https://store.test', KV_REST_API_TOKEN: 't' })
    // Its own key is enough. The rest of the site may be closed.
    assert.deepEqual(await status(), { making: false, chat: false, teacher: ['heart'] })
    globalThis.fetch = (async (url: any) => (String(url).startsWith('https://store.test') ? Response.json({ result: 1 }) : good())) as typeof fetch
    const reply = await talk()
    assert.equal(reply.status, 200)
    assert.equal(reply.headers.get('cache-control'), 'no-store')
    assert.doesNotMatch(await reply.text(), new RegExp(KEY))
    globalThis.fetch = (async (url: any) => {
      if (String(url).startsWith('https://store.test')) throw new Error('store is away')
      return good()
    }) as typeof fetch
    assert.equal((await talk()).status, 503)
    delete process.env.SARVAM_AGENT
    assert.ok(!('teacher' in (await status())))
    assert.equal((await talk()).status, 503)
  } finally {
    globalThis.fetch = fetched
    for (const name of Object.keys(process.env)) if (!(name in had)) delete process.env[name]
    Object.assign(process.env, had)
  }
})

test('the vendored SDK loads as plain modules, prints nothing, and only when a talk starts', async () => {
  const home = new URL('../web/vendor/sarvam-voice/', import.meta.url)
  for (const name of (await readdir(home, { recursive: true })).filter((x) => x.endsWith('.js'))) {
    const code = await readFile(new URL(name, home), 'utf8')
    for (const [, path] of code.matchAll(/^(?:import|export) .*from "([^"]+)"/gm)) assert.match(path, /^\.\.?\/.*\.js$/, name)
    if (/^\s+console\.\w+\(/m.test(code)) assert.match(code, /^const console = /, name)
  }
  for (const page of ['play.js', 'teacher.js', 'play/index.html']) {
    const code = await readFile(new URL(`../web/${page}`, import.meta.url), 'utf8')
    assert.doesNotMatch(code, /^import .*teacher-agent|vendor\/sarvam-voice/m)
  }
})
