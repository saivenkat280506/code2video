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
type Translator = {
  translate: (x: { text: string; from: Language; to: Language; model: Model }) => Promise<string>
  chatJson?: (x: any) => Promise<Record<string, unknown>>
}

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

/** English words left in English letters. Capitals such as UPI are meant to be. */
const leftOver = (text: string, to: Language) => (to === 'en-IN' ? [] : (text.match(/(?<!\p{L})[A-Za-z]*[a-z][A-Za-z]*(?!\p{L})/gu) ?? []))

/**
 * Sarvam 105B reads the whole draft at once, which a translator of single lines cannot do, and makes it sound like
 * one person talking. A line is only taken when it is no worse than the draft, so this step can fail without harm.
 */
async function polish(pairs: { source: string; draft: string; spoken: boolean }[], from: Language, to: Language, chatJson: NonNullable<Translator['chatJson']>) {
  let lines = pairs.map(({ draft }) => draft)
  const cost = (i: number, text: string) => faults(pairs[i].source, text, from, to, pairs[i].spoken) * 10 + leftOver(text, to).length
  const { name, style } = LANGUAGES[to]
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = [...new Set(lines.flatMap((line) => leftOver(line, to)))].slice(0, 20)
    if (attempt && !left.length) break
    const reply = await chatJson({
      model: 'sarvam-105b-conversations',
      maxTokens: 3000,
      system: `You edit the script of a short video. You get its original lines and a draft translation into ${name}. Rewrite each draft line so that it says exactly what the original line says, sounds the way people talk every day, and is easy to follow when heard once. ${style}
- Write only in that script. Everyday English words are written in that script too; only capitals such as UPI stay.
- Keep every number of the original, in digits such as 36,500.
- Lines marked "label" are 1 to 5 words on the screen: keep them as short as the draft.
Reply with only JSON: {"lines": [str]}, one line for each line you get, in the same order.`,
      user: JSON.stringify({
        lines: pairs.map(({ source, spoken }, i) => ({ kind: spoken ? 'spoken' : 'label', original: source, draft: lines[i] })),
        ...(left.length ? { still_in_english_letters: left } : {}),
      }),
    })
    const edited = Array.isArray(reply.lines) && reply.lines.length === pairs.length ? reply.lines : []
    lines = lines.map((line, i) => {
      const next = typeof edited[i] === 'string' ? plainDigits(edited[i]).replace(/\s+/g, ' ').trim() : ''
      const fits = pairs[i].spoken || next.length <= Math.max(28, line.length * 1.6)
      return next && fits && cost(i, next) <= cost(i, line) ? next : line
    })
  }
  return lines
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
    if (!sarvam.chatJson) return
    const all = [...done].map(([source, draft]) => ({ source, draft, spoken: narrations.includes(source) }))
    const lines = await polish(all, from, target, sarvam.chatJson).catch(() => undefined)
    lines?.forEach((line, i) => done.set(all[i].source, line))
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
