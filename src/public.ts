import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { handleApi, isVoice } from './api.ts'
import { scriptFrom } from './director.ts'
import { isInputPath, publicInputs } from './inputs.ts' // inputs hook
import { validateMessages } from './chat.ts'
import { isLanguage } from './languages.ts'
import { guess, type Tally } from './guesses.ts'
import type { Counters } from './limits.ts'
import { isArtStyle } from './looks.ts'
import { showcaseFrom, type ShowcaseRequest } from './showcase.ts'
import { spoken, type Design } from './simulate.ts'
import { startTalk, type Teacher } from './teacher.ts'
import {
  LESSON_AWAY,
  LESSON_EXPIRED,
  LESSON_PAUSED,
  LESSON_WRONG_VIDEO,
  lessonReply,
  lessonScript,
  openLessonTicket,
  sealLessonTicket,
  type LessonAgent,
  type LessonJob,
} from './lesson.ts'
import { adFrom, type AdLine, type AdRequest } from './ad.ts'
import { translationFrom } from './translate.ts'
import sampleDigests from './teach-sample-digests.json' with { type: 'json' }
import { direct, directFrom, DIRECT_PAUSED } from './direct.ts'
import { checkTeach, teachDigest, TEACH_MAX, TEACH_PAUSED, TEACH_WRONG_SCRIPT } from './teach.ts'
import type { Delivery, Language, Storyboard, TranslatedBoard } from './types.ts'

/** `guest`: the request came through the owner's private link (see isGuest). */
type Context = { ip?: string; origin?: string; host?: string; guest?: boolean }
type Options = {
  sarvam: unknown
  counters: Counters
  /** Where the answers of the listening game are counted. */
  tally?: Tally
  /** The voice agent of "Ask the teacher", where it is switched on. */
  teacher?: Teacher
  /** The Cowork agent of "Lesson pack", where it is switched on. */
  lesson?: LessonAgent
  secret: string | Buffer
  /** Where video tickets are signed when the lesson key, which signs lesson tickets, is another one. */
  videoSecret?: string | Buffer
  now?: () => number
  limits?: { visitor?: number; daily?: number; total?: number; guests?: number }
  teachLimits?: { visitor: number; daily: number; total: number }
  directLimits?: { visitor: number; daily: number; total: number }
}
const json = (status: number, body: unknown) => ({ status, body })
const expired = 'This video has expired. Create it again.'
const paused = 'Video making is paused right now. The samples below still play.'
type QuotaResult = { refund: () => Promise<void>; giveBack: () => Promise<void> } | { response: ReturnType<typeof json> }
function canonical(value: any): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`
  return JSON.stringify(value)
}
const digest = (value: unknown) => createHmac('sha256', 'code2video-ticket-hash').update(canonical(value)).digest('hex')
/** Everything an edit reads from a board. The ticket and the script check are left out. */
const boardDigest = ({ title, language, look, cast, scenes, sums }: any) =>
  digest({ title, language, look, cast, scenes, sums: sums ?? [] })
/** What /api/voice may be asked for: one narration, and how it is performed. */
const voiceDigest = (text: string, language: Language, delivery?: unknown) => digest({ text, language, ...(delivery === undefined ? {} : { delivery }) })
const voicesOf = ({ scenes, language }: { scenes: { narration: string; delivery?: Delivery[] }[]; language: Language }) =>
  scenes.map(({ narration, delivery }) => voiceDigest(narration, language, delivery))
/** What /api/delivery may be asked for: a script this site wrote, or translated. */
const scriptDigest = ({ title, language, scenes }: { title: string; language: Language; scenes: { narration: string }[] }) =>
  digest({ title, language, narrations: scenes.map(({ narration }) => narration) })
const EDITS = 4
/** How often one script can be given moods. */
const DELIVERIES = 4
const mac = (value: string, secret: string | Buffer) => createHmac('sha256', secret).update(value).digest()
const encode = (value: Buffer) => value.toString('base64url')
function dayAt(time: number) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(time)
}
function ipv6Prefix(ip: string) {
  const clean = ip
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .split('%')[0]
  if (!clean.includes(':')) return clean
  let address = clean
  const dotted = /(?:^|:)(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(address)
  if (dotted) {
    const octets = dotted.slice(1).map(Number)
    if (octets.every((x) => x <= 255)) {
      const tail = `${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`
      address = `${address.slice(0, dotted.index)}:${tail}`
    }
  }
  const halves = address.split('::')
  const left = halves[0] ? halves[0].split(':') : []
  const right = halves[1] ? halves[1].split(':') : []
  const groups = [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]
  if (groups.length === 8 && groups.slice(0, 5).every((x) => Number.parseInt(x || '0', 16) === 0) && Number.parseInt(groups[5], 16) === 0xffff) {
    const a = Number.parseInt(groups[6], 16), b = Number.parseInt(groups[7], 16)
    return `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`
  }
  return `${groups
    .slice(0, 4)
    .map((x) => x.padStart(4, '0'))
    .join(':')}::/64`
}
function sign(payload: object, secret: string | Buffer) {
  const packed = encode(Buffer.from(JSON.stringify(payload)))
  return `${packed}.${encode(mac(packed, secret))}`
}
function readTicket(ticket: unknown, secret: string | Buffer, now: number): any {
  if (typeof ticket !== 'string' || ticket.length > 10000) return null
  const [payload, signature, extra] = ticket.split('.')
  if (!payload || !signature || extra) return null
  try {
    const received = Buffer.from(signature, 'base64url')
    const expected = mac(payload, secret)
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString())
    if (
      typeof data.id !== 'string' ||
      !/^[a-f0-9]{32}$/.test(data.id) ||
      !Number.isFinite(data.exp) ||
      data.exp <= now ||
      !Array.isArray(data.voices) ||
      !Array.isArray(data.scenes) ||
      typeof data.art !== 'string'
    )
      return null
    return data
  } catch {
    return null
  }
}

/**
 * Changes scenes of a video this site wrote. The ticket proves the board, every ticket made from it keeps the
 * same `video`, and so one video gets EDITS edits however its tickets are used.
 */
async function publicEdit(body: any, options: Options, now: number) {
  const ticket = readTicket(body?.ticket, options.secret, now)
  if (!ticket) return json(401, { error: expired })
  if (typeof ticket.board !== 'string' || !body.board || typeof body.board !== 'object' || boardDigest(body.board) !== ticket.board)
    return json(403, { error: 'This request is not part of this video.' })
  const instruction = typeof body.instruction === 'string' ? body.instruction.replace(/\s+/g, ' ').trim() : body.instruction
  const request = { board: body.board, instruction }
  // A request that the next step would refuse outright costs nothing.
  if (typeof instruction !== 'string' || instruction.length < 3 || instruction.length > 300)
    return await handleApi('/api/edit', request, options.sarvam)
  const key = `public:video:${ticket.video}:edit`
  try {
    if (!(await options.counters.take(key, EDITS, 86400)))
      return json(429, { error: `You have asked for ${EDITS} changes to this video. Create a new video to go on.`, limited: true })
  } catch {
    return json(503, { error: paused })
  }
  const result = await handleApi('/api/edit', request, options.sarvam)
  await giveBack(key, result, options)
  if (result.status !== 200) return result
  const { board, changed } = result.body as { board: Storyboard; changed: number[] }
  const scenes = changed.map((number) => board.scenes[number - 1])
  // Good for the changed scenes only. The drawings stay, so it cannot ask for new ones.
  const next = sign(
    {
      id: randomBytes(16).toString('hex'),
      video: ticket.video,
      board: boardDigest(board),
      exp: now + 20 * 60 * 1000,
      script: scriptDigest(board),
      voices: voicesOf({ scenes, language: board.language }),
      scenes: scenes.map((scene) => digest({ scene, look: board.look, language: board.language })),
      props: ticket.props,
      art: '',
    },
    options.secret,
  )
  return json(200, { board, changed, ticket: next })
}

/** After a failure of ours. As with a video, only so often, because the calls before a failure were paid for. */
async function giveBack(key: string, result: { status: number; body: unknown }, { counters }: Options) {
  if (result.status < 500) return
  try {
    // A busy Sarvam made little or nothing, so that has a larger allowance of its own, as for a scene.
    const busy = /\((?:429|503)\)/.test(String((result.body as any)?.error))
    if (await counters.take(`${key}:${busy ? 'busy' : 'back'}`, busy ? 6 : 2, 86400)) await counters.give(key)
  } catch {}
}

/** Moods for a script this site wrote, for its version in the expressive voice. The new ticket is good for those voices only. */
async function publicDelivery(body: any, options: Options, now: number) {
  const ticket = readTicket(body?.ticket, options.secret, now)
  if (!ticket) return json(401, { error: expired })
  let script: ReturnType<typeof scriptFrom> | undefined
  try {
    script = scriptFrom(body)
  } catch {}
  // Nothing is counted for a request that the next step refuses outright.
  if (!script || !(options.sarvam as any)?.perform) return await handleApi('/api/delivery', { board: body.board }, options.sarvam)
  if (typeof ticket.script !== 'string' || scriptDigest(body.board) !== ticket.script)
    return json(403, { error: 'This request is not part of this video.' })
  const key = `public:video:${ticket.video ?? ticket.id}:delivery`
  try {
    if (!(await options.counters.take(key, DELIVERIES, 86400)))
      return json(429, { error: `You have made ${DELIVERIES} expressive versions of this video. Create a new video to go on.`, limited: true })
  } catch {
    return json(503, { error: paused })
  }
  const result = await handleApi('/api/delivery', { board: body.board }, options.sarvam)
  await giveBack(key, result, options)
  if (result.status !== 200) return result
  const { delivery } = result.body as { delivery: Delivery[][] }
  const next = sign(
    {
      id: randomBytes(16).toString('hex'),
      video: ticket.video ?? ticket.id,
      exp: now + 20 * 60 * 1000,
      voices: script.narrations.map((text, i) => voiceDigest(text.trim(), script.language, delivery[i])),
      scenes: [],
      props: [],
      art: '',
    },
    options.secret,
  )
  return json(200, { delivery, ticket: next })
}

/**
 * A lesson pack for a video this site wrote, made from its script. The ticket proves the script is that video's;
 * lesson packs are counted apart from videos, and a pack that could not start gives its use back.
 */
async function publicLesson(body: any, options: Options, now: number, context: Context, limits: { visitor: number; daily: number; total: number }) {
  const lesson = options.lesson
  if (!lesson) return json(503, { error: LESSON_AWAY })
  const ticket = readTicket(body?.ticket, options.secret, now) ?? (options.videoSecret ? readTicket(body?.ticket, options.videoSecret, now) : null)
  if (!ticket) return json(401, { error: expired })
  let script: ReturnType<typeof lessonScript>
  try {
    script = lessonScript(body)
  } catch (error) {
    return json(400, { error: error instanceof Error ? error.message : 'The script is not valid.' })
  }
  if (typeof ticket.script !== 'string' || digest({ title: script.title, language: script.language, narrations: script.narrations }) !== ticket.script)
    return json(403, { error: LESSON_WRONG_VIDEO })
  const quota = await reserveQuota(options, now, context, {
    prefix: 'public:lesson',
    visitorLimit: limits.visitor,
    dailyLimit: limits.daily,
    totalLimit: limits.total,
    refused: [
      `You have made ${limits.visitor === 1 ? '1 lesson pack' : `${limits.visitor} lesson packs`} today. Come back tomorrow, or watch the video again.`,
      "Today's free lesson packs are used up. Come back tomorrow.",
      'The free lesson packs of this site are used up. The samples have ready ones.',
    ],
    paused: LESSON_PAUSED,
  })
  if ('response' in quota) return quota.response
  let job: LessonJob | undefined
  try {
    job = await lesson.start(script)
  } catch {}
  let sealed: string | undefined
  if (job)
    try {
      sealed = sealLessonTicket(job, options.secret, now)
    } catch {}
  if (!sealed) {
    // Nothing was made, so the use goes back in full.
    await quota.giveBack()
    return json(503, { error: LESSON_AWAY })
  }
  return json(200, { ticket: sealed })
}

/** Checks only a script this site wrote or one of the bundled, finished samples. */
async function publicTeach(body: any, options: Options, now: number, context: Context) {
  let script: ReturnType<typeof scriptFrom>
  try {
    script = scriptFrom(body)
  } catch (error) {
    return json(400, { error: error instanceof Error ? error.message : 'The script is not valid.' })
  }
  const hash = teachDigest(script)
  const ticket = readTicket(body?.ticket, options.secret, now) ?? (options.videoSecret ? readTicket(body?.ticket, options.videoSecret, now) : null)
  const ours = typeof ticket?.script === 'string' && ticket.script === hash
  const sample = Object.values(sampleDigests).includes(hash)
  if (!ours && !sample) return json(403, { error: TEACH_WRONG_SCRIPT })
  if (typeof body?.answer !== 'string' || body.answer.trim().length < 15 || body.answer.length > TEACH_MAX.answer)
    return json(400, { error: 'Explain the video in 15 to 1,500 characters.' })
  const limits = options.teachLimits ?? { visitor: 10, daily: 150, total: 1000 }
  const quota = await reserveQuota(options, now, context, {
    prefix: 'public:teach',
    visitorLimit: limits.visitor,
    dailyLimit: limits.daily,
    totalLimit: limits.total,
    refused: [`You have checked ${limits.visitor} explanation${limits.visitor === 1 ? '' : 's'} today. Come back tomorrow.`, "Today's free explanation checks are used up. Come back tomorrow.", 'The free explanation checks of this site are used up.'],
    paused: TEACH_PAUSED,
  })
  if ('response' in quota) return quota.response
  const result = await checkTeach(body, options.sarvam as any)
  if (result.status >= 500) await quota.refund()
  return result
}

/** A sentence that changes a film of the home page. Counted apart from videos. */
async function publicDirect(body: any, options: Options, now: number, context: Context) {
  try {
    directFrom(body)
  } catch (error) {
    return json(400, { error: (error as Error).message })
  }
  const limits = options.directLimits ?? { visitor: 20, daily: 250, total: 1500 }
  const quota = await reserveQuota(options, now, context, {
    prefix: 'public:direct',
    visitorLimit: limits.visitor,
    dailyLimit: limits.daily,
    totalLimit: limits.total,
    refused: [`You have changed the film ${limits.visitor} times today. The ready changes still work.`, "Today's free changes by words are used up. The ready changes still work.", 'The free changes by words of this site are used up. The ready changes still work.'],
    paused: DIRECT_PAUSED,
  })
  if ('response' in quota) return quota.response
  const result = await direct(body, options.sarvam as any)
  if (result.status >= 500) await quota.refund()
  return result
}

/** How a lesson pack that was started is doing. The sealed ticket is the only proof needed. */
async function publicLessonStatus(body: any, options: Options, now: number) {
  const lesson = options.lesson
  if (!lesson) return json(503, { error: LESSON_AWAY })
  const ticket = openLessonTicket(body?.ticket, options.secret, now)
  if (!ticket) return json(401, { error: LESSON_EXPIRED })
  try {
    return lessonReply(await lesson.check({ sessionId: ticket.sessionId, responseId: ticket.responseId }))
  } catch {
    return json(503, { error: LESSON_AWAY })
  }
}

/** What a repair of a showcase is checked against: the request that made it, and what came out. */
const showcaseDigest = ({ topic, language }: ShowcaseRequest, spec: unknown) => digest({ topic, language, spec })
const REPAIRS = 2

/** The page drew a showcase and could not see the product. The ticket of that showcase pays for another try, a few times. */
async function publicRepair(body: any, request: ShowcaseRequest, options: Options, now: number) {
  const ticket = readTicket(body.ticket, options.secret, now)
  if (!ticket) return json(401, { error: expired })
  if (typeof ticket.showcase !== 'string' || showcaseDigest(request, body.previous) !== ticket.showcase)
    return json(403, { error: 'This request is not part of this video.' })
  const key = `public:video:${ticket.video}:showcase`
  try {
    if (!(await options.counters.take(key, REPAIRS, 1800)))
      return json(429, { error: 'This showcase has been repaired too many times. Describe the product again.', limited: true })
  } catch {
    return json(503, { error: paused })
  }
  const clean = { ...body }
  delete clean.ticket
  const result = await handleApi('/api/showcase', clean, options.sarvam)
  await giveBack(key, result, options)
  return result
}

/** Compares a code with the owner's, in the same time for every wrong one. Without a long enough code nobody is a guest. */
export function isGuest(given: string | null | undefined, code: string | undefined): boolean {
  if (!given || !code || code.length < 16) return false
  return timingSafeEqual(mac(given, 'guest'), mac(code, 'guest'))
}

async function reserveQuota(
  options: Options,
  now: number,
  context: Context,
  config: {
    prefix: string
    visitorLimit: number
    dailyLimit: number
    totalLimit: number
    /** What a visitor reads at their own limit, at the limit of the day, and at the limit for good (as for the day, if left out). */
    refused: [string, string, string?]
    paused: string
  },
): Promise<QuotaResult> {
  const day = dayAt(now)
  const visitor = context.ip ? ipv6Prefix(context.ip) : 'unknown'
  const visitorId = createHmac('sha256', options.secret).update(`${day}\0${visitor}`).digest('hex')
  const base = `${config.prefix}:${day}`
  const keys = [`${base}:visitor:${visitorId}`, `${base}:daily`, `${config.prefix}:total`]
  const caps = [config.visitorLimit, config.dailyLimit, config.totalLimit]
  const shifted = now + 19800000
  const nextMidnight = Math.floor(shifted / 86400000) * 86400000 + 86400000 - 19800000
  const dayTtl = Math.max(1, Math.ceil((nextMidnight - now) / 1000))
  const ttls = [dayTtl, dayTtl, 10 * 365 * 86400]
  const acquired: string[] = []
  try {
    for (let i = 0; i < keys.length; i++) {
      const ok = await options.counters.take(keys[i], caps[i], ttls[i])
      if (!ok) {
        await Promise.all(acquired.map((key) => options.counters.give(key)))
        return { response: json(429, { error: config.refused[i] ?? config.refused[1], limited: true }) }
      }
      acquired.push(keys[i])
    }
  } catch {
    await Promise.allSettled(acquired.map((key) => options.counters.give(key)))
    return { response: json(503, { error: config.paused }) }
  }
  return {
    /** Gives this use back when it cost nothing at all, however often that happens. */
    async giveBack() {
      await Promise.allSettled(acquired.map((key) => options.counters.give(key)))
    },
    /**
     * Gives this use back after a failure. Only a few times a day, because the calls before a failure were paid for:
     * without a limit, a request that always fails could spend the owner's credits for ever.
     */
    async refund() {
      try {
        if (!(await options.counters.take(`${base}:refund:${visitorId}`, 2, dayTtl))) return
        if (!(await options.counters.take(`${base}:refunds`, Math.max(5, Math.ceil(config.dailyLimit / 4)), dayTtl))) return
        await Promise.all(acquired.map((key) => options.counters.give(key)))
      } catch {}
    },
  }
}

export async function handlePublic(path: string, body: any, context: Context, options: Options) {
  if (context.origin) {
    try {
      if (!context.host || new URL(context.origin).host.toLowerCase() !== context.host.toLowerCase())
        return json(403, { error: 'Request host or origin is not allowed.' })
    } catch {
      return json(403, { error: 'Request host or origin is not allowed.' })
    }
  }
  const now = options.now?.() ?? Date.now()
  const limits = { visitor: 3, daily: 40, total: 300, guests: 25, ...options.limits }
  if (path === '/api/teach') return publicTeach(body, options, now, context)
  if (path === '/api/direct') return publicDirect(body, options, now, context)
  if (path === '/api/lesson') return publicLesson(body, options, now, context, { visitor: 2, daily: 40, total: 200, ...options.limits })
  if (path === '/api/lesson-status') return publicLessonStatus(body, options, now)
  if (isInputPath(path)) // inputs hook
    return publicInputs(path, body, { ...options, now }, (config) =>
      // One office is one visitor here, so guests only share a daily limit.
      reserveQuota(options, now, context, context.guest ? { ...config, prefix: `guest:${config.prefix}`, visitorLimit: config.dailyLimit } : config))
  if (path === '/api/guess') {
    if (!options.tally) return json(503, { error: 'Answers are not counted here.' })
    const visitor = createHmac('sha256', options.secret).update(`${dayAt(now)}\0guess\0${context.ip ? ipv6Prefix(context.ip) : 'unknown'}`).digest('hex')
    // Each clip counts once a day for a visitor. The daily limit keeps a script from filling the store.
    return guess(body, options.tally, async (clip) =>
      (await options.counters.take(`guess:${visitor}:${clip}`, 1, 86400)) && (await options.counters.take(`guess:${dayAt(now)}:daily`, 5000, 86400)))
  }
  if (path === '/api/teacher') {
    const talks = { visitor: 2, daily: 20, total: 80, guests: 10, ...options.limits }
    const quota = {
      prefix: 'public:talk',
      visitorLimit: talks.visitor,
      dailyLimit: talks.daily,
      totalLimit: talks.total,
      refused: [
        `You have talked with the teacher ${talks.visitor === 1 ? 'once' : `${talks.visitor} times`} today. Come back tomorrow. The film still works.`,
        'The teacher has no more talks for now. The film still works.',
      ] as [string, string],
      paused: 'The teacher is not available now. The film still works.',
    }
    return startTalk(body, options.teacher, async () => {
      // As with videos, a guest first uses the talks kept for the private link.
      if (context.guest) {
        const kept = await reserveQuota(options, now, context, { ...quota, prefix: 'guest:talk', visitorLimit: talks.guests, dailyLimit: talks.guests, totalLimit: talks.guests })
        if (!('response' in kept) || kept.response.status !== 429) return kept
      }
      return reserveQuota(options, now, context, quota)
    })
  }
  if (path === '/api/chat') {
    try {
      validateMessages(body?.messages)
    } catch {
      return await handleApi(path, body, options.sarvam)
    }
    const quota = await reserveQuota(options, now, context, {
      prefix: 'public:chat',
      visitorLimit: options.limits?.visitor ?? 20,
      dailyLimit: options.limits?.daily ?? 400,
      totalLimit: options.limits?.total ?? 3000,
      refused: [
        `You have sent ${options.limits?.visitor ?? 20} ${options.limits?.visitor === 1 ? 'message' : 'messages'} today. Come back tomorrow.`,
        "Today's free chat is used up. Come back tomorrow.",
        'The free chat of this site is used up.',
      ],
      paused: 'Chat is paused right now. Please try again later.',
    })
    if ('response' in quota) return quota.response
    const result = await handleApi(path, body, options.sarvam)
    if (result.status >= 500) await quota.refund()
    return result
  }
  const videoQuota = {
    prefix: 'public',
    visitorLimit: limits.visitor,
    dailyLimit: limits.daily,
    totalLimit: limits.total,
    refused: [
      `You have made ${limits.visitor} videos today. Come back tomorrow, or watch the samples below.`,
      "Today's free videos are used up. Come back tomorrow, or watch the samples below.",
      'The free videos of this site are used up. The samples below still play, and you can run your own copy from GitHub.',
    ] as [string, string, string],
    paused,
  }
  /** A guest first uses the videos kept for the private link, then the ones that everybody shares. */
  const reserveVideo = async () => {
    if (context.guest) {
      const kept = limits.guests
      const quota = await reserveQuota(options, now, context, { ...videoQuota, prefix: 'guest', visitorLimit: kept, dailyLimit: kept, totalLimit: kept })
      if (!('response' in quota) || quota.response.status !== 429) return quota
    }
    return reserveQuota(options, now, context, videoQuota)
  }
  // A video in another language counts as one video: its words are translated and its voice is recorded again.
  if (path === '/api/translate') {
    try {
      translationFrom(body)
    } catch {
      return await handleApi(path, body, options.sarvam)
    }
    const quota = await reserveVideo()
    if ('response' in quota) return quota.response
    const result = await handleApi(path, body, options.sarvam)
    if (result.status !== 200) {
      await quota.refund()
      return result
    }
    const board = result.body as TranslatedBoard
    // The scenes and drawings are the ones already made, so this ticket is good for voices only.
    const ticket = sign(
      {
        id: randomBytes(16).toString('hex'),
        exp: now + 20 * 60 * 1000,
        script: scriptDigest(board),
        voices: voicesOf(board),
        scenes: [],
        props: [],
        art: '',
      },
      options.secret,
    )
    return json(200, { ...board, ticket })
  }
  // A showcase, new or changed, counts as one video. Only the repair of one is free, and it needs its ticket.
  if (path === '/api/showcase') {
    let request: ShowcaseRequest
    try {
      request = showcaseFrom(body)
    } catch {
      return await handleApi(path, body, options.sarvam)
    }
    if (request.problems) return await publicRepair(body, request, options, now)
    const quota = await reserveVideo()
    if ('response' in quota) return quota.response
    const result = await handleApi(path, body, options.sarvam)
    if (result.status >= 500) await quota.refund()
    if (result.status !== 200) return result
    const { spec } = result.body as { spec: unknown }
    const id = randomBytes(16).toString('hex')
    const ticket = sign(
      { id, video: id, exp: now + 30 * 60 * 1000, voices: [], scenes: [], props: [], art: '', showcase: showcaseDigest(request, spec) },
      options.secret,
    )
    return json(200, { spec, ticket })
  }
  // An ad counts as one video. Its ticket is good for reading its own lines aloud, and for nothing else.
  if (path === '/api/showcase-ad') {
    let request: AdRequest
    try {
      request = adFrom(body)
    } catch {
      return await handleApi(path, body, options.sarvam)
    }
    const quota = await reserveVideo()
    if ('response' in quota) return quota.response
    const result = await handleApi(path, body, options.sarvam)
    if (result.status >= 500) await quota.refund()
    if (result.status !== 200) return result
    const { lines } = result.body as { lines: AdLine[] }
    const ticket = sign(
      {
        id: randomBytes(16).toString('hex'),
        exp: now + 30 * 60 * 1000,
        voices: lines.map(({ text }) => voiceDigest(text, request.language)),
        scenes: [],
        props: [],
        art: '',
      },
      options.secret,
    )
    return json(200, { lines, ticket })
  }
  // A simulation counts as one video. Its ticket is good for its own code, and for reading its own words aloud.
  if (path === '/api/simulate') {
    if (!body || typeof body !== 'object' || typeof body.topic !== 'string' || body.topic.trim().length < 3 || body.topic.length > 500 || !isLanguage(body.language))
      return await handleApi(path, body, options.sarvam)
    const quota = await reserveVideo()
    if ('response' in quota) return quota.response
    const result = await handleApi(path, body, options.sarvam)
    if (result.status >= 500) await quota.refund()
    if (result.status !== 200) return result
    const { design } = result.body as { design: Design }
    const ticket = sign(
      {
        id: randomBytes(16).toString('hex'),
        exp: now + 30 * 60 * 1000,
        voices: spoken(design).map((text) => voiceDigest(text, design.language)),
        scenes: [],
        simulation: digest(design),
        props: [],
        art: '',
      },
      options.secret,
    )
    return json(200, { design, ticket })
  }
  if (path === '/api/plan') {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      typeof body.topic !== 'string' ||
      body.topic.trim().length < 3 ||
      body.topic.length > 1500 ||
      !isLanguage(body.language) ||
      (body.style !== undefined && !isArtStyle(body.style)) ||
      (body.voice !== undefined && !isVoice(body.voice))
    )
      return await handleApi(path, body, options.sarvam)
    const quota = await reserveVideo()
    if ('response' in quota) return quota.response
    const result = await handleApi(path, body, options.sarvam)
    if (result.status >= 500) await quota.refund()
    if (result.status !== 200) return result
    const storyboard = result.body as Storyboard
    const id = randomBytes(16).toString('hex')
    const ticket = sign(
      {
        id,
        // What an edit is checked against, and what its limit is counted on.
        video: id,
        board: boardDigest(storyboard),
        exp: now + 20 * 60 * 1000,
        script: scriptDigest(storyboard),
        voices: voicesOf(storyboard),
        scenes: storyboard.scenes.map((scene) => digest({ scene, look: storyboard.look, language: storyboard.language })),
        props: storyboard.cast.map((prop) => digest(prop)),
        art: digest({ cast: storyboard.cast, look: storyboard.look }),
      },
      options.secret,
    )
    return json(200, { ...storyboard, ticket })
  }
  if (path === '/api/edit') return await publicEdit(body, options, now)
  if (path === '/api/delivery') return await publicDelivery(body, options, now)
  if (path !== '/api/voice' && path !== '/api/scene' && path !== '/api/art' && path !== '/api/simulate-code') return await handleApi(path, body, options.sarvam)
  const ticket = readTicket(body?.ticket, options.secret, now)
  if (!ticket) return json(401, { error: expired })
  let index = -1
  if (path === '/api/voice' && typeof body.text === 'string' && isLanguage(body.language))
    index = ticket.voices.indexOf(voiceDigest(body.text.trim(), body.language, body.delivery))
  if (path === '/api/scene' && body.scene && body.look && isLanguage(body.language))
    index = ticket.scenes.findIndex(
      (hash: string) => hash === digest({ scene: body.scene, look: body.look, language: body.language }),
    )
  if (path === '/api/simulate-code' && typeof ticket.simulation === 'string' && body.design !== undefined && digest(body.design) === ticket.simulation) index = 0
  if (path === '/api/art' && digest({ cast: body.cast, look: body.look }) === ticket.art) index = 0
  // The scene's cast is not part of its own hash, because a drawing that failed is left out. It may only be shorter.
  if (path === '/api/scene' && index >= 0) {
    const cast = Array.isArray(body.cast) ? body.cast : []
    if (!cast.every((prop: unknown) => ticket.props?.includes(digest(prop)))) index = -1
  }
  if (index < 0) return json(403, { error: 'This request is not part of this video.' })
  const key = `public:ticket:${ticket.id}:${path.slice(5)}:${index}`
  try {
    if (!(await options.counters.take(key, path === '/api/scene' || path === '/api/simulate-code' ? 3 : 2, 1800)))
      return json(429, { error: 'This step has been used too many times. Create the video again.', limited: true })
  } catch {
    return json(503, { error: paused })
  }
  const clean = { ...body }
  delete clean.ticket
  const result = await handleApi(path, clean, options.sarvam)
  // A request that was refused before any work was done keeps its use.
  if (result.status === 400)
    try {
      await options.counters.give(key)
    } catch {}
  // Sarvam was busy and made nothing, so the viewer keeps this use.
  // It is only given back so often, because part of the work may have been paid for.
  if (result.status === 500 && /\((?:429|503)\)/.test(String((result.body as any)?.error)))
    try {
      if (await options.counters.take(`${key}:busy`, 6, 1800)) await options.counters.give(key)
    } catch {}
  return result
}
