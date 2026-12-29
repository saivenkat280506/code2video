import { createHmac } from 'node:crypto'
import { createSarvam } from '../src/sarvam.ts'
import { guesses } from '../src/guesses.ts'
import { CREDITS_OUT, creditsGone, hasCredits, markEmpty, memoryNote } from '../src/credits.ts'
import { createCounters, createNote, createTally, memoryCounters, memoryTally } from '../src/limits.ts'
import { handlePublic, isGuest } from '../src/public.ts'
import { TEACHES, createTeacher } from '../src/teacher.ts'
import { LESSON_AWAY, createLessonAgent } from '../src/lesson.ts'
import { bodyLimit } from '../src/inputs.ts' // inputs hook
import { TEACH_PAUSED } from '../src/teach.ts'
import { DIRECT_PAUSED } from '../src/direct.ts'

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
const previewNote = previewCounters && memoryNote()

const teacherHere = () => createTeacher({ key: process.env.SARVAM_AGENT_KEY, agent: process.env.SARVAM_AGENT })
const lessonKey = () => process.env.SARVAM_LESSON_KEY?.trim() || process.env.SARVAM_API_KEY?.trim()
const lessonHere = () => createLessonAgent({ key: lessonKey(), agent: process.env.SARVAM_LESSON_AGENT })

function tallyHere() {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? createTally({ url, token }) : previewTally
}

/** What to say when the credits are gone, where something ready still works beside it. */
const OUT: Record<string, string> = { '/api/direct': DIRECT_PAUSED, '/api/teach': TEACH_PAUSED }

function noteHere() {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN
  return url && token ? createNote({ url, token }) : previewNote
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
  const ready = !!process.env.SARVAM_API_KEY && !!(store || previewCounters)
  const note = ready ? noteHere() : undefined
  const empty = !!note && (await creditsGone(note, () => hasCredits(createSarvam({ apiKey: process.env.SARVAM_API_KEY! }))))
  const making = ready && !empty
  return reply(200, {
    making,
    ...(empty ? { paused: 'credits' } : {}),
    chat: making && !!process.env.CHATS_PER_VISITOR && !!process.env.CHATS_PER_DAY && !!process.env.CHATS_TOTAL,
    ...(making && process.env.SARVAM_EXPRESSIVE_MODEL ? { expressive: true } : {}),
    ...(making && guestIn(request) ? { guest: true } : {}),
    // The teacher has a key of its own, but the same account pays for it.
    ...((store || previewCounters) && !empty && teacherHere() ? { teacher: TEACHES } : {}),
    ...((store || previewCounters) && lessonHere() ? { lesson: true } : {}),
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
  const teacher = path === '/api/teacher' ? teacherHere() : undefined
  if (path === '/api/teacher' && (!teacher || !counters)) return reply(503, { error: 'The teacher is not available now. The film still works.' })
  const isLesson = path === '/api/lesson' || path === '/api/lesson-status'
  const isTeach = path === '/api/teach'
  if (isTeach && (!apiKey || !counters)) return reply(503, { error: TEACH_PAUSED })
  if (path === '/api/direct' && (!apiKey || !counters)) return reply(503, { error: DIRECT_PAUSED })
  const lesson = isLesson ? lessonHere() : undefined
  if (isLesson && (!lesson || !counters)) return reply(503, { error: LESSON_AWAY })
  // The teacher and the lesson pack have keys of their own, and work without the other one.
  const secretKey = teacher ? process.env.SARVAM_AGENT_KEY : isLesson ? lessonKey() : apiKey
  if (!secretKey || !counters)
    return reply(503, { error: isLesson ? LESSON_AWAY : isTeach ? TEACH_PAUSED : 'Video making is not switched on yet. The samples below still play.' })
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
  const talkLimits = {
    visitor: positive('TALKS_PER_VISITOR', 2),
    daily: positive('TALKS_PER_DAY', 20),
    total: positive('TALKS_TOTAL', 80),
    guests: positive('GUEST_TALKS', 10),
  }
  const lessonLimits = {
    visitor: positive('LESSONS_PER_VISITOR', 2),
    daily: positive('LESSONS_PER_DAY', 40),
    total: positive('LESSONS_TOTAL', 200),
  }
  const teachLimits = {
    visitor: positive('TEACH_PER_VISITOR', 10),
    daily: positive('TEACH_PER_DAY', 150),
    total: positive('TEACH_TOTAL', 1000),
  }
  const directLimits = {
    visitor: positive('DIRECT_PER_VISITOR', 20),
    daily: positive('DIRECT_PER_DAY', 250),
    total: positive('DIRECT_TOTAL', 1500),
  }
  let empty = false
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
        sarvam: apiKey ? createSarvam({ apiKey, expressive: process.env.SARVAM_EXPRESSIVE_MODEL, onEmpty: () => void (empty = true) }) : undefined,
        teacher,
        lesson,
        counters,
        tally: tallyHere(),
        secret: createHmac('sha256', secretKey).update('code2video-public-ticket-v1').digest(),
        // A video's ticket is signed with the video key. When the lesson key is another one, lesson paths take both.
        ...(isLesson && apiKey && apiKey !== secretKey ? { videoSecret: createHmac('sha256', apiKey).update('code2video-public-ticket-v1').digest() } : {}),
        limits: teacher ? talkLimits : path === '/api/chat' ? chatLimits : isLesson ? lessonLimits : limits,
        ...(isTeach ? { teachLimits } : {}),
        directLimits,
      },
    )
    if (empty) {
      const note = noteHere()
      if (note) await markEmpty(note)
      // Something that was made all the same, such as a translation without its polish, is still given.
      if (result.status >= 500) return reply(503, { error: OUT[path] ?? CREDITS_OUT, paused: 'credits' })
    }
    return reply(result.status, result.body)
  } catch {
    if (isLesson) return reply(503, { error: LESSON_AWAY })
    if (path === '/api/direct') return reply(503, { error: DIRECT_PAUSED })
    if (teacher) return reply(503, { error: 'The teacher is not available now. The film still works.' })
    return reply(503, { error: 'Video making is paused right now. The samples below still play.' })
  }
}
