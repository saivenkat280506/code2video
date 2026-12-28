import { SarvamError } from '../src/sarvam.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCounters, memoryCounters } from '../src/limits.ts'
import { handlePublic, isGuest } from '../src/public.ts'

const secret = 'test-secret'
const storyboard = {
  title: 'A small idea',
  language: 'en-IN',
  art: 'paper/mango',
  cast: [{ id: 'boat', draw: 'a small wooden boat' }],
  scenes: Array.from({ length: 4 }, (_, i) => ({
    id: `s${i + 1}`,
    narration: [
      'A small boat floats because the water under it pushes upward with enough force.',
      'Heavy iron sinks fast, yet shaping it like a bowl lets it trap plenty of air.',
      'That hollow hull spreads weight across more water, so each part presses down gently.',
      'Load too many sacks and the boat dips lower until waves finally spill inside it.',
    ][i],
    heading: `Idea ${i + 1}`,
    items: ['one'],
    visual: 'A simple picture moves.',
    layout: ['left', 'top', 'right', 'wide'][i],
  })),
}
function fake() {
  let calls = 0
  const sarvam = {
    async chatJson() {
      calls++
      return storyboard
    },
    async speak() {
      calls++
      return { audios: [''] }
    },
  }
  return { sarvam, count: () => calls }
}
const context = { ip: '203.0.113.4', host: 'example.test' }
async function plan(opts: any = {}, ctx: any = context) {
  const f = fake()
  const result = await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, ctx, {
    sarvam: f.sarvam,
    counters: memoryCounters(),
    secret,
    ...opts,
  })
  return { ...result, count: f.count() }
}

test('quota order refuses visitor before shared quotas and gives earlier takes back', async () => {
  const calls: string[] = []
  const counters = {
    async take(key: string) {
      calls.push(`take:${key}`)
      return calls.filter((x) => x.startsWith('take:')).length !== 3
    },
    async give(key: string) {
      calls.push(`give:${key}`)
    },
  }
  const f = fake()
  const result = await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, {
    sarvam: f.sarvam,
    counters,
    secret,
  })
  assert.equal(result.status, 429)
  assert.deepEqual(
    calls.map((x) => x.split(':')[0]),
    ['take', 'take', 'take', 'give', 'give'],
  )
  assert.equal(f.count(), 0)
})

test('plan validation is free and visitor day changes at midnight IST', async () => {
  const bad = fake()
  let takes = 0
  const counters = {
    async take() {
      takes++
      return true
    },
    async give() {},
  }
  const invalid = await handlePublic('/api/plan', { topic: 'x', language: 'en-IN' }, context, {
    sarvam: bad.sarvam,
    counters,
    secret,
  })
  assert.equal(invalid.status, 400)
  assert.equal(takes, 0)
  const days: string[] = []
  const dayCounters = {
    async take(key: string) {
      days.push(key)
      return true
    },
    async give() {},
  }
  for (const now of [Date.UTC(2026, 0, 1, 18, 29), Date.UTC(2026, 0, 1, 18, 31)]) {
    const f = fake()
    await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, {
      sarvam: f.sarvam,
      counters: dayCounters,
      secret,
      now: () => now,
    })
  }
  assert.notEqual(days[0].split(':')[1], days[3].split(':')[1])
})

test('ticket permits only matching scene and voice, enforces per-scene attempt counts', async () => {
  const f = fake()
  const counts = new Map<string, number>()
  const counters = {
    async take(key: string, limit: number) {
      const next = (counts.get(key) ?? 0) + 1
      counts.set(key, next)
      return next <= limit
    },
    async give(key: string) {
      counts.set(key, Math.max(0, (counts.get(key) ?? 0) - 1))
    },
  }
  const created = await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, {
    sarvam: f.sarvam,
    counters,
    secret,
  })
  const { ticket, scenes, look, cast } = created.body as any
  const sceneBody = { ticket, scene: scenes[0], look, cast, language: 'en-IN', duration: 5 }
  assert.equal((await handlePublic('/api/scene', sceneBody, context, { sarvam: f.sarvam, counters, secret })).status, 500)
  assert.equal(
    (
      await handlePublic('/api/scene', { ...sceneBody, scene: { ...sceneBody.scene, visual: 'edited' } }, context, {
        sarvam: f.sarvam,
        counters,
        secret,
      })
    ).status,
    403,
  )
  const other = { ...sceneBody, cast: [{ id: 'boat', draw: 'something else' }] }
  assert.equal((await handlePublic('/api/scene', other, context, { sarvam: f.sarvam, counters, secret })).status, 403)
  const artBody = { ticket, look, cast }
  assert.equal((await handlePublic('/api/art', artBody, context, { sarvam: f.sarvam, counters, secret })).status, 500)
  assert.equal(
    (await handlePublic('/api/art', { ...artBody, cast: other.cast }, context, { sarvam: f.sarvam, counters, secret })).status,
    403,
  )
  const voiceBody = { ticket, text: storyboard.scenes[0].narration, language: 'en-IN' }
  assert.equal((await handlePublic('/api/voice', voiceBody, context, { sarvam: f.sarvam, counters, secret })).status, 500)
  assert.equal(
    (await handlePublic('/api/voice', { ...voiceBody, text: 'not on ticket' }, context, { sarvam: f.sarvam, counters, secret }))
      .status,
    403,
  )
  for (let i = 1; i < 3; i++)
    assert.equal((await handlePublic('/api/scene', sceneBody, context, { sarvam: f.sarvam, counters, secret })).status, 500)
  assert.equal((await handlePublic('/api/scene', sceneBody, context, { sarvam: f.sarvam, counters, secret })).status, 429)
})

test('forged and expired tickets are rejected and origin is checked', async () => {
  const f = fake()
  const options = { sarvam: f.sarvam, counters: memoryCounters(), secret, now: () => 10_000 }
  assert.equal((await handlePublic('/api/voice', { ticket: 'bad', text: 'x', language: 'en-IN' }, context, options)).status, 401)
  const created = await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, options)
  const ticket = (created.body as any).ticket
  const expired = await handlePublic(
    '/api/voice',
    {
      ticket,
      text: 'Scene 1 explains one useful thing.',
      language: 'en-IN',
    },
    context,
    { ...options, now: () => 10_000 + 20 * 60 * 1000 },
  )
  assert.equal(expired.status, 401)
  assert.equal(
    (
      await handlePublic(
        '/api/plan',
        { topic: 'Explain a useful idea', language: 'en-IN' },
        { ...context, origin: 'https://attacker.test' },
        options,
      )
    ).status,
    403,
  )
})

test('IPv6 visitors share their /64 quota and counter failures fail closed', async () => {
  const keys: string[] = []
  const counters = {
    async take(key: string) {
      keys.push(key)
      return true
    },
    async give() {},
  }
  for (const ip of ['2001:db8:abcd:12::1', '2001:db8:abcd:12::ffff']) {
    const f = fake()
    await handlePublic(
      '/api/plan',
      { topic: 'Explain a useful idea', language: 'en-IN' },
      { ...context, ip },
      { sarvam: f.sarvam, counters, secret },
    )
  }
  assert.equal(keys[0], keys[3])
  for (const ip of ['::ffff:1.2.3.4', '::ffff:0102:0304', '::ffff:9.9.9.9']) {
    const f = fake()
    await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, { ...context, ip }, { sarvam: f.sarvam, counters, secret })
  }
  assert.equal(keys[6], keys[9])
  assert.notEqual(keys[6], keys[12])
  const f = fake()
  const failed = await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, {
    sarvam: f.sarvam,
    counters: {
      async take() {
        throw new Error('offline')
      },
      async give() {},
    },
    secret,
  })
  assert.equal(failed.status, 503)
  assert.equal(f.count(), 0)
  assert.doesNotMatch(JSON.stringify(failed), /test-secret|203\.0\.113/)
})

test('planning 5xx returns every quota and counter keys contain no secret or raw IP', async () => {
  const keys: string[] = []
  const returned: string[] = []
  const counters = {
    async take(key: string) {
      keys.push(key)
      return true
    },
    async give(key: string) {
      returned.push(key)
    },
  }
  const sarvam = {
    async chatJson() {
      throw new TypeError('private failure')
    },
  }
  const result = await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, {
    sarvam,
    counters,
    secret,
  })
  assert.equal(result.status, 500)
  assert.equal(keys.length, 5)
  assert.deepEqual(returned, keys.filter((key) => !key.includes(':refund')))
  assert.doesNotMatch(JSON.stringify(result.body), /test-secret|203\.0\.113/)
  assert.doesNotMatch(keys.join('|'), /test-secret|203\.0\.113/)
})

test('counter store uses one atomic EVAL and validates REST errors', async () => {
  const calls: any[] = []
  const counters = createCounters({
    url: 'https://kv.invalid',
    token: 'private',
    fetch: async (_url, init) => {
      calls.push(JSON.parse(String(init?.body)))
      return new Response(JSON.stringify({ result: 1 }), { status: 200 })
    },
  })
  assert.equal(await counters.take('k', 3, 60), true)
  await counters.give('k')
  assert.equal(calls.length, 2)
  assert.equal(calls[0][0], 'EVAL')
  assert.match(calls[1][1], /value > 0/)
  assert.match(calls[0][1], /INCR/)
  assert.match(calls[0][1], /EXPIRE/)
  const bad = createCounters({
    url: 'https://kv.invalid',
    token: 'private',
    fetch: async () => new Response('{}', { status: 500 }),
  })
  await assert.rejects(() => bad.take('k', 1, 2))
})

test('giving back an expired memory counter does not recreate it', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] })
  const counters = memoryCounters()
  assert.equal(await counters.take('expired', 1, 1), true)
  t.mock.timers.tick(1001)
  await counters.give('expired')
  assert.equal(await counters.take('expired', 1, 60), true)
})

test('a scene that Sarvam was too busy to make does not use up the allowance', async () => {
  const f = fake()
  const busy = { ...f.sarvam, chatJson: async () => { throw new SarvamError('Sarvam request failed (429).', 429, true) } }
  const counters = memoryCounters()
  const created = await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, { sarvam: f.sarvam, counters, secret })
  const { ticket, scenes, look, language } = created.body as any
  const body = { ticket, scene: scenes[0], look, language, duration: 6 }
  for (let i = 0; i < 5; i++) {
    const result = await handlePublic('/api/scene', body, context, { sarvam: busy as any, counters, secret })
    assert.equal(result.status, 500)
    assert.match((result.body as any).error, /\(429\)/)
  }
})

test('only the exact code of the private link makes a guest', () => {
  const code = 'abcdefghijklmnop_1234'
  assert.equal(isGuest(code, code), true)
  for (const wrong of ['', null, undefined, code + 'x', code.slice(1), code.toUpperCase()]) assert.equal(isGuest(wrong, code), false)
  // A code that is missing or easy to guess opens nothing.
  assert.equal(isGuest('', ''), false)
  assert.equal(isGuest('undefined', undefined), false)
  assert.equal(isGuest('short', 'short'), false)
})

test('guests have their own videos, which the public cannot use up, and then share the public ones', async () => {
  const counters = memoryCounters()
  const limits = { visitor: 1, daily: 1, total: 1, guests: 2 }
  const status = async (ctx: any) => (await plan({ counters, limits }, ctx)).status
  const guest = { ...context, guest: true }
  assert.equal(await status(context), 200)
  assert.equal(await status(context), 429)
  // One office shares an address, so a guest has no limit of one.
  assert.deepEqual([await status(guest), await status(guest)], [200, 200])
  assert.equal(await status(guest), 429)

  const other = memoryCounters()
  const next = async (ctx: any) => (await plan({ counters: other, limits }, ctx)).status
  assert.deepEqual([await next(guest), await next(guest), await next(guest), await next(guest)], [200, 200, 200, 429])
  assert.equal(await next({ ...context, ip: '203.0.113.9' }), 429)
})

test('a limit that comes back tomorrow and one that does not are told apart', async () => {
  const third = async (limits: any) => {
    const counters = memoryCounters()
    await plan({ counters, limits }, context)
    return (await plan({ counters, limits }, { ...context, ip: '203.0.113.9' })).body as any
  }
  assert.match((await third({ visitor: 1, daily: 1, total: 9 })).error, /^Today's free videos are used up\. Come back tomorrow/)
  const forGood = await third({ visitor: 1, daily: 9, total: 1 })
  assert.match(forGood.error, /^The free videos of this site are used up\./)
  assert.doesNotMatch(forGood.error, /today|tomorrow/i)
  assert.equal(forGood.limited, true)
})
