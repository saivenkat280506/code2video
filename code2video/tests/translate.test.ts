import assert from 'node:assert/strict'
import test from 'node:test'
import { handleApi } from '../src/api.ts'
import { memoryCounters } from '../src/limits.ts'
import { handlePublic } from '../src/public.ts'
import { SarvamError, createSarvam } from '../src/sarvam.ts'
import { faults, translateBoard } from '../src/translate.ts'

const board = {
  title: 'Saving money',
  language: 'en-IN',
  scenes: [
    { narration: 'Save 100 rupees today.', heading: 'Start small', items: ['Coin', 'UPI', '₹3,650'] },
    { narration: 'It grows to 36,500 rupees.', heading: 'It grows', items: ['Coin'] },
  ],
}
const request = () => structuredClone({ board, target: 'hi-IN' }) as any
/** A pretend translator: Hindi letters around the numbers and capitals of the source. */
const hindi = (text: string) => text.replace(/[A-Za-z]+/g, (word) => (/^[A-Z]{2,}$/.test(word) ? word : 'शब्द'))
type Call = { text: string; from: string; to: string; model: string }
function fake(answer: (call: Call) => string | Promise<string> = ({ text }) => hindi(text)) {
  const calls: Call[] = []
  return { calls, sarvam: { translate: async (call: Call) => (calls.push(call), answer(call)) } }
}

test('the request to Sarvam has the documented shape for each model', async () => {
  const sent: any[] = []
  const sarvam = createSarvam({
    apiKey: 'k',
    fetch: (async (url: string, init: RequestInit) => {
      sent.push([url, JSON.parse(String(init.body))])
      return Response.json({ request_id: 'r', translated_text: ' नमस्ते ', source_language_code: 'en-IN' })
    }) as unknown as typeof fetch,
  })
  assert.equal(await sarvam.translate({ text: 'Hello', from: 'en-IN', to: 'hi-IN', model: 'mayura:v1' }), 'नमस्ते')
  await sarvam.translate({ text: 'Hello', from: 'en-IN', to: 'hi-IN', model: 'sarvam-translate:v1' })
  assert.deepEqual(sent[0], [
    'https://api.sarvam.ai/translate',
    {
      input: 'Hello',
      source_language_code: 'en-IN',
      target_language_code: 'hi-IN',
      model: 'mayura:v1',
      mode: 'classic-colloquial',
      numerals_format: 'international',
      output_script: 'fully-native',
    },
  ])
  assert.equal(sent[1][1].mode, 'formal')
})

test('a board is translated in few calls, and capitals and numbers are left alone', async () => {
  const { sarvam, calls } = fake()
  const reply = await handleApi('/api/translate', request(), sarvam)
  assert.equal(reply.status, 200)
  assert.deepEqual(reply.body, {
    title: 'शब्द शब्द',
    language: 'hi-IN',
    scenes: [
      { narration: 'शब्द 100 शब्द शब्द.', heading: 'शब्द शब्द', items: ['शब्द', 'UPI', '₹3,650'] },
      { narration: 'शब्द शब्द शब्द 36,500 शब्द.', heading: 'शब्द शब्द', items: ['शब्द'] },
    ],
  })
  // Two narrations, and one call for the title, headings and labels, with "Coin" asked once.
  assert.equal(calls.length, 3)
  assert.equal(calls.find(({ text }) => text.includes('\n'))!.text, 'Saving money\nStart small\nCoin\nIt grows')
})

test('no more than three calls run at once', async () => {
  let now = 0
  let most = 0
  const { sarvam } = fake(async ({ text }) => {
    most = Math.max(most, ++now)
    await new Promise((resolve) => setTimeout(resolve, 1))
    now--
    return hindi(text)
  })
  const many = request()
  many.board.scenes = Array.from({ length: 5 }, (_, i) => ({ narration: `Line ${i} here`, heading: `Head ${i}`, items: [] }))
  assert.equal((await handleApi('/api/translate', many, sarvam)).status, 200)
  assert.equal(most, 3)
})

test('labels that come back on the wrong number of lines are asked one by one', async () => {
  const { sarvam, calls } = fake(({ text }) => hindi(text).replaceAll('\n', ' '))
  const reply: any = await handleApi('/api/translate', request(), sarvam)
  assert.equal(reply.body.scenes[0].heading, 'शब्द शब्द')
  assert.equal(calls.length, 3 + 4)
})

test('a lost number is asked again from the other model, once', async () => {
  const { sarvam, calls } = fake(({ text, model }) => (model === 'mayura:v1' ? hindi(text).replace('36,500', '3,650') : hindi(text)))
  const reply: any = await handleApi('/api/translate', request(), sarvam)
  assert.match(reply.body.scenes[1].narration, /36,500/)
  assert.deepEqual(calls.filter(({ text }) => text.includes('36,500')).map(({ model }) => model), ['mayura:v1', 'sarvam-translate:v1'])
})

test('digits of an Indian script count, and are shown as 0-9', async () => {
  const { sarvam, calls } = fake(({ text }) => hindi(text).replace('36,500', '३६,५००'))
  const reply: any = await handleApi('/api/translate', request(), sarvam)
  assert.match(reply.body.scenes[1].narration, /36,500/)
  assert.equal(calls.length, 3)
})

test('text in the wrong script is asked again, and refused when both models get it wrong', async () => {
  const once = fake(({ text, model }) => (model === 'mayura:v1' ? 'మీ డబ్బు 100 36,500' : hindi(text)))
  assert.equal((await handleApi('/api/translate', request(), once.sarvam)).status, 200)
  const never = fake(() => 'మీ డబ్బు 100 36,500')
  const reply: any = await handleApi('/api/translate', request(), never.sarvam)
  assert.equal(reply.status, 500)
  assert.match(reply.body.error, /did not come out right/)
})

test('a few English words in English letters are how people write, so they stay', async () => {
  const mixed = 'आपका Rs. 100 का EMI pending है, 36,500 भी'
  const { sarvam, calls } = fake(({ text }) => (text.includes('\n') ? hindi(text) : mixed))
  const reply: any = await handleApi('/api/translate', request(), sarvam)
  assert.equal(reply.body.scenes[0].narration, mixed)
  assert.deepEqual(calls.map(({ model }) => model), Array(3).fill('mayura:v1'))
  assert.ok(faults('Battery', 'Battery', 'en-IN', 'hi-IN', false) > 0)
})

test('Hindi is not taken for Marathi, and an untranslated narration is not accepted', () => {
  assert.ok(faults('He is here and there.', 'वह यहाँ है और वहाँ है', 'en-IN', 'mr-IN', true) >= 10)
  assert.equal(faults('He is here.', 'तो इथे आहे', 'en-IN', 'mr-IN', true), 0)
  assert.ok(faults('यह पानी', 'यह पानी', 'hi-IN', 'mr-IN', true) >= 10)
  assert.ok(faults('UPI पेमेंट', 'UPI पेमेंट', 'hi-IN', 'en-IN', false) >= 10)
})

test('after Mayura refuses a pair, the other model does the rest', async () => {
  const { sarvam, calls } = fake(({ text, model }) => {
    if (model === 'mayura:v1') throw new SarvamError('Sarvam request failed (422).', 422)
    return hindi(text)
  })
  assert.equal((await handleApi('/api/translate', request(), sarvam)).status, 200)
  assert.equal(calls.filter(({ model }) => model === 'sarvam-translate:v1').length, 3)
})

test('a rate limit is retried by the client, and then reported', async () => {
  let calls = 0
  const sarvam = createSarvam({ apiKey: 'k', delay: async () => {}, fetch: async () => (calls++, new Response('{}', { status: 429 })) })
  const reply: any = await handleApi('/api/translate', request(), sarvam)
  assert.equal(reply.status, 500)
  assert.match(reply.body.error, /\(429\)/)
  assert.ok(calls >= 4 && calls <= 12)
})

test('a translation that never ends is given up', async () => {
  const sarvam = { translate: () => new Promise<string>(() => {}) }
  await assert.rejects(translateBoard(request(), sarvam, 5), /took too long to translate/)
})

test('a request to translate is checked before anything is called', async () => {
  const { sarvam, calls } = fake()
  const bad: ((r: any) => void)[] = [
    (r) => (r.target = 'fr-FR'),
    (r) => (r.target = 'en-IN'),
    (r) => delete r.board,
    (r) => (r.board.language = 'xx'),
    (r) => (r.board.title = 'x'.repeat(121)),
    (r) => (r.board.scenes = []),
    (r) => (r.board.scenes = Array(6).fill(board.scenes[0])),
    (r) => (r.board.scenes[0].narration = 'x'.repeat(601)),
    (r) => (r.board.scenes[0].heading = ''),
    (r) => (r.board.scenes[0].items = ['a', 'b', 'c', 'd', 'e']),
    (r) => (r.board.scenes[0].items = [7]),
    (r) => (r.board.scenes[0] = null),
  ]
  for (const spoil of bad) {
    const wrong = request()
    spoil(wrong)
    assert.equal((await handleApi('/api/translate', wrong, sarvam)).status, 400, String(spoil))
  }
  assert.equal(calls.length, 0)
})

// ---------- The public site ----------

const context = { ip: '203.0.113.4', host: 'example.test' }
const secret = 'test-secret'

test('a translation counts as one video, and its ticket is for its voices only', async () => {
  const counters = memoryCounters()
  const { sarvam, calls } = fake()
  const spoken: any[] = []
  const options = { sarvam: { ...sarvam, speak: async (x: any) => (spoken.push(x), { audios: [''] }) }, counters, secret, limits: { visitor: 1 } }
  const made: any = await handlePublic('/api/translate', request(), context, options)
  assert.equal(made.status, 200)
  const { ticket, scenes } = made.body
  const voice = (text: string, language = 'hi-IN') => handlePublic('/api/voice', { ticket, text, language }, context, options)
  await voice(scenes[1].narration)
  assert.deepEqual(spoken, [{ text: scenes[1].narration, language: 'hi-IN' }])
  assert.equal((await voice(board.scenes[0].narration, 'en-IN')).status, 403)
  assert.equal((await handlePublic('/api/art', { ticket, cast: [], look: {} }, context, options)).status, 403)
  assert.equal((await handlePublic('/api/scene', { ticket, scene: scenes[0], look: {}, language: 'hi-IN' }, context, options)).status, 403)
  const before = calls.length
  assert.equal((await handlePublic('/api/translate', request(), context, options)).status, 429)
  // The same allowance as new videos.
  assert.equal((await handlePublic('/api/plan', { topic: 'A useful idea', language: 'en-IN' }, context, options)).status, 429)
  assert.equal(calls.length, before)
})

test('a translation that fails gives the video back, and a wrong request never takes one', async () => {
  const log: string[] = []
  const counters = { take: async (key: string) => (log.push(`take ${key}`), true), give: async (key: string) => void log.push(`give ${key}`) }
  const broken = { translate: async () => { throw new SarvamError('Sarvam request failed (429).', 429, true) } }
  const failed = await handlePublic('/api/translate', request(), context, { sarvam: broken, counters, secret })
  assert.equal(failed.status, 500)
  assert.deepEqual(log.filter((x) => x.startsWith('give')).map((x) => x.slice(5)), log.filter((x) => x.startsWith('take') && !x.includes(':refund')).map((x) => x.slice(5)))
  assert.equal(log.length, 8)
  assert.equal((await handlePublic('/api/translate', { ...request(), target: 'xx' }, context, { sarvam: broken, counters, secret })).status, 400)
  assert.equal(log.length, 8)
})

test('105B polishes the whole script, but never loses a number', async () => {
  const { sarvam } = fake()
  const edit = (change: (text: string) => string) => ({
    ...sarvam,
    chatJson: async ({ user }: any) => {
      const draft = JSON.parse(user.split('MACHINE TRANSLATION\n')[1].split('\n\n')[0])
      return { title: change(draft.title), scenes: draft.scenes.map((x: any) => ({ heading: change(x.heading), narration: change(x.narration), items: x.items.map(change) })) }
    },
  })
  const good = await translateBoard(request(), edit((text) => text.replace('शब्द', 'बात')))
  assert.equal(good.scenes[0].narration, 'बात 100 शब्द शब्द.')
  assert.deepEqual(good.scenes[0].items, ['बात', 'UPI', '₹3,650'])
  const lost = await translateBoard(request(), edit(() => 'बिना अंक'))
  assert.equal(lost.scenes[1].narration, 'शब्द शब्द शब्द 36,500 शब्द.')
  const down = await translateBoard(request(), { ...sarvam, chatJson: async () => { throw new SarvamError('busy', 429, true) } })
  assert.equal(down.scenes.length, 2)
})

test('polishing cannot add a number that the original does not have', async () => {
  const { sarvam } = fake()
  const board = { title: 'Bees', language: 'en-IN', scenes: [{ narration: 'Bees visit thousands of flowers.', heading: 'Bees', items: [] }] }
  const made = await translateBoard({ board, target: 'hi-IN' } as any, { ...sarvam, chatJson: async () => ({ title: 'शब्द', scenes: [{ heading: 'शब्द', narration: 'शब्द 36,500 शब्द', items: [] }] }) })
  assert.ok(!/\d/.test(made.scenes[0].narration))
})

test('a request that always fails cannot spend credits for ever', async () => {
  let paid = 0
  const costly = { translate: async () => (paid++, '12345') }
  const counters = memoryCounters()
  const codes: number[] = []
  for (let i = 0; i < 12; i++) codes.push((await handlePublic('/api/translate', request(), context, { sarvam: costly, counters, secret })).status)
  assert.deepEqual(codes.slice(5), Array(7).fill(429))
  const before = paid
  await handlePublic('/api/translate', request(), context, { sarvam: costly, counters, secret })
  assert.equal(paid, before)
})

test('a slow polish leaves the draft', async () => {
  const { sarvam } = fake()
  const made = await translateBoard(request(), { ...sarvam, chatJson: () => new Promise(() => {}) }, 200)
  assert.equal(made.scenes[0].narration, 'शब्द 100 शब्द शब्द.')
})
