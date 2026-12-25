/** The listening game of the Voice Lab: which feeling people hear in a clip. Only counts are kept, one for each language, feeling and answer. */
import { MOOD_NAMES } from './delivery.ts'

export type Tally = { add(field: string): Promise<void>; all(): Promise<Record<string, number>> }
/** The languages of /lab/lab.json, by their short codes. */
export const GUESS_LANGUAGES = ['en', 'hi', 'te', 'ta', 'kn', 'ml', 'mr', 'gu', 'bn', 'pa', 'or']

const json = (status: number, body: unknown) => ({ status, body })
const isMood = (value: unknown) => (MOOD_NAMES as unknown[]).includes(value)
const FIELD = new RegExp(`^(${GUESS_LANGUAGES.join('|')}):(${MOOD_NAMES.join('|')}):(${MOOD_NAMES.join('|')})$`)

/** Leaves out anything in the store that is not a count of this game. */
function clean(counts: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(counts).filter(([field, n]) => FIELD.test(field) && Number.isSafeInteger(n) && n > 0))
}

/** Counts one answer and says how others heard the same clip. `first` answers false when this listener's answer was counted before. */
export async function guess(body: any, tally: Tally, first: (clip: string) => Promise<boolean>) {
  const { lang, mood, heard } = body && typeof body === 'object' ? body : ({} as any)
  if (!GUESS_LANGUAGES.includes(lang) || !isMood(mood) || !isMood(heard)) return json(400, { error: 'An answer needs a known language and two known feelings.' })
  const clip = `${lang}:${mood}`
  const counted = await first(clip)
  if (counted) await tally.add(`${clip}:${heard}`)
  const counts = clean(await tally.all())
  const all = MOOD_NAMES.reduce((sum, name) => sum + (counts[`${clip}:${name}`] ?? 0), 0)
  return json(200, { counted, all, right: counts[`${clip}:${mood}`] ?? 0 })
}

export const guesses = async (tally: Tally) => json(200, { counts: clean(await tally.all()) })
