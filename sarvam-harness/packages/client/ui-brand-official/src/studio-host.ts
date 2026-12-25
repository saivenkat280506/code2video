/** Request handling for the Studio API: validate a JSON body, call Sarvam, relay the result. */

/** Route prefix shared with the browser half. */
export const STUDIO_PATH = '/studio/sarvam'

const API = 'https://api.sarvam.ai'
const MAX_BODY = 20 * 1024 * 1024
const JOB_ID = /^[A-Za-z0-9_-]{1,100}$/u

/** The parts of an incoming request the handler reads. */
export interface StudioRequest extends AsyncIterable<Uint8Array> {
  method?: string | undefined
  url?: string | undefined
  headers: Record<string, string | string[] | undefined>
}

/** The parts of a server response the handler writes. */
export interface StudioResponse {
  statusCode: number
  setHeader(name: string, value: string): unknown
  end(body: string): unknown
}

/** Collaborators of one request. */
export interface StudioDeps {
  owner: boolean
  apiKey: () => Promise<string | undefined>
  fetch: typeof fetch
}

class Rejected extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

async function readJson(req: StudioRequest): Promise<Record<string, unknown>> {
  if (String(req.headers['content-type']).split(';', 1)[0]?.trim() !== 'application/json') {
    throw new Rejected(415, 'Send application/json.')
  }
  const chunks: Uint8Array[] = []
  let size = 0
  // An oversized body is read to its end without being kept: leaving the loop early would close the connection
  // before the refusal reaches the browser.
  for await (const chunk of req) {
    size += chunk.length
    if (size <= MAX_BODY) chunks.push(chunk)
  }
  if (size > MAX_BODY) throw new Rejected(413, 'The file is too large (about 14 MB at most).')
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch (_invalidJson) {
    // The refusal below covers every body that is not a JSON object.
  }
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>
  throw new Rejected(400, 'The request body is not a JSON object.')
}

function text(body: Record<string, unknown>, key: string, max = 200): string {
  const value = body[key]
  if (typeof value !== 'string' || value.trim() === '') throw new Rejected(400, `Missing "${key}".`)
  if (value.length > max) throw new Rejected(400, `"${key}" is longer than ${max} characters.`)
  return value
}

function fileForm(body: Record<string, unknown>): FormData {
  const bytes = Buffer.from(text(body, 'data', MAX_BODY), 'base64')
  const form = new FormData()
  form.set('file', new Blob([bytes], { type: typeof body['type'] === 'string' ? body['type'] : '' }), text(body, 'name'))
  return form
}

async function upstream(deps: StudioDeps, key: string, path: string, init: RequestInit = {}): Promise<unknown> {
  const response = await deps.fetch(`${API}${path}`, {
    ...init,
    headers: { ...init.headers as Record<string, string> | undefined, 'api-subscription-key': key },
    signal: AbortSignal.timeout(90_000),
  })
  const payload = await response.json().catch(() => undefined) as
    { error?: { message?: string }; detail?: string; title?: string } | undefined
  if (!response.ok) {
    const reason = payload?.error?.message ?? payload?.detail ?? payload?.title ?? response.statusText
    // An upstream auth failure must not read as this Host's own session expiring.
    throw new Rejected(502, `Sarvam returned ${response.status}: ${reason}`)
  }
  return payload
}

function json(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
}

/** Models the Code2Video page may use; the relay is not a general-purpose proxy. */
const VIDEO_CHAT = new Set(['sarvam-105b-conversations', 'glm5.3-flash'])
const VIDEO_VOICE = new Set(['bulbul:v4-flash', 'bulbul:v3'])

/** Code2Video's calls: `chat` writes scripts and scene code, `speak` narrates, `words` times the captions. */
function video(deps: StudioDeps, key: string, step: string, body: Record<string, unknown>): Promise<unknown> {
  if (step === 'chat') {
    const model = text(body, 'model')
    if (!VIDEO_CHAT.has(model)) throw new Rejected(400, 'This model is not available for Code2Video.')
    const effort = body['reasoning_effort']
    return upstream(deps, key, '/v2/chat/completions', json({
      model,
      messages: [
        { role: 'system', content: text(body, 'system', 20_000) },
        { role: 'user', content: text(body, 'user', 80_000) },
      ],
      max_tokens: Math.min(Number(body['max_tokens']) || 2000, 8000),
      ...effort === 'low' ? { reasoning_effort: effort } : {},
      response_format: { type: 'json_object' },
    }))
  }
  if (step === 'speak') {
    const model = text(body, 'model')
    if (!VIDEO_VOICE.has(model)) throw new Rejected(400, 'This voice is not available for Code2Video.')
    return upstream(deps, key, '/text-to-speech', json({
      model, text: text(body, 'text', 600), language_code: text(body, 'language_code'), speaker: text(body, 'speaker'),
    }))
  }
  if (step === 'words') {
    const form = fileForm(body)
    form.set('model', 'saaras:v4')
    form.set('mode', 'codemix')
    form.set('language_code', text(body, 'language_code'))
    form.set('timestamp_granularity', 'word')
    return upstream(deps, key, '/speech-to-text', { method: 'POST', body: form })
  }
  throw new Rejected(404, 'Unknown action.')
}

async function route(req: StudioRequest, deps: StudioDeps, key: string, action: string, id: string): Promise<unknown> {
  if (req.method === 'GET' && (action === 'job' || action === 'results')) {
    if (!JOB_ID.test(id)) throw new Rejected(400, 'Invalid job id.')
    return upstream(deps, key, `/doc-ai/v1/job/${id}/${action === 'job' ? 'status' : 'results'}`)
  }
  if (req.method !== 'POST') throw new Rejected(405, 'Method not allowed.')
  const body = await readJson(req)
  switch (action) {
    case 'tts':
      return upstream(deps, key, '/text-to-speech', json({
        model: 'bulbul:v3',
        text: text(body, 'text', 2500),
        language_code: text(body, 'language'),
        speaker: text(body, 'speaker'),
        pace: typeof body['pace'] === 'number' ? body['pace'] : 1,
        output_audio_codec: 'wav',
      }))
    case 'translate':
      return upstream(deps, key, '/translate', json({
        model: 'sarvam-translate:v1',
        input: text(body, 'text', 2000),
        source_language_code: text(body, 'source'),
        target_language_code: text(body, 'target'),
      }))
    case 'stt': {
      const form = fileForm(body)
      form.set('model', 'saaras:v4')
      form.set('mode', text(body, 'mode'))
      form.set('language_code', text(body, 'language'))
      return upstream(deps, key, '/speech-to-text', { method: 'POST', body: form })
    }
    case 'parse': {
      const form = fileForm(body)
      form.set('language', text(body, 'language'))
      form.set('output_format', 'json')
      return upstream(deps, key, '/doc-ai/v1/job/parse', { method: 'POST', body: form })
    }
    case 'video':
      return video(deps, key, id, body)
    default:
      throw new Rejected(404, 'Unknown action.')
  }
}

/**
 * Answer one Studio request.
 * @param req - incoming request under {@link STUDIO_PATH}.
 * @param res - response to complete.
 * @param deps - admission result, key lookup and fetch.
 */
export async function handleStudio(req: StudioRequest, res: StudioResponse, deps: StudioDeps): Promise<void> {
  const send = (status: number, body: unknown): void => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify(body))
  }
  try {
    if (!deps.owner) throw new Rejected(403, 'Owner access required.')
    const pathname = new URL(String(req.url), 'http://localhost').pathname
    const [action = '', id = ''] = pathname.slice(STUDIO_PATH.length + 1).split('/')
    const key = await deps.apiKey()
    if (!key) throw new Rejected(409, 'Add your Sarvam API key in Settings → Models (SARVAM_API_KEY).')
    send(200, await route(req, deps, key, action, id))
  } catch (error) {
    if (error instanceof Rejected) send(error.status, { message: error.message })
    else send(502, { message: 'Could not reach Sarvam. Check the connection and try again.' })
  }
}
