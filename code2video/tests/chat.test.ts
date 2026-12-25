import test from 'node:test'
import assert from 'node:assert/strict'
import { chat, validateMessages } from '../src/chat.ts'
import { handleApi } from '../src/api.ts'
import { handlePublic } from '../src/public.ts'
import { createSarvam } from '../src/sarvam.ts'

const messages = [{ role: 'user', content: 'Explain this' }]
const context = { ip: '203.0.113.7', host: 'example.test' }

test('chat validates count, order, roles, lengths, and total with people friendly messages', () => {
  assert.deepEqual(validateMessages(messages), messages)
  for (const value of [
    [],
    Array.from({ length: 13 }, () => ({ role: 'user', content: 'x' })),
    [{ role: 'assistant', content: 'x' }],
  ])
    assert.throws(
      () => validateMessages(value),
      (error) => error.message.startsWith('message'),
    )
  assert.throws(() => validateMessages([{ role: 'user', content: '' }]), /^Error: message/)
  assert.throws(() => validateMessages([{ role: 'user', content: 'x'.repeat(2001) }]), /^Error: message/)
  assert.throws(
    () =>
      validateMessages([
        { role: 'user', content: 'x'.repeat(2000) },
        { role: 'assistant', content: 'x'.repeat(6000) },
        { role: 'user', content: 'x'.repeat(2000) },
        { role: 'assistant', content: 'x'.repeat(6000) },
        { role: 'user', content: 'x'.repeat(2000) },
      ]),
    /^Error: message/,
  )
})

test('chat sends the system prompt and history in order and returns only a reply', async () => {
  let sent: any
  const result = await chat(
    {
      messages: [
        { role: 'user', content: 'హలో' },
        { role: 'assistant', content: 'హాయ్' },
        { role: 'user', content: 'వీడియోగా చెప్పు' },
      ],
    },
    {
      async chatText(input: any) {
        sent = input
        return 'సరే'
      },
    },
  )
  assert.deepEqual(result, { reply: 'సరే' })
  assert.equal(sent.model, 'sarvam-105b-conversations')
  assert.equal(sent.maxTokens, 900)
  assert.match(sent.messages[0].content, /student project/)
  assert.match(sent.messages[0].content, /cannot run code, open files, or browse/)
  assert.deepEqual(
    sent.messages.slice(1).map((x: any) => x.content),
    ['హలో', 'హాయ్', 'వీడియోగా చెప్పు'],
  )
})

test('text completion sends plain text, keeps length finish text, and trims it', async () => {
  let sent: any
  const sarvam = createSarvam({
    apiKey: 'secret-key',
    fetch: async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return new Response(JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: ' answer ' } }] }))
    },
  })
  assert.equal(await sarvam.chatText({ model: 'm', messages: [{ role: 'user', content: 'x' }], maxTokens: 900 }), 'answer')
  assert.equal(sent.response_format, undefined)
  assert.equal(sent.reasoning_effort, undefined)
})

test('empty text reply is retryable and API input errors are 400', async () => {
  const sarvam = createSarvam({
    apiKey: 'secret-key',
    fetch: async () => new Response(JSON.stringify({ choices: [{ message: { content: '  ' } }] })),
  })
  await assert.rejects(
    () => sarvam.chatText({ model: 'm', messages: [], maxTokens: 1 }),
    (error) => error.retryable,
  )
  const invalid = await handleApi('/api/chat', { messages: [{ role: 'assistant', content: 'x' }] }, {})
  assert.equal(invalid.status, 400)
  assert.match((invalid.body as any).error, /^message/)
})

test('chat quotas use separate keys from videos and return earlier reservations on refusal', async () => {
  const keys: string[] = []
  const returned: string[] = []
  let count = 0
  const result = await handlePublic('/api/chat', { messages }, context, {
    sarvam: {
      async chatText() {
        return 'ok'
      },
    },
    counters: {
      async take(key: string) {
        keys.push(key)
        count++
        return count < 3
      },
      async give(key: string) {
        returned.push(key)
      },
    },
    secret: 'secret-key',
  })
  assert.equal(result.status, 429)
  assert.equal((result.body as any).limited, true)
  assert.ok(keys.every((key) => key.startsWith('public:chat:')))
  assert.deepEqual(returned, keys.slice(0, 2))
})

test('chat visitor and shared daily limits return the requested 429 messages', async () => {
  const counts = new Map<string, number>()
  const counters = {
    async take(key: string, limit: number) {
      const next = (counts.get(key) ?? 0) + 1
      if (next > limit) return false
      counts.set(key, next)
      return true
    },
    async give(key: string) { counts.set(key, Math.max(0, (counts.get(key) ?? 0) - 1)) },
  }
  const options = {
    sarvam: { async chatText() { return 'ok' } },
    counters,
    secret: 'secret-key',
    limits: { visitor: 1, daily: 2, total: 10 },
  }
  await handlePublic('/api/chat', { messages }, context, options)
  const visitor = await handlePublic('/api/chat', { messages }, context, options)
  assert.equal((visitor.body as any).error, 'You have sent 20 messages today. Come back tomorrow, or run Sarvam Harness on your own computer.')
  await handlePublic('/api/chat', { messages }, { ...context, ip: '203.0.113.8' }, options)
  const daily = await handlePublic('/api/chat', { messages }, { ...context, ip: '203.0.113.9' }, options)
  assert.equal((daily.body as any).error, "Today's free chat is used up. Come back tomorrow, or run Sarvam Harness on your own computer.")
})

test('invalid chat is free, counter failure closes, 5xx refunds all, and replies hide keys', async () => {
  let takes = 0
  const counters = {
    async take() {
      takes++
      return true
    },
    async give() {},
  }
  const invalid = await handlePublic('/api/chat', { messages: [] }, context, {
    sarvam: {},
    counters,
    secret: 'secret-key',
  })
  assert.equal(invalid.status, 400)
  assert.equal(takes, 0)
  const failed = await handlePublic('/api/chat', { messages }, context, {
    sarvam: {},
    secret: 'secret-key',
    counters: {
      async take() {
        throw new Error('secret-key')
      },
      async give() {},
    },
  })
  assert.equal(failed.status, 503)
  assert.equal((failed.body as any).error, 'Chat is paused right now. Please try again later.')
  const taken: string[] = []
  const returned: string[] = []
  const upstream = await handlePublic('/api/chat', { messages }, context, {
    sarvam: {
      async chatText() {
        throw new TypeError('secret-key internal')
      },
    },
    counters: {
      async take(key: string) {
        taken.push(key)
        return true
      },
      async give(key: string) {
        returned.push(key)
      },
    },
    secret: 'secret-key',
  })
  assert.equal(upstream.status, 500)
  assert.deepEqual(returned, taken.filter((key) => !key.includes(':refund')))
  assert.doesNotMatch(JSON.stringify(upstream.body), /secret-key/)
})

test('chat and video quota namespaces remain independent', async () => {
  const keys: string[] = []
  const counters = {
    async take(key: string) {
      keys.push(key)
      return true
    },
    async give() {},
  }
  await handlePublic('/api/chat', { messages }, context, {
    sarvam: {
      async chatText() {
        return 'ok'
      },
    },
    counters,
    secret: 'secret-key',
  })
  await handlePublic('/api/plan', { topic: 'Explain a useful idea', language: 'en-IN' }, context, {
    sarvam: {
      async chatJson() {
        throw new Error('unused')
      },
    },
    counters,
    secret: 'secret-key',
  })
  assert.match(keys[0], /^public:chat:/)
  assert.match(keys[3], /^public:/)
})
