/** How a narration is performed: one mood for each sentence and, now and then, a sound. Only pure functions here. */
import type { Delivery, Mood, Sound } from './types.ts'

/** The tag that starts each mood. A calm sentence has none. */
const MOODS: Record<Mood, string> = {
  calm: '', happy: 'happy', sad: 'sad', angry: 'angry', fear: 'fear', confused: 'confused', whisper: 'whisper', shout: 'shout',
}
const SOUNDS: Record<Sound, string> = { laugh: '[LAUGH]', cry: '[CRY]', sigh: '[SIGH]', cough: '[COUGH]' }
export const MOOD_NAMES = Object.keys(MOODS) as Mood[]
export const SOUND_NAMES = Object.keys(SOUNDS) as Sound[]
/** More sounds than this in one video are too many. */
const SOUNDS_MAX = 2

const isMood = (v: unknown): v is Mood => typeof v === 'string' && Object.hasOwn(MOODS, v)
const isSound = (v: unknown): v is Sound => typeof v === 'string' && Object.hasOwn(SOUNDS, v)

/** Short forms whose full stop ends no sentence: Dr. and Rs., as each language writes them. */
const SHORT_FORM = /(?:^|[\s("'“‘])(?:Dr|Mr|Mrs|Ms|Prof|Smt|St|Rs|vs|रु|डॉ|प्रो|రూ|డా|ரூ|டா|ರೂ|ಡಾ|രൂ|ഡോ|રૂ|ડૉ|ডা|ড|ਰੁ|ਡਾ|ଡା)$/u
/** A. P. J., but not the word I. */
const INITIAL = /(?:^|[\s("'“‘.])(?!I)[A-Z]$/
const goesOn = (before: string, mark: string, after: string) =>
  /^["'“‘(]*[a-z]/.test(after) ||
  // Three dots are a pause, unless a capital letter follows.
  (/^(?:\.{2,}|…+)$/.test(mark) && !/^["'“‘(]*[A-Z]/.test(after)) ||
  (mark === '.' && (SHORT_FORM.test(before) || INITIAL.test(before) || /^\s*\d{1,2}$/.test(before)))

/** The sentences of a narration, in any of the languages. The stop inside 3.5 has no space after it, so it ends nothing. */
export function sentences(text: string): string[] {
  const out: string[] = []
  let from = 0
  const add = (part: string) => {
    if (!part.trim()) return
    // A mark on its own belongs to the sentence before it.
    if (out.length && !/[\p{L}\p{N}]/u.test(part)) out[out.length - 1] += ` ${part.trim()}`
    else out.push(part.trim())
  }
  for (const found of text.matchAll(/[.!?…]+["'”’)»]*(?=\s|$)|[।॥]+["'”’)»]*/gu)) {
    const end = found.index + found[0].length
    const after = text.slice(end).trimStart()
    if (after && !/^[।॥]/.test(found[0]) && goesOn(text.slice(from, found.index), found[0], after)) continue
    add(text.slice(from, end))
    from = end
  }
  add(text.slice(from))
  return out
}

/** One entry for each sentence, whatever a model sent: unknown moods become calm, and the list is padded or cut. */
export function fitDelivery(narration: string, raw: unknown): Delivery[] {
  const list: any[] = Array.isArray(raw) ? raw : []
  return sentences(narration).map((_, i) => ({
    mood: isMood(list[i]?.mood) ? list[i].mood : 'calm',
    ...(isSound(list[i]?.sound) ? { sound: list[i].sound } : {}),
  }))
}

/** Keeps the first sounds of a video and drops the rest. `used` is how many its other scenes have. */
export function fewSounds(scenes: Delivery[][], used = 0): Delivery[][] {
  let left = SOUNDS_MAX - used
  return scenes.map((scene) => scene.map(({ mood, sound }) => (sound && left-- > 0 ? { mood, sound } : { mood })))
}

/** A delivery sent by a page. It throws where fitDelivery repairs, because only our own pages send it. */
export function deliveryFrom(raw: unknown): Delivery[] {
  const known = (x: any) => x && typeof x === 'object' && isMood(x.mood) && (x.sound === undefined || isSound(x.sound))
  if (!Array.isArray(raw) || !raw.length || raw.length > 60 || !raw.every(known)) throw new Error('delivery must be a list of known moods.')
  return raw.map(({ mood, sound }) => ({ mood, ...(sound ? { sound } : {}) }))
}

/** Takes tags out of a narration that a model wrote them into, so that captions do not show them. */
export const withoutTags = (text: string) =>
  text.replace(/<\/?[a-z]+>|\[\/?[A-Z]+\]/gi, ' ').replace(/\s+/g, ' ').replace(/ ([.,!?।])/g, '$1').trim()

/** Nothing in a narration can become a tag: every bracket that could start or end one goes, also when written as an entity. */
const harmless = (text: string) => text.replace(/&#?\w+;|[<>[\]＜＞［］]/g, ' ').replace(/\s+/g, ' ').trim()

/** The text the expressive voice performs. The tags come only from the two lists at the top. */
export function tagged(narration: string, delivery: Delivery[]): string {
  const fitted = fitDelivery(narration, delivery)
  return sentences(narration)
    .map((sentence, i) => {
      const { mood, sound } = fitted[i]
      const tag = MOODS[mood]
      // A mood fades by itself, but a calm sentence after it should start calm.
      const close = tag && fitted[i + 1]?.mood === 'calm' ? `</${tag}>` : ''
      return `${tag && `<${tag}>`}${harmless(sentence)}${sound ? ` ${SOUNDS[sound]}` : ''}${close}`
    })
    .join(' ')
}
