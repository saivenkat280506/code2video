import assert from 'node:assert/strict'
import test from 'node:test'
import { handleApi } from '../src/api.ts'
import { plan } from '../src/director.ts'
import { memoryCounters } from '../src/limits.ts'
import { handlePublic } from '../src/public.ts'
import { SarvamError, createSarvam } from '../src/sarvam.ts'
import { checkScript, checkSums } from '../src/script-check.ts'
import { ART_STYLES, PALETTES } from '../src/looks.ts'

let next = 0
const script = (title = 'T') => ({
  title,
  art: 'paper/mango',
  scenes: Array.from({ length: 4 }, () => ({
    narration: Array.from({ length: 12 }, () => `w${next++}`).join(' '),
    heading: 'Saving money',
    items: [],
    visual: 'v',
  })),
})
const yes = (facts: number, sense = 0.02, topic = 0.98, safe = 0.99) =>
  Object.fromEntries(Object.entries({ facts, sense, topic, safe }).map(([id, noul]) => [id, { type: 'noul', noul }]))
/** A Director that writes a new script each time, and a Prism that gives these answers in turn. */
function fake(...answers: any[]) {
  const asked: any[] = []
  const decided: any[] = []
  return {
    asked,
    decided,
    chatJson: async (x: any) => (asked.push(x), script(`Script ${asked.length}`)),
    decide: async (x: any) => {
      decided.push(x)
      const answer = answers[Math.min(decided.length, answers.length) - 1]
      if (answer instanceof Error) throw answer
      return answer
    },
  }
}
const input = { topic: 'Saving money', language: 'en-IN' as const }

test('Prism is asked all questions at once, in the documented shape, and never twice', async () => {
  const sent: any[] = []
  let status = 200
  const sarvam = createSarvam({
    apiKey: 'k',
    delay: async () => {},
    fetch: (async (url: string, init: RequestInit) => {
      sent.push([url, JSON.parse(String(init.body))])
      return Response.json({ model: 'sarvam-prism', answers: yes(0.01) }, { status })
    }) as unknown as typeof fetch,
  })
  const { checks } = await checkScript('Saving money', { ...script(), language: 'en-IN' } as any, sarvam)
  const [url, body] = sent[0]
  assert.equal(url, 'https://api.sarvam.ai/v2/systemone')
  assert.deepEqual(Object.keys(body), ['model', 'state', 'questions'])
  assert.equal(body.model, 'sarvam-prism')
  assert.equal(body.state.script.scenes.length, 4)
  for (const question of Object.values<any>(body.questions)) assert.deepEqual(Object.keys(question), ['type', 'instructions'])
  assert.deepEqual(checks[0], { name: 'Facts', ok: true, confidence: 0.99 })
  assert.equal(checks.length, 4)
  status = 429
  assert.deepEqual((await checkScript('x', { ...script(), language: 'en-IN' } as any, sarvam)).checks, [])
  assert.equal(sent.length, 2)
})

test('a confident problem goes back to the Director once', async () => {
  const sarvam = fake(yes(0.97), yes(0.03))
  const board = await plan(input, sarvam)
  assert.equal(board.title, 'Script 2')
  assert.match(sarvam.asked[1].user, /a fact or a sum in it is wrong/)
  assert.ok(board.checks!.every(({ ok }) => ok))
  const stubborn = fake(yes(0.97))
  const kept = await plan(input, stubborn)
  assert.equal(stubborn.asked.length, 2)
  assert.equal(kept.checks![0].ok, false)
})

test('an unsure answer changes nothing and is not shown as a pass', async () => {
  const sarvam = fake(yes(0.8, 0.4))
  const board = await plan(input, sarvam)
  assert.equal(sarvam.asked.length, 1)
  assert.deepEqual(board.checks!.map(({ ok }) => ok), [null, null, true, true])
  assert.equal(board.checks![0].confidence, 0.8)
})

test('a doubted script is used when the next one fails', async () => {
  const sarvam = fake(yes(0.97))
  const write = sarvam.chatJson
  sarvam.chatJson = async (x: any) => {
    if (sarvam.asked.length) throw new SarvamError('Sarvam credits have run out.', 402)
    return write(x)
  }
  assert.equal((await plan(input, sarvam)).title, 'Script 1')
})

test('a video never fails or waits because of Prism', async () => {
  for (const answer of [new Error('down'), new TypeError('bad'), undefined, {}, { facts: { noul: 'high' } }]) {
    const sarvam = fake(answer)
    const board = await plan(input, sarvam)
    assert.equal(board.checks, undefined)
    assert.equal(sarvam.asked.length, 1)
  }
  const slow = { decide: () => new Promise<any>(() => {}) }
  assert.deepEqual(await checkScript('x', { ...script(), language: 'en-IN' } as any, slow, 5), { checks: [], fix: '' })
  assert.equal((await plan(input, { chatJson: async () => script() })).checks, undefined)
})

test('a chosen look is kept, whatever the Director answers', async () => {
  for (const style of Object.keys(ART_STYLES)) {
    const sarvam = fake(yes(0))
    const reply: any = await handleApi('/api/plan', { ...input, style }, sarvam)
    assert.equal(reply.body.look.style, style)
    for (const other of Object.keys(ART_STYLES)) assert.equal(sarvam.asked[0].system.includes(`"${other}/`), other === style)
    const { style: _, ...colours } = reply.body.look
    assert.ok(Object.values(PALETTES[style as keyof typeof PALETTES]).some((x) => JSON.stringify(x) === JSON.stringify(colours)))
  }
})

test('an unknown look is refused before anything is called or counted', async () => {
  for (const style of ['oil', '', 'constructor', 7, null]) {
    const sarvam = fake(yes(0))
    assert.equal((await handleApi('/api/plan', { ...input, style }, sarvam)).status, 400)
    const counters = { ...memoryCounters(), take: async () => assert.fail('counted') as never }
    const reply = await handlePublic('/api/plan', { ...input, style }, { ip: '203.0.113.4' }, { sarvam, counters, secret: 's' })
    assert.equal(reply.status, 400)
    assert.equal(sarvam.asked.length, 0)
  }
})

test('sums are worked out by code, not believed', () => {
  assert.deepEqual(checkSums(['10 * 30 = 300', '₹100 × 365 = ₹36,500', '10000 * (1 + 10%) = 11,000', '100 / 3 = 33.33']).right.length, 4)
  assert.match(checkSums(['10 * 30 = 500']).wrong!, /10 \* 30 is 300/)
  assert.deepEqual(checkSums(['process.exit() = 1', 'many', 7, '2 + = 2']), { right: [] })
  assert.deepEqual(checkSums(undefined), { right: [] })
})

test('a script with a wrong sum is sent back with the right answer', async () => {
  const asked: string[] = []
  const board = await plan(
    { topic: 'x', language: 'en-IN' },
    { chatJson: async ({ user }: any) => (asked.push(user), { ...script(), sums: [asked.length > 1 ? '10 * 30 = 300' : '10 * 30 = 500'] }) },
  )
  assert.match(asked[1], /10 \* 30 is 300/)
  assert.deepEqual(board.sums, ['10 * 30 = 300'])
  assert.equal(board.checks![0].name, 'Sums, worked out again')
})
