/** The expressive voice: performs a narration, listens to it, and gives way to the usual voice when it cannot. */
import { fitDelivery, tagged } from './delivery.ts'
import { base64, cutWav, lastWord, plain } from './inputs.ts'
import { SarvamError } from './sarvam.ts'
import { voiceover, wavDuration } from './voice.ts'
import type { Delivery, Language, Voiceover, Word } from './types.ts'
import { missed } from '../web/feel.js'

/** The longest text the model takes, tags included. */
const TEXT_MAX = 500
/** The public site stops at 60 seconds. */
const DEADLINE_MS = 45_000
/** The part of a script that may differ from what was heard. Saaras spells some words in its own way. */
const OFF = 0.4
/** Both voices use one rate, so the page can join their scenes. */
const RATE = 24000

type Audio = { audios: string[] }
type Sarvam = {
  perform?: (x: { text: string; language: Language; rate: number }, timeout: number) => Promise<Audio>
  speak: (x: { text: string; language: Language; rate: number }, timeout: number) => Promise<Audio>
  words: (x: { wav: Blob; language: Language }, timeout: number, retry: boolean) => Promise<Word[]>
}

/**
 * How far a recording is from its script (0 is the same), which words belong to the script, and where to cut what follows them.
 * It is lenient where Saaras writes differently from us: numbers as words, and English words in English letters.
 */
export function judge(text: string, heard: Word[], duration: number, endsInSound: boolean): { wrong: number; words: Word[]; cut?: number } {
  const script = plain(text).length
  if (!heard.length || !script) return { wrong: 0, words: heard }
  const { last, wrong, whole } = lastWord(text, heard)
  const count = (words: Word[]) => plain(words.map((word) => word.text).join('')).length
  const digits = plain(text).filter((letter) => /\p{N}/u.test(letter)).length
  const spelled = (text.match(/\p{N}[\p{N},.]*/gu) ?? []).reduce((sum, n) => sum + Math.min(30, 8 * plain(n).length), 0)
  // Numbers read as words make the recording longer than the script. Without that extra length nothing is forgiven but the digits.
  const numbers = Math.min(spelled, Math.max(0, count(heard) - script) + digits)
  const latin = (value: string) => value.match(/[a-z]/gi)?.length ?? 0
  const borrowed = latin(text) > script / 2 ? 0 : Math.min(script / 2, Math.max(0, latin(heard.map((word) => word.text).join('')) - latin(text)))
  const forgiven = Math.min(numbers + borrowed, Math.max(numbers, script * 0.6))
  const off = (distance: number) => Math.max(0, distance - forgiven / script)
  const final = text.split(/\s+/).findLast((word) => plain(word).length) ?? ''
  // The end is only certain when the whole script was heard, up to its last word. That word may also come earlier, before a
  // whisper that Saaras missed, and "36,500" is heard as several words. None of them may be lost.
  const certain = off(wrong) <= 0.15 && !/\p{N}/u.test(final) && lastWord(final, [heard[last]]).wrong <= 0.34
  const { end } = heard[last]
  const next = heard[last + 1]
  let cut: number | undefined
  if (certain && !endsInSound) {
    if (next) cut = Math.min(end + 0.25, next.start)
    else if (duration - end > 2.5) cut = end + 0.6
  }
  return {
    wrong: off(cut === undefined && !endsInSound ? whole : wrong),
    words: certain ? heard.slice(0, last + 1) : heard,
    ...(cut === undefined ? {} : { cut }),
  }
}

/** The sound of a 16-bit WAV with one channel. Undefined for any other kind. */
function samplesOf(bytes: Uint8Array): { samples: Float32Array; rate: number } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let rate = 0
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4))
    const size = view.getUint32(at + 4, true)
    if (id === 'fmt ') {
      if (view.getUint16(at + 10, true) !== 1 || view.getUint16(at + 22, true) !== 16) return
      rate = view.getUint32(at + 12, true)
    }
    if (id === 'data' && rate) {
      // Streamed files leave the size empty or too large.
      const end = size === 0 ? bytes.length : Math.min(bytes.length, at + 8 + size)
      const samples = new Float32Array((end - at - 8) >> 1)
      for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(at + 8 + i * 2, true) / 32768
      return { samples, rate }
    }
    at += 8 + size + (size % 2)
  }
}

/** Gives up on a job after `ms`, also when only the body of a reply is slow. */
function within<T>(job: () => Promise<T>, ms: number): Promise<T> {
  const late = () => new SarvamError('Sarvam took too long to answer.', undefined, true)
  if (ms <= 0) return Promise.reject(late())
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([job(), new Promise<never>((_, reject) => (timer = setTimeout(() => reject(late()), ms)))]).finally(() => clearTimeout(timer))
}

/**
 * `voice` says which voice is in the reply. It is 'usual' when the expressive one was refused, too slow or not there.
 * `again` is there when the first take missed its feeling and the second one is in the reply.
 */
export async function expressiveVoice(
  { text, language, delivery }: { text: string; language: Language; delivery: Delivery[] },
  sarvam: Sarvam,
  deadline = DEADLINE_MS,
): Promise<Voiceover & { voice: 'expressive' | 'usual'; again?: true }> {
  const ends = Date.now() + deadline
  const left = () => ends - Date.now()
  /** Seconds of the usual deadline, as a part of this one. */
  const seconds = (n: number) => (deadline * n) / 45
  const script = tagged(text, delivery)
  const endsInSound = script.endsWith(']') || /\]<\/[a-z]+>$/.test(script)
  const listen = (bytes: Uint8Array<ArrayBuffer>) => {
    const time = Math.min(seconds(10), left())
    return within(() => sarvam.words({ wav: new Blob([bytes], { type: 'audio/wav' }), language }, time, false), time).catch(() => [] as Word[])
  }
  const perform = async (time: number) => {
    const { audios } = await within(() => sarvam.perform!({ text: script, language, rate: RATE }, time), time)
    const bytes = Uint8Array.from(atob(audios[0] ?? ''), (c) => c.charCodeAt(0))
    const duration = wavDuration(bytes)
    if (duration < 0.2) throw new Error('Sarvam returned no audio.')
    // When nothing was heard, listening failed. That says nothing against the recording.
    const { wrong, words, cut } = judge(text, await listen(bytes), duration, endsInSound)
    const kept = cut === undefined ? bytes : cutWav(bytes, cut)
    const made = await voiceover({ text, language }, { speak: async () => ({ audios: [base64(kept)] }), words: async () => words })
    const heard = words.length ? samplesOf(kept) : undefined
    return { wrong, made, flat: heard ? missed(heard.samples, heard.rate, made.words, fitDelivery(text, delivery)) : 0 }
  }
  let again = false
  let best: Awaited<ReturnType<typeof perform>> | undefined
  if (sarvam.perform && script.length <= TEXT_MAX)
    try {
      // Time is kept for the usual voice.
      best = await perform(seconds(25))
      // A good answer comes in a second or two, so a second take is short and leaves time for the usual voice.
      // It is worth it for wrong words, and for a whisper or a shout that does not sound like one.
      if ((best.wrong > OFF || best.flat) && left() > seconds(30)) {
        const next = await perform(seconds(8))
        if (best.wrong > OFF ? next.wrong < best.wrong : next.wrong <= OFF && next.flat < best.flat) {
          again = best.wrong <= OFF
          best = next
        }
      }
    } catch (error) {
      // The status is enough to see that access has ended. The message is left out.
      console.error('Expressive voice failed:', (error as SarvamError)?.status ?? (error as Error)?.name)
    }
  // Wrong words are worse than a flat voice.
  if (best && best.wrong <= OFF) return { ...best.made, voice: 'expressive', ...(again ? { again: true as const } : {}) }
  const usual = {
    speak: () => within(() => sarvam.speak({ text, language, rate: RATE }, seconds(15)), left() - seconds(4)),
    words: ({ wav }: { wav: Blob }) => within(() => sarvam.words({ wav, language }, left(), false), left()),
  }
  return { ...(await voiceover({ text, language }, usual)), voice: 'usual' }
}
