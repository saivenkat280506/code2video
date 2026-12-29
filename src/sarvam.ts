import { LANGUAGES } from './languages.ts'
import type { Language, Word } from './types.ts'

export class SarvamError extends Error {
  status?: number
  retryable: boolean
  constructor(message: string, status?: number, retryable = false) {
    super(message)
    this.name = 'SarvamError'
    this.status = status
    this.retryable = retryable
  }
}

type Options = {
  apiKey: string
  fetch?: typeof fetch
  delay?: (ms: number) => Promise<void>
  voice?: { model?: string; speakers?: Partial<Record<Language, string>> }
  /** The model id of the expressive voice. Without it there is no perform(). */
  expressive?: string
  /** Called when Sarvam says that the credits have run out. */
  onEmpty?: () => void
}
export function createSarvam(options: Options) {
  const fetcher = options.fetch ?? fetch
  const delay = options.delay ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)))
  async function call(path: string, init: RequestInit, timeout = 60_000, retry = true): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeout)
      try {
        const response = await fetcher(`https://api.sarvam.ai${path}`, {
          ...init,
          signal: controller.signal,
          headers: { 'api-subscription-key': options.apiKey, ...init.headers },
        })
        if (response.status === 402) {
          options.onEmpty?.()
          throw new SarvamError('Sarvam credits have run out.', 402)
        }
        if (response.status === 401 || response.status === 403)
          throw new SarvamError('The Sarvam key was refused.', response.status)
        // A busy service needs seconds, not milliseconds. The random part keeps a video's scenes from all returning at once.
        if ((response.status === 429 || response.status === 503) && retry && attempt < 3) {
          await delay(1000 * 2 ** attempt * (0.75 + Math.random() / 2))
          continue
        }
        if (!response.ok)
          throw new SarvamError(
            `Sarvam request failed (${response.status}).`,
            response.status,
            response.status === 429 || response.status === 503,
          )
        const body = await response.arrayBuffer()
        return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
      } catch (error) {
        if (error instanceof SarvamError) throw error
        // Repeating a call that is already too slow only makes the viewer wait longer.
        if (controller.signal.aborted) throw new SarvamError('Sarvam took too long to answer.', undefined, true)
        if (retry && attempt < 2) {
          await delay(250 * 2 ** attempt)
          continue
        }
        throw new SarvamError('Sarvam request failed after a network error.', undefined, true)
      } finally {
        clearTimeout(timer)
      }
    }
  }
  async function chatJson(input: {
    model: string
    system: string
    user: string
    schema?: unknown
    maxTokens: number
    reasoningEffort?: string
    timeout?: number
    retry?: boolean
  }): Promise<Record<string, unknown>> {
    const response = await completion(
      {
        model: input.model,
        messages: [
          { role: 'system', content: input.system },
          { role: 'user', content: input.user },
        ],
        max_tokens: input.maxTokens,
        reasoning_effort: input.reasoningEffort,
        response_format: { type: 'json_object' },
      },
      input.timeout ?? 20_000,
      input.retry ?? true,
    )
    let data: any
    try {
      data = await response.json()
    } catch {
      throw new SarvamError('Sarvam returned invalid JSON.', undefined, true)
    }
    const choice = data?.choices?.[0]
    const content = choice?.message?.content
    if (choice?.finish_reason === 'length' || typeof content !== 'string' || !content.trim())
      throw new SarvamError('Sarvam returned an incomplete response.', undefined, true)
    try {
      const clean = content.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '')
      const start = clean.indexOf('{'),
        end = clean.lastIndexOf('}')
      if (start < 0 || end < start) throw new Error()
      const parsed = JSON.parse(clean.slice(start, end + 1))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error()
      return parsed
    } catch {
      throw new SarvamError('Sarvam returned invalid JSON.', undefined, true)
    }
  }
  async function completion(body: Record<string, unknown>, timeout: number, retry = true) {
    return call(
      '/v2/chat/completions',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
      timeout,
      retry,
    )
  }
  async function chatText(input: {
    model: string
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
    maxTokens: number
  }): Promise<string> {
    const response = await completion({ model: input.model, messages: input.messages, max_tokens: input.maxTokens }, 25_000)
    let data: any
    try {
      data = await response.json()
    } catch {
      throw new SarvamError('Sarvam returned an invalid reply.', undefined, true)
    }
    const content = data?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim())
      throw new SarvamError('Sarvam returned an empty reply. Please try again.', undefined, true)
    return content.trim()
  }
  type Speech = { text: string; language: Language; /** In Hz. Left out, the model decides. */ rate?: number }
  async function say({ text, language, rate }: Speech, speaker: string, model: string, timeout?: number): Promise<{ audios: string[] }> {
    const response = await call(
      '/text-to-speech',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text,
          language_code: language,
          speaker,
          model,
          ...(rate ? { speech_sample_rate: rate, output_audio_codec: 'wav' } : {}),
        }),
      },
      timeout,
    )
    const value: any = await response.json()
    return { audios: Array.isArray(value?.audios) ? value.audios : [] }
  }
  const speak = (input: Speech, timeout?: number) =>
    say(input, options.voice?.speakers?.[input.language] ?? LANGUAGES[input.language].speaker, options.voice?.model ?? 'bulbul:v4-flash', timeout)
  const { expressive } = options
  /** Sarvam's latest TTS model, which acts out the tags in the text. */
  const perform = expressive && ((input: Speech, timeout?: number) => say(input, LANGUAGES[input.language].performer, expressive, timeout))
  async function words(input: { wav: Blob; language: Language }, timeout = 20_000, retry = true): Promise<Word[]> {
    const form = new FormData()
    form.append('file', input.wav, 'voice.wav')
    form.append('model', 'saaras:v4')
    form.append('mode', 'codemix')
    form.append('language_code', input.language)
    form.append('timestamp_granularity', 'word')
    const response = await call('/speech-to-text', { method: 'POST', body: form }, timeout, retry)
    const value: any = await response.json()
    return Array.isArray(value?.words) ? value.words : []
  }
  async function translate(input: { text: string; from: Language; to: Language; model: 'mayura:v1' | 'sarvam-translate:v1' }): Promise<string> {
    const response = await call(
      '/translate',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          input: input.text,
          source_language_code: input.from,
          target_language_code: input.to,
          model: input.model,
          // Sarvam Translate knows only the formal way of speaking.
          mode: input.model === 'mayura:v1' ? 'classic-colloquial' : 'formal',
          numerals_format: 'international',
          // Words that people say in English are still written in the letters of the language.
          ...(input.model === 'mayura:v1' && input.to !== 'en-IN' ? { output_script: 'fully-native' } : {}),
        }),
      },
      12_000,
    )
    const value: any = await response.json().catch(() => null)
    return typeof value?.translated_text === 'string' ? value.translated_text.trim() : ''
  }
  /** Sarvam Prism's answers to typed questions about `state`. One try only: callers go on without it. */
  async function decide(input: { state: unknown; questions: Record<string, unknown>; timeout: number }): Promise<Record<string, any>> {
    const response = await call(
      '/v2/systemone',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'sarvam-prism', state: input.state, questions: input.questions }),
      },
      input.timeout,
      false,
    )
    const value: any = await response.json()
    return value?.answers ?? {}
  }
  return { call, chatJson, chatText, speak, words, translate, decide, ...(perform ? { perform } : {}) }
}
