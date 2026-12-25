import { SarvamError } from './sarvam.ts'
import { LANGUAGES, LANGUAGE_CODES, LANGUAGE_ERROR, isLanguage } from './languages.ts'
import type { Language, TranslateRequest, TranslatedBoard } from './types.ts'

/** Longest texts, the same as the other steps take. Narration must still fit /api/voice after it is translated. */
const MAX = { title: 120, heading: 100, item: 100, narration: 600 }
/** Mayura takes 1,000 characters in one request. */
const REQUEST = 900
/** Few at a time, because Sarvam answers 429 when a whole script arrives at once. */
const AT_ONCE = 3
/** The public site has 60 seconds, and a refused visitor must still get the video back in that time. */
const DEADLINE_MS = 45_000

type Model = 'mayura:v1' | 'sarvam-translate:v1'
type Translator = { translate: (x: { text: string; from: Language; to: Language; model: Model }) => Promise<string> }

function field(value: unknown, max: number, name: string) {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (!text || text.length > max) throw new Error(`${name} must be 1-${max} characters.`)
  return text
}

/** Checks a request to translate, and keeps only its texts. */
export function translationFrom(body: any): TranslateRequest {
  const board = body?.board
  if (!board || typeof board !== 'object' || Array.isArray(board)) throw new Error('board must be an object.')
  if (!isLanguage(board.language)) throw new Error(LANGUAGE_ERROR)
  if (!isLanguage(body.target) || body.target === board.language)
    throw new Error(`target must be another language out of ${LANGUAGE_CODES.join(', ')}.`)
  if (!Array.isArray(board.scenes) || !board.scenes.length || board.scenes.length > 5) throw new Error('board must have 1 to 5 scenes.')
  return {
    target: body.target,
    board: {
      title: field(board.title, MAX.title, 'title'),
      language: board.language,
      scenes: board.scenes.map((scene: any) => {
        if (!Array.isArray(scene?.items) || scene.items.length > 4) throw new Error('scene items must be a list of at most four.')
        return {
          narration: field(scene.narration, MAX.narration, 'narration'),
          heading: field(scene.heading, MAX.heading, 'heading'),
          items: scene.items.map((item: unknown) => field(item, MAX.item, 'item')),
        }
      }),
    },
  }
}

/** Digits of every Indian script as 0-9. Each script keeps them at the same place in its block. */
const plainDigits = (text: string) =>
  text.replace(/\p{Nd}/gu, (d) => (d <= '9' ? d : String((d.codePointAt(0)! & 0x7f) - 0x66)))
const numbers = (text: string) => (plainDigits(text).match(/\d+(?:[,.]\d+)*/g) ?? []).map((n) => n.replaceAll(',', ''))
/** Such as 3,650 or UPI, which read the same in every language. */
const universal = (text: string) => /^[\p{N}\p{P}\p{S}\s]*(?:[A-Z]{2,5}[\p{N}\p{P}\p{S}\s]*)?$/u.test(text)

/** What is wrong with a translation: 0 is nothing, below 10 is untidy, and from 10 it cannot be used. */
export function faults(source: string, result: string, from: Language, to: Language, spoken: boolean): number {
  if (!result || result.length > (spoken ? MAX.narration : 200)) return 100
  let score = 0
  const has = new Set(numbers(result))
  if (numbers(source).some((n) => !has.has(n))) score += 4
  const { script, strangers } = LANGUAGES[to]
  // Capitals such as UPI stay as they are in every language.
  const words = to === 'en-IN' ? result : result.replace(/(?<!\p{L})[A-Z]{2,}(?!\p{L})/gu, '')
  const letters = words.match(/\p{L}|\p{M}/gu)?.length ?? 0
  const own = words.match(script)?.length ?? 0
  if (letters && own < letters * 0.5) {
    const latin = words.match(/[a-z]/gi)?.length ?? 0
    // Mayura keeps a few English words in English letters, as people write. On a label that is a reason to ask again. Any other script means that it was not translated.
    score += !spoken && to !== 'en-IN' && own + latin >= letters * 0.5 ? 2 : 20
  }
  if (spoken && !letters) score += 20
  const strange = strangers ? (result.match(strangers)?.length ?? 0) : 0
  if (strange) score += spoken && strange > 1 ? 20 : 2
  if (spoken && result === source) score += 20
  return score
}

async function inTurn<T>(jobs: (() => Promise<T>)[]): Promise<T[]> {
  const out: T[] = []
  let next = 0
  let failed = false
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      while (next < jobs.length && !failed) {
        const i = next++
        try {
          out[i] = await jobs[i]()
        } catch (error) {
          failed = true
          throw error
        }
      }
    }),
  )
  return out
}

/** Every text of a finished video in another language. The scenes themselves are not written again. */
export async function translateBoard({ board, target }: TranslateRequest, sarvam: Translator, deadline = DEADLINE_MS): Promise<TranslatedBoard> {
  const from = board.language
  const ends = Date.now() + deadline
  const late = () => new SarvamError('Sarvam took too long to translate. Try again.', undefined, true)
  /** Mayura sounds like people talk. Once it refuses this pair of languages, the other model does the rest. */
  let refused = false
  const ask = async (text: string, model: Model) => {
    if (Date.now() >= ends) throw late()
    return plainDigits(await sarvam.translate({ text, from, to: target, model }))
  }
  const first = async (text: string): Promise<{ result: string; model: Model }> => {
    if (!refused)
      try {
        return { result: await ask(text, 'mayura:v1'), model: 'mayura:v1' }
      } catch (error) {
        if (!(error instanceof SarvamError)) throw error
        if (error.status === 400 || error.status === 422) refused = true
        // A bad key, no credits or a rate limit is the same for both models.
        else if ([401, 402, 403, 429].includes(error.status ?? 0)) throw error
      }
    return { result: await ask(text, 'sarvam-translate:v1'), model: 'sarvam-translate:v1' }
  }
  const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
  /** The translation, or a second opinion from the other model when something is wrong with it. */
  const settle = async (text: string, spoken: boolean, had?: { result: string; model: Model }) => {
    const one = had ?? (await first(text))
    let best = tidy(one.result)
    let score = faults(text, best, from, target, spoken)
    if (score) {
      const other: Model = one.model === 'mayura:v1' ? 'sarvam-translate:v1' : 'mayura:v1'
      if (other !== 'mayura:v1' || !refused)
        try {
          const again = tidy(await ask(text, other))
          const second = faults(text, again, from, target, spoken)
          if (second < score) [best, score] = [again, second]
        } catch (error) {
          if (score >= 10) throw error
        }
    }
    if (score >= 10) throw new Error('The translation did not come out right. Try again, or choose another language.')
    return best
  }

  const done = new Map<string, string>()
  const narrations = [...new Set(board.scenes.map((scene) => scene.narration))]
  const short = [...new Set([board.title, ...board.scenes.flatMap((scene) => [scene.heading, ...scene.items])])].filter(
    (text) => !universal(text) && !narrations.includes(text),
  )
  // Headings and labels go together, one on each line, to save calls.
  const groups: string[][] = [[]]
  for (const text of short) {
    if ([...groups.at(-1)!, text].join('\n').length > REQUEST) groups.push([])
    groups.at(-1)!.push(text)
  }
  const work = async () => {
    const extra: (() => Promise<void>)[] = []
    await inTurn([
      ...narrations.map((text) => async () => void done.set(text, await settle(text, true))),
      ...groups.filter((group) => group.length).map((group) => async () => {
        const { result, model } = await first(group.join('\n'))
        const lines = result.trim().split(/\s*\n\s*/)
        const whole = lines.length === group.length
        group.forEach((text, i) => {
          const had = whole ? { result: lines[i], model } : undefined
          if (had && !faults(text, tidy(had.result), from, target, false)) done.set(text, tidy(had.result))
          else extra.push(async () => void done.set(text, await settle(text, false, had)))
        })
      }),
    ])
    await inTurn(extra)
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([work(), new Promise((_, reject) => (timer = setTimeout(() => reject(late()), deadline)))])
  } finally {
    clearTimeout(timer)
  }
  const said = (text: string) => done.get(text) ?? text
  return {
    title: said(board.title),
    language: target,
    scenes: board.scenes.map((scene) => ({
      narration: said(scene.narration),
      heading: said(scene.heading),
      items: scene.items.map(said),
    })),
  }
}
