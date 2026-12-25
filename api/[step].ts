import { createHmac } from 'node:crypto'
import { createSarvam } from '../src/sarvam.ts'
import { guesses } from '../src/guesses.ts'
import { createCounters, createTally, memoryCounters, memoryTally } from '../src/limits.ts'
import { handlePublic, isGuest } from '../src/public.ts'
import { bodyLimit } from '../src/inputs.ts' // inputs hook

export const maxDuration = 60
const headers = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers })
function positive(name: string, fallback: number) {
  const value = process.env[name]
  if (!value || !/^[1-9]\d*$/.test(value)) return fallback
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : fallback
}

/** Whether the request came with the code of the owner's private link. */
const guestIn = (request: Request) => isGuest(request.headers.get('x-guest-code'), process.env.GUEST_CODE)

/** Preview copies sit behind the owner's Vercel login, so counting inside one server is enough there. Never used on the public site. */
const previewCounters = process.env.VERCEL_ENV === 'preview' ? memoryCounters() : undefined
const previewTally = previewCounters && memoryTally()

function tallyHere() {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? createTally({ url, token }) : previewTally
}

/** Whether visitors can make videos and chat here, so that a page can say so before they try. */
export async function GET(request: Request) {
  const asked = new URL(request.url).pathname.split('/').filter(Boolean).at(-1)
  if (asked === 'guesses') {
    const tally = tallyHere()
    if (!tally) return reply(503, { error: 'Answers are not counted here.' })
    try {
      return reply(200, (await guesses(tally)).body)
    } catch {
      return reply(503, { error: 'The answers could not be loaded.' })
    }
  }
  if (asked !== 'status') return reply(405, { error: 'Use POST for API requests.' })
  const store = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN)
  const making = !!process.env.SARVAM_API_KEY && !!(store || previewCounters)
  return reply(200, {
    making,
    chat: making && !!process.env.CHATS_PER_VISITOR && !!process.env.CHATS_PER_DAY && !!process.env.CHATS_TOTAL,
    ...(making && process.env.SARVAM_EXPRESSIVE_MODEL ? { expressive: true } : {}),
    ...(making && guestIn(request) ? { guest: true } : {}),
  })
}

export async function POST(request: Request) {
  const last = new URL(request.url).pathname.split('/').filter(Boolean).at(-1) ?? ''
  const path = `/api/${last}`
  if (path === '/api/chat' && (!process.env.CHATS_PER_VISITOR || !process.env.CHATS_PER_DAY || !process.env.CHATS_TOTAL))
    return reply(503, { error: 'Chat is not switched on yet.' })
  const apiKey = process.env.SARVAM_API_KEY
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  const counters = url && token ? createCounters({ url, token }) : previewCounters
  if (!apiKey || !counters)
    return reply(503, { error: 'Video making is not switched on yet. The samples below still play.' })
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/json'))
    return reply(415, { error: 'Content-Type must be application/json.' })
  let bytes: Uint8Array[] = []
  let size = 0
  if (request.body) {
    const reader = request.body.getReader()
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > bodyLimit(path)) {
          await reader.cancel()
          return reply(413, { error: 'Request body is too large.' })
        }
        bytes.push(value)
      }
    } finally {
      reader.releaseLock()
    }
  }
  let body: unknown
  try {
    const all = new Uint8Array(size)
    let offset = 0
    for (const part of bytes) {
      all.set(part, offset)
      offset += part.byteLength
    }
    body = JSON.parse(new TextDecoder().decode(all))
  } catch {
    return reply(400, { error: 'Request body must be valid JSON.' })
  }
  const ip =
    request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip')?.trim() || undefined
  const limits = {
    visitor: positive('VIDEOS_PER_VISITOR', 3),
    daily: positive('VIDEOS_PER_DAY', 40),
    total: positive('VIDEOS_TOTAL', 300),
    guests: positive('GUEST_VIDEOS', 25),
  }
  const chatLimits = {
    visitor: positive('CHATS_PER_VISITOR', 20),
    daily: positive('CHATS_PER_DAY', 400),
    total: positive('CHATS_TOTAL', 3000),
  }
  try {
    const result = await handlePublic(
      path,
      body,
      {
        ip,
        origin: request.headers.get('origin') ?? undefined,
        host: request.headers.get('host') ?? undefined,
        guest: guestIn(request),
      },
      {
        sarvam: createSarvam({ apiKey, expressive: process.env.SARVAM_EXPRESSIVE_MODEL }),
        counters,
        tally: tallyHere(),
        secret: createHmac('sha256', apiKey).update('code2video-public-ticket-v1').digest(),
        limits: path === '/api/chat' ? chatLimits : limits,
      },
    )
    return reply(result.status, result.body)
  } catch {
    return reply(503, { error: 'Video making is paused right now. The samples below still play.' })
  }
}
