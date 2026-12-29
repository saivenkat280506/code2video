/** Three other ways in: speak the topic (Dictate), photograph a page (Document AI Parse) and narrate in your own voice (instant cloning).
 *  No Node code here: api.ts imports it, and the Sarvam Harness page uses api.ts. */
import { constants, inflateSync } from 'node:zlib'
import { SarvamError } from './sarvam.ts'
import { voiceover, wavDuration } from './voice.ts'
import { isLanguage } from './languages.ts'
import type { Language, Word } from './types.ts'

type Call = (path: string, init: RequestInit, timeout?: number) => Promise<Response>
type Result = { status: number; body: any }
type Secret = string | Uint8Array

const json = (status: number, body: unknown): Result => ({ status, body })
const MB = 1024 * 1024
export const PAGE_BYTES = 3 * MB
/** What /api/plan accepts for a topic. */
const TOPIC_MAX = 1500
export const PAGE_PREFIX = 'Explain this page: '
const JOB_MINUTES = 10
const RATE = '24000'

export const isInputPath = (path: string) => path === '/api/dictate' || path === '/api/page'
/** The largest request body each path may send. Vercel itself stops at 4.5 MB. */
export function bodyLimit(path: string): number {
  if (path === '/api/page') return 4.3 * MB
  // 30 s of 48 kHz 16-bit mono WAV is about 3.84 MB as base64; 15 s is about 1.92 MB.
  if (path === '/api/dictate') return 4.2 * MB
  if (path === '/api/voice') return 2.1 * MB
  return 200 * 1024
}

function decode(value: unknown, max: number, name: string): Uint8Array<ArrayBuffer> {
  if (typeof value !== 'string' || !value) throw new Error(`${name} is missing.`)
  if (value.length > Math.ceil(max / 3) * 4) throw new Error(`${name} is too large.`)
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) throw new Error(`${name} is not valid base64.`)
  const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
  if (bytes.length > max) throw new Error(`${name} is too large.`)
  return bytes
}

/** The browser converts every recording to WAV, so its length can be checked here. */
function recording(audio: unknown, mime: unknown, min: number, max: number, name: string) {
  if (mime !== 'audio/wav') throw new Error(`${name} must be a WAV recording.`)
  // 48 kHz, 16-bit, mono is the most a second can weigh.
  const bytes = decode(audio, max * 96_000 + 1024, name)
  // Only the plain format that the page makes, and measured by its real size: a header can claim anything.
  const view = new DataView(bytes.buffer),
    word = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4)),
    rate = bytes.length > 44 ? view.getUint32(24, true) : 0
  const known =
    bytes.length > 44 && word(0) === 'RIFF' && word(8) === 'WAVE' && word(12) === 'fmt ' && view.getUint32(16, true) === 16 &&
    view.getUint16(20, true) === 1 && view.getUint16(22, true) === 1 && view.getUint16(34, true) === 16 && word(36) === 'data' &&
    rate >= 8000 && rate <= 48000 && view.getUint32(28, true) === rate * 2
  if (!known) throw new Error(`${name} must be a WAV recording.`)
  const seconds = (bytes.length - 44) / (rate * 2)
  if (!(seconds >= min && seconds <= max)) throw new Error(`${name} must be ${min} to ${max} seconds long.`)
  return new Blob([bytes], { type: 'audio/wav' })
}

// ---------- Your own voice ----------

/** The clip goes with each request as ref_audio. No voice is created or saved anywhere. */
export async function ownVoice(
  input: { text: string; language: Language },
  ref: any,
  sarvam: { call: Call; words: (x: any, timeout?: number, retry?: boolean) => Promise<Word[]> },
) {
  if (!ref || typeof ref !== 'object' || ref.consent !== true) throw new Error('ref needs your consent before your voice is used.')
  const clip = recording(ref.audio, ref.mime, 5, 15, 'ref audio')
  const speak = async () => {
    const form = new FormData()
    form.append('ref_audio', clip, 'reference.wav')
    form.append('text', input.text)
    form.append('language_code', input.language)
    form.append('output_audio_codec', 'wav')
    // One fixed rate, so the page can join the scenes.
    form.append('speech_sample_rate', RATE)
    const response = await sarvam.call('/voices/clone', { method: 'POST', body: form }, 15_000)
    const value: any = await response.json()
    const audio = value?.audio_b64 ?? value?.audio
    if (typeof audio !== 'string') throw new Error('Sarvam returned no audio.')
    return Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))
  }
  // The voice cloning beta can go on making sounds after the last word, or say something else. So we listen to it.
  const began = Date.now()
  // The public site has 60 seconds, so a second try only starts early.
  for (let attempt = 0; attempt < 2 && Date.now() - began < 15_000; attempt++) {
    let bytes = await speak()
    const heard = await sarvam.words({ wav: new Blob([bytes], { type: 'audio/wav' }), language: input.language }, 10_000, false).catch(() => [] as Word[])
    const { last, wrong } = lastWord(input.text, heard)
    if (heard.length && wrong > 0.5) continue
    const words = heard.slice(0, last + 1)
    if (last < heard.length - 1) bytes = cutWav(bytes, Math.min(words[last].end + 0.25, heard[last + 1].start))
    return voiceover(input, { speak: async () => ({ audios: [base64(bytes)] }), words: async () => words })
  }
  throw new Error('Your voice did not come out clearly. Record the sentence again in a quiet place.')
}

export const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
/** Letters and digits only, which is how a script is compared with what was heard. */
export const plain = (text: string) => [...text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')]

/** Which heard word ends the script: the one after which the letters heard so far are closest to the script's. `wrong` is how far they are then, and `whole` is how far everything heard is. */
export function lastWord(text: string, heard: Pick<Word, 'text'>[]) {
  const script = plain(text)
  // Edit distance, one heard letter per row, so every cut is judged in one pass.
  let row = script.map((_, i) => i + 1)
  let last = heard.length - 1,
    best = Infinity,
    count = 0
  heard.forEach((word, n) => {
    for (const letter of plain(word.text)) {
      let corner = count++,
        left = count
      row = row.map((up, i) => {
        const here = Math.min(up + 1, left + 1, corner + (script[i] === letter ? 0 : 1))
        corner = up
        return (left = here)
      })
    }
    const distance = row.at(-1) ?? 0
    if (distance < best) {
      best = distance
      last = n
    }
  })
  const part = (distance: number) => (script.length && heard.length ? distance / script.length : 0)
  return { last, wrong: part(best), whole: part(row.at(-1) ?? 0) }
}

/** The first `seconds` of a WAV file. */
export function cutWav(bytes: Uint8Array, seconds: number): Uint8Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 12,
    rate = 0,
    frame = 1
  while (at + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4)),
      size = view.getUint32(at + 4, true)
    if (id === 'fmt ') {
      rate = view.getUint32(at + 16, true)
      frame = view.getUint16(at + 20, true)
    }
    if (id === 'data') {
      const there = bytes.length - at - 8
      const keep = Math.min(size === 0 || size > there ? there : size, Math.floor((seconds * rate) / frame) * frame)
      const out = new Uint8Array(bytes.subarray(0, at + 8 + keep)),
        head = new DataView(out.buffer)
      head.setUint32(at + 4, keep, true)
      head.setUint32(4, out.length - 8, true)
      return out
    }
    at += 8 + size + (size % 2)
  }
  return new Uint8Array(bytes)
}

// ---------- Job tickets: the server only polls jobs it started ----------

const localSecret = crypto.getRandomValues(new Uint8Array(32))
const hmac = (secret: Secret) =>
  crypto.subtle.importKey(
    'raw',
    typeof secret === 'string' ? new TextEncoder().encode(secret) : new Uint8Array(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  )
const url64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const bytes64 = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const signed = (payload: string) => new TextEncoder().encode(`code2video-page-job.${payload}`)

async function signJob(id: string, secret: Secret, now: number) {
  const payload = url64(new TextEncoder().encode(JSON.stringify({ id, exp: now + JOB_MINUTES * 60_000 })))
  const mac = await crypto.subtle.sign('HMAC', await hmac(secret), signed(payload))
  return `${payload}.${url64(new Uint8Array(mac))}`
}
async function readJob(job: unknown, secret: Secret, now: number): Promise<string | null> {
  if (typeof job !== 'string' || job.length > 1000) return null
  const [payload, mac, extra] = job.split('.')
  if (!payload || !mac || extra !== undefined) return null
  try {
    if (!(await crypto.subtle.verify('HMAC', await hmac(secret), bytes64(mac), signed(payload)))) return null
    const data = JSON.parse(new TextDecoder().decode(bytes64(payload)))
    return typeof data.id === 'string' && data.exp > now ? data.id : null
  } catch {
    return null
  }
}

// ---------- The text of a page ----------

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }
export function plainText(markdown: string): string {
  return markdown
    .replace(/<\/(tr|p|li|caption|h[1-6])>|<br\s*\/?>/gi, '\n')
    .replace(/<\/?(table|thead|tbody|tfoot|tr|td|th|p|br|ul|ol|li|caption|h[1-6]|b|i|u|em|strong|sup|sub|span|div)\b[^>]*>/gi, ' ')
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (x) => ENTITIES[x])
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[ \t]*\|?[ \t:|-]*-{3}[ \t:|-]*$/gm, '')
    .replace(/^[ \t]*(#{1,6}|>|[-*+])[ \t]+/gm, '')
    .replace(/\*\*|__|`|(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, '')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
/** Cuts at the last sentence that fits, or failing that the last word. */
export function trimText(text: string, max: number): { text: string; trimmed: boolean } {
  if (text.length <= max) return { text, trimmed: false }
  const head = text.slice(0, max + 1)
  const end = [...head.matchAll(/[.!?।॥](?=\s)/g)].at(-1)
  const cut = end && end.index > max / 3 ? end.index + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max
  return { text: text.slice(0, cut).trim(), trimmed: true }
}

/** Running heads and page numbers say nothing about what the page is about. */
const FURNITURE = /^(header|footer|page-number|folio)$/
function firstPage(results: any) {
  const pages: any[] = results?.documents?.[0]?.pages ?? []
  const page = pages.find((p) => p?.page_num === 1)
  const blocks: any[] = Array.isArray(page?.blocks) ? page.blocks : []
  const text = blocks
    .filter((b) => typeof b?.text === 'string' && !FURNITURE.test(b.layout_tag))
    .sort((a, b) => a.reading_order - b.reading_order)
    .map((b) => b.text)
    .join('\n')
  return { text: plainText(text), pages: Number(results?.documents?.[0]?.page_count) || pages.length }
}

/** How many pages a PDF has. Newer files keep their page list inside compressed streams, so those are opened too. */
export function pdfPages(bytes: Uint8Array): number {
  const file = Buffer.from(bytes)
  const text = file.toString('latin1')
  const count = (part: string) => part.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0
  let pages = count(text)
  let room = 20 * MB
  const streams = /\/Type\s*\/ObjStm[\s\S]{0,300}?stream\r?\n/g
  for (let found = streams.exec(text); found && room > 0; found = streams.exec(text)) {
    const start = found.index + found[0].length,
      end = text.indexOf('endstream', start)
    try {
      const inside = inflateSync(file.subarray(start, end < 0 ? undefined : end), { maxOutputLength: Math.min(room, 5 * MB), finishFlush: constants.Z_SYNC_FLUSH })
      room -= inside.length
      pages += count(inside.toString('latin1'))
    } catch {
      return 0
    }
  }
  return pages
}

const TYPES: Record<string, { name: string; magic: number[] }> = {
  'image/jpeg': { name: 'page.jpg', magic: [0xff, 0xd8, 0xff] },
  'image/png': { name: 'page.png', magic: [0x89, 0x50, 0x4e, 0x47] },
  'application/pdf': { name: 'page.pdf', magic: [0x25, 0x50, 0x44, 0x46] },
}

// ---------- The two requests ----------

type Prepared = { kind: 'dictate' | 'start' | 'poll'; id?: string; run: () => Promise<Result> } | { refused: Result }

async function prepare(path: string, body: any, sarvam: { call: Call }, secret: Secret, now: number): Promise<Prepared> {
  try {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Request body must be a JSON object.')
    if (path === '/api/dictate') {
      const clip = recording(body.audio, body.mime, 0.3, 30, 'audio')
      return { kind: 'dictate', run: () => dictate(clip, sarvam) }
    }
    if (body.job !== undefined) {
      const id = await readJob(body.job, secret, now)
      if (!id) return { refused: json(403, { error: 'This page upload has expired. Choose the page again.' }) }
      return { kind: 'poll', id, run: () => poll(id, sarvam) }
    }
    const type = typeof body.mime === 'string' && Object.hasOwn(TYPES, body.mime) ? TYPES[body.mime] : undefined
    if (!type) throw new Error('file must be a JPG, PNG or PDF.')
    const bytes = decode(body.file, PAGE_BYTES, 'file')
    if (!type.magic.every((x, i) => bytes[i] === x)) throw new Error('file does not match its type.')
    // Only the first page is used, but Sarvam would read, and charge for, all of them.
    const pages = body.mime === 'application/pdf' ? pdfPages(bytes) : 1
    if (pages !== 1) throw new Error(pages ? `file has ${pages} pages. Save one page on its own, or take a photo of it.` : 'file could not be checked. Take a photo of the page instead.')
    if (body.language !== undefined && !isLanguage(body.language)) throw new Error('language is not supported.')
    return {
      kind: 'start',
      run: async () => {
        const form = new FormData()
        form.append('file', new Blob([bytes], { type: body.mime }), type.name)
        form.append('output_format', 'md')
        // Left out, Parse uses its Indic OCR, which suits an unknown page better than a wrong guess. Its Odia code is not documented here.
        if (body.language && body.language !== 'en-IN' && body.language !== 'od-IN') form.append('language', body.language)
        const response = await sarvam.call('/doc-ai/v1/job/parse', { method: 'POST', body: form }, 30_000)
        const id = ((await response.json()) as any)?.job_id
        if (typeof id !== 'string' || !id) throw new SarvamError('Sarvam did not start reading the page. Try again.')
        return json(200, { job: await signJob(id, secret, now) })
      },
    }
  } catch (error) {
    return { refused: json(400, { error: (error as Error).message }) }
  }
}

async function dictate(clip: Blob, sarvam: { call: Call }): Promise<Result> {
  const form = new FormData()
  form.append('file', clip, 'topic.wav')
  form.append('language_code', 'auto')
  form.append('mode', 'codemix')
  form.append('style', JSON.stringify({ preset: 'clean' }))
  const value: any = await (await sarvam.call('/v2/dictate', { method: 'POST', body: form }, 30_000)).json()
  const text = typeof value?.text === 'string' ? trimText(value.text.trim(), TOPIC_MAX).text : ''
  const language = value?.language_code === 'or-IN' ? 'od-IN' : value?.language_code
  return json(200, { text, ...(isLanguage(language) ? { language } : {}) })
}

async function poll(id: string, sarvam: { call: Call }): Promise<Result> {
  const path = `/doc-ai/v1/job/${encodeURIComponent(id)}`
  const state: any = await (await sarvam.call(`${path}/status`, { method: 'GET' }, 20_000)).json()
  const status = String(state?.status)
  if (status === 'failed' || status === 'rejected')
    return json(422, { error: 'Sarvam could not read this page. Try a clearer photo.' })
  if (status !== 'completed' && status !== 'partially_completed') return json(200, { status: 'running' })
  const page = firstPage(await (await sarvam.call(`${path}/results`, { method: 'GET' }, 20_000)).json())
  if (page.text.length < 3) return json(422, { error: 'No text was found on the first page.' })
  return json(200, { status: 'done', ...trimText(page.text, TOPIC_MAX - PAGE_PREFIX.length), pages: page.pages })
}

async function attempt(run: () => Promise<Result>): Promise<Result> {
  try {
    return await run()
  } catch (error) {
    if (!(error instanceof SarvamError)) {
      // The message could quote the recording or the page, so only its kind is logged.
      console.error('Unexpected failure:', (error as Error)?.name)
      return json(500, { error: 'Something went wrong on the server. Try again.' })
    }
    return json(500, { error: error.message })
  }
}

/** For the local server. */
export async function handleInputs(path: string, body: unknown, sarvam: any): Promise<Result> {
  const ready = await prepare(path, body, sarvam, localSecret, Date.now())
  return 'refused' in ready ? ready.refused : attempt(ready.run)
}

/** For the public site: the same, within daily limits. */
export async function publicInputs(
  path: string,
  body: unknown,
  options: { sarvam: any; counters: { take: Function; give: Function }; secret: Secret; now: number },
  reserve: (config: any) => Promise<{ refund: () => Promise<void> } | { response: Result }>,
): Promise<Result> {
  const ready = await prepare(path, body, options.sarvam, options.secret, options.now)
  if ('refused' in ready) return ready.refused
  const paused = 'This is paused right now. Type your topic instead.'
  if (ready.kind === 'poll') {
    try {
      if (!(await options.counters.take(`public:page:poll:${ready.id}`, 60, JOB_MINUTES * 60)))
        return json(429, { error: 'This page took too long. Choose it again.', limited: true })
    } catch {
      return json(503, { error: paused })
    }
    return attempt(ready.run)
  }
  const speaking = ready.kind === 'dictate'
  const quota = await reserve({
    prefix: speaking ? 'public:dictate' : 'public:page',
    visitorLimit: speaking ? 10 : 3,
    dailyLimit: speaking ? 200 : 30,
    totalLimit: speaking ? 2000 : 300,
    refused: speaking
      ? ['You have spoken 10 topics today. Type your topic instead.', "Today's free dictation is used up. Type your topic instead.", 'The free dictation of this site is used up. Type your topic instead.']
      : ['You have used 3 pages today. Type your topic instead.', "Today's free page reading is used up. Type your topic instead.", 'The free page reading of this site is used up. Type your topic instead.'],
    paused,
  })
  if ('response' in quota) return quota.response
  const result = await attempt(ready.run)
  if (result.status !== 200) await quota.refund()
  return result
}
