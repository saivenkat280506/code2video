import { describe, expect, it, vi } from 'vitest'
import { handleStudio, type StudioRequest } from '../src/studio-host.ts'

async function call(path: string, body: unknown, options: { owner?: boolean; key?: string; reply?: Response } = {}) {
  const fetch = vi.fn(async () => options.reply ?? new Response('{"translated_text":"ok"}'))
  const req: StudioRequest = {
    method: 'POST',
    url: `/studio/sarvam/${path}`,
    headers: { 'content-type': 'application/json' },
    async *[Symbol.asyncIterator]() { yield new TextEncoder().encode(JSON.stringify(body)) },
  }
  let text = ''
  const res = { statusCode: 0, setHeader: () => {}, end: (value: string) => { text = value } }
  await handleStudio(req, res, { owner: options.owner ?? true, apiKey: async () => options.key ?? 'test-key', fetch })
  return { status: res.statusCode, body: JSON.parse(text) as Record<string, string>, fetch }
}

const translation = { text: 'hello', source: 'en-IN', target: 'hi-IN' }

describe('Studio routes', () => {
  it('relays a translation with the key kept on the host', async () => {
    const reply = await call('translate', translation)
    expect(reply.status).toBe(200)
    expect(reply.fetch).toHaveBeenCalledWith('https://api.sarvam.ai/translate', expect.objectContaining({
      headers: { 'content-type': 'application/json', 'api-subscription-key': 'test-key' },
    }))
  })

  it('rejects non-owners, missing keys and bad input without calling out', async () => {
    for (const [reply, status] of [
      [await call('translate', translation, { owner: false }), 403],
      [await call('translate', translation, { key: '' }), 409],
      [await call('translate', { ...translation, text: 'x'.repeat(2001) }), 400],
      [await call('nope', {}), 404],
    ] as const) {
      expect(reply.status).toBe(status)
      expect(reply.fetch).not.toHaveBeenCalled()
    }
  })

  it('relays Code2Video calls for its own models only', async () => {
    const chat = { model: 'glm5.3-flash', system: 'Write a scene.', user: 'A bar chart.', max_tokens: 99_999, reasoning_effort: 'low' }
    const reply = await call('video/chat', chat)
    expect(reply.status).toBe(200)
    const [url, init] = reply.fetch.mock.calls[0] as unknown as [string, { body: string }]
    expect(url).toBe('https://api.sarvam.ai/v2/chat/completions')
    expect(JSON.parse(init.body)).toMatchObject({ model: 'glm5.3-flash', max_tokens: 8000, reasoning_effort: 'low' })
    for (const [path, body, status] of [
      ['video/chat', { ...chat, model: 'kimi-k3.1-pro' }, 400],
      ['video/speak', { model: 'bulbul:v4-flash', text: 'x'.repeat(601), language_code: 'en-IN', speaker: 'a' }, 400],
      ['video/other', chat, 404],
    ] as const) {
      const refused = await call(path, body)
      expect(refused.status).toBe(status)
      expect(refused.fetch).not.toHaveBeenCalled()
    }
  })

  it('reports upstream failures as a gateway error', async () => {
    const reply = await call('translate', translation, {
      reply: new Response('{"error":{"message":"bad key"}}', { status: 403 }),
    })
    expect(reply.status).toBe(502)
    expect(reply.body.message).toBe('Sarvam returned 403: bad key')
  })

  it('reads an oversized body to its end before refusing it, so the refusal reaches the browser', async () => {
    let read = 0
    const req: StudioRequest = {
      method: 'POST',
      url: '/studio/sarvam/translate',
      headers: { 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() {
        for (let index = 0; index < 24; index++) {
          read++
          yield new Uint8Array(1024 * 1024)
        }
      },
    }
    let text = ''
    const res = { statusCode: 0, setHeader: () => {}, end: (value: string) => { text = value } }
    const fetch = vi.fn()
    await handleStudio(req, res, { owner: true, apiKey: async () => 'test-key', fetch })
    expect(res.statusCode).toBe(413)
    expect(read).toBe(24)
    expect(text).toContain('too large')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses bodies that are not a JSON object', async () => {
    for (const body of [[1], 'text', null]) {
      const reply = await call('translate', body)
      expect(reply.status).toBe(400)
      expect(reply.fetch).not.toHaveBeenCalled()
    }
  })
})
