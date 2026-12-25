/**
 * Voice mode: hands-free listening with Saaras, speaking with Bulbul, and the settings both follow.
 *
 * One microphone stream stays open while voice mode is on. A level-based detector cuts it into
 * utterances (with a short lead-in so first syllables survive) and encodes each as 16 kHz WAV.
 * Listening pauses whenever Bulbul is speaking, so the harness never hears, and acts on, itself.
 */
import { useSyncExternalStore } from 'react'
import { studio, upload } from '../../../../packages/client/ui-brand-official/src/client/studio/api.ts'
import type { Pending } from './harness.ts'
import { track } from './usage.ts'

// ---------- Settings ----------

export interface VoiceSettings {
  /** Language you speak; `unknown` lets Saaras detect it. */
  language: string
  /** `native` keeps your words as spoken (code-mixed); `english` sends Saaras's English translation. */
  sendAs: 'native' | 'english'
  /** Read a short summary aloud when a turn finishes. */
  speakSummaries: boolean
  /** Bulbul speaker. */
  speaker: string
  /** Seconds to wait before a spoken message is sent, so a misheard one can be cancelled. */
  sendDelay: number
}

const DEFAULTS: VoiceSettings = { language: 'unknown', sendAs: 'native', speakSummaries: true, speaker: 'shubh', sendDelay: 3 }
const KEY = 'sarvam-voice'

function load(): VoiceSettings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULTS }
}

let settings = load()
const settingsListeners = new Set<() => void>()

export function setVoiceSettings(patch: Partial<VoiceSettings>) {
  settings = { ...settings, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* private window */ }
  for (const listener of settingsListeners) listener()
}

export function useVoiceSettings(): VoiceSettings {
  return useSyncExternalStore((listener) => {
    settingsListeners.add(listener)
    return () => { settingsListeners.delete(listener) }
  }, () => settings)
}

/** Languages Bulbul can speak. Saaras hears more (22); anything else is answered in English. */
export const SPOKEN_LANGUAGES = new Set(['en-IN', 'hi-IN', 'bn-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN'])

export const SPEAKERS = ['shubh', 'aditya', 'ritu', 'priya', 'neha', 'rahul', 'pooja', 'rohan', 'simran', 'kavya', 'amit', 'dev'] as const

// ---------- Speaking ----------

let player: HTMLAudioElement | undefined
let speakingNow = false
const speakingListeners = new Set<() => void>()
const setSpeaking = (value: boolean) => { speakingNow = value; for (const listener of speakingListeners) listener() }

export const isSpeaking = () => speakingNow
export function onSpeakingChange(listener: () => void) {
  speakingListeners.add(listener)
  return () => { speakingListeners.delete(listener) }
}
export function useSpeaking(): boolean { return useSyncExternalStore(onSpeakingChange, isSpeaking) }

/** Settles the current playback's promise; set while something is playing. */
let finishPlayback: (() => void) | undefined

/** Stop whatever Bulbul is saying; the interrupted `playWav` promise resolves. */
export function stopSpeaking() {
  const finish = finishPlayback
  finishPlayback = undefined
  if (player) { player.onended = player.onpause = null; player.pause() }
  player = undefined
  setSpeaking(false)
  finish?.()
}

/** Play one WAV, replacing anything already playing; resolves when it ends or is stopped. */
export function playWav(base64: string): Promise<void> {
  stopSpeaking()
  const audio = new Audio(`data:audio/wav;base64,${base64}`)
  player = audio
  setSpeaking(true)
  return new Promise((resolve) => {
    const done = () => {
      if (finishPlayback === done) finishPlayback = undefined
      if (player === audio) { player = undefined; setSpeaking(false) }
      resolve()
    }
    finishPlayback = done
    audio.onended = audio.onpause = done
    audio.play().catch(done)
  })
}

/** Speak text with Bulbul in `language` (translating from English first when needed). */
export async function say(text: string, language: string, speaker = settings.speaker): Promise<void> {
  const target = SPOKEN_LANGUAGES.has(language) ? language : 'en-IN'
  let words = text.trim().slice(0, 2000)
  if (!words) return
  if (target !== 'en-IN' && !scriptMatches(words, target)) {
    const reply = await studio<{ translated_text?: string }>('translate', { text: words, source: 'en-IN', target })
    track('Translate', words.length, 'chars')
    words = reply.translated_text?.trim() || words
  }
  const reply = await studio<{ audios?: string[] }>('tts', { text: words.slice(0, 2500), language: target, speaker, pace: 1.05 })
  if (!reply.audios?.[0]) throw new Error('No audio came back.')
  track('Text to speech', words.length, 'chars')
  await playWav(reply.audios[0])
}

const SCRIPT_OF: Record<string, RegExp> = {
  'hi-IN': /[ऀ-ॿ]/, 'mr-IN': /[ऀ-ॿ]/, 'bn-IN': /[ঀ-৿]/, 'pa-IN': /[਀-੿]/, 'gu-IN': /[઀-૿]/,
  'od-IN': /[଀-୿]/, 'ta-IN': /[஀-௿]/, 'te-IN': /[ఀ-౿]/, 'kn-IN': /[ಀ-೿]/, 'ml-IN': /[ഀ-ൿ]/,
}
/** Whether text is already written in the language's script (then it needs no translation). */
function scriptMatches(text: string, language: string) { return SCRIPT_OF[language]?.test(text) ?? false }

/** Markdown reduced to what a listener should hear. */
export function spokenText(markdown: string) {
  return markdown.replace(/```[\s\S]*?```/g, ' ').replace(/`([^`]*)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[#>*\-\s]+/gm, '').replace(/[*_~|]/g, '').replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

/** The first sentences of a reply, up to about `max` characters, cut on a sentence end. */
export function firstSentences(text: string, max = 500) {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '), cut.lastIndexOf('। '))
  return end > max / 3 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

// ---------- Hearing ----------

/** Transcribe one utterance with Saaras v4; `language` is the one Saaras heard (`en-IN` when it could not tell). */
export async function hear(clip: Blob, mode: 'codemix' | 'translate' | 'transcribe', language = settings.language): Promise<{ text: string; language: string }> {
  const reply = await studio<{ transcript?: string; language_code?: string | null }>('stt', { ...await upload(clip, 'voice.wav'), mode, language })
  track('Speech to text', 1, 'clips')
  return { text: (reply.transcript ?? '').trim(), language: reply.language_code ?? (language === 'unknown' ? 'en-IN' : language) }
}

export type ListenerState = 'off' | 'starting' | 'listening' | 'hearing' | 'paused'

const TARGET_RATE = 16_000
const FRAME = 2048
const MAX_SECONDS = 29
const SILENCE_MS = 1000
const MIN_SPEECH_MS = 400
const PREROLL_MS = 350

/**
 * Hands-free microphone: emits one WAV per utterance. Paused while Bulbul speaks or the caller is busy.
 */
export class Listener {
  state: ListenerState = 'off'
  private stream?: MediaStream
  private context?: AudioContext
  private node?: ScriptProcessorNode
  private source?: MediaStreamAudioSourceNode
  private paused = false
  private floor = 0.005
  private recording: Float32Array[] = []
  private preroll: Float32Array[] = []
  private voicedMs = 0
  private silentMs = 0
  private loudFrames = 0
  private unsubscribe?: () => void

  private startedAt = 0

  /** @param onUtterance - receives each utterance and the time (ms since epoch) its speech began. */
  constructor(
    private readonly onUtterance: (clip: Blob, startedAt: number) => void,
    private readonly onState: (state: ListenerState) => void,
  ) {}

  private set(state: ListenerState) { if (this.state !== state) { this.state = state; this.onState(state) } }

  async start() {
    if (this.state !== 'off') return
    this.set('starting')
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      })
    } catch (error) {
      this.set('off')
      throw new Error('The microphone is unavailable. Allow microphone access and try again.', { cause: error })
    }
    const context = this.context = new AudioContext()
    // Created after an await, so the browser may start it suspended.
    void context.resume().catch(() => {})
    this.source = context.createMediaStreamSource(this.stream)
    // ScriptProcessor keeps this to one file; it is deprecated but supported by Chromium and Electron.
    this.node = context.createScriptProcessor(FRAME, 1, 1)
    this.node.onaudioprocess = event => this.frame(event.inputBuffer.getChannelData(0), context.sampleRate)
    this.source.connect(this.node)
    this.node.connect(context.destination)
    this.unsubscribe = onSpeakingChange(() => this.sync())
    this.sync()
  }

  /** Hold listening (for example while transcribing or waiting to send); speech is dropped, not queued. */
  pause(paused: boolean) { this.paused = paused; this.sync() }

  private sync() {
    if (this.state === 'off' || this.state === 'starting' && !this.context) return
    const hold = this.paused || isSpeaking()
    if (hold) { this.reset(); this.set('paused') } else if (this.state === 'paused' || this.state === 'starting') this.set('listening')
  }

  private reset() { this.recording = []; this.voicedMs = 0; this.silentMs = 0; this.loudFrames = 0 }

  private frame(samples: Float32Array, rate: number) {
    if (this.state !== 'listening' && this.state !== 'hearing') return
    const copy = new Float32Array(samples)
    const ms = (copy.length / rate) * 1000
    let sum = 0
    for (const value of copy) sum += value * value
    const level = Math.sqrt(sum / copy.length)
    const threshold = Math.max(0.012, this.floor * 3.2)
    if (this.state === 'listening') {
      // The noise floor follows quiet rooms down quickly and loud ones up slowly.
      this.floor = level < this.floor ? this.floor * 0.9 + level * 0.1 : this.floor * 0.995 + level * 0.005
      this.preroll.push(copy)
      while (this.preroll.length * ms > PREROLL_MS) this.preroll.shift()
      this.loudFrames = level > threshold ? this.loudFrames + 1 : 0
      if (this.loudFrames >= 2) {
        this.recording = [...this.preroll]
        this.startedAt = Date.now() - this.preroll.length * ms
        this.preroll = []
        this.voicedMs = ms * 2
        this.silentMs = 0
        this.set('hearing')
      }
      return
    }
    this.recording.push(copy)
    if (level > threshold * 0.7) { this.voicedMs += ms; this.silentMs = 0 } else this.silentMs += ms
    const total = this.recording.length * ms
    if (this.silentMs >= SILENCE_MS || total >= MAX_SECONDS * 1000) {
      const frames = this.recording
      const voiced = this.voicedMs
      this.reset()
      this.set('listening')
      if (voiced >= MIN_SPEECH_MS) this.onUtterance(encodeWav(frames, rate), this.startedAt)
    }
  }

  stop() {
    this.unsubscribe?.()
    if (this.node) this.node.onaudioprocess = null
    this.source?.disconnect()
    this.node?.disconnect()
    for (const track of this.stream?.getTracks() ?? []) track.stop()
    void this.context?.close().catch(() => {})
    this.stream = this.context = this.node = this.source = undefined
    this.reset()
    this.preroll = []
    this.set('off')
  }
}

/** Mono frames at `rate` → 16 kHz 16-bit PCM WAV. */
function encodeWav(frames: Float32Array[], rate: number): Blob {
  const length = frames.reduce((sum, frame) => sum + frame.length, 0)
  const joined = new Float32Array(length)
  let offset = 0
  for (const frame of frames) { joined.set(frame, offset); offset += frame.length }
  const ratio = rate / TARGET_RATE
  const count = Math.floor(length / ratio)
  const buffer = new ArrayBuffer(44 + count * 2)
  const view = new DataView(buffer)
  const ascii = (at: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i)) }
  ascii(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); ascii(8, 'WAVE'); ascii(12, 'fmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true)
  view.setUint32(24, TARGET_RATE, true); view.setUint32(28, TARGET_RATE * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true)
  ascii(36, 'data'); view.setUint32(40, count * 2, true)
  for (let i = 0; i < count; i++) {
    // Average the source samples that fall in this output sample (a simple low-pass before decimating).
    const start = Math.floor(i * ratio), end = Math.min(length, Math.floor((i + 1) * ratio))
    let sum = 0
    for (let j = start; j < end; j++) sum += joined[j]!
    const value = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)))
    view.setInt16(44 + i * 2, value < 0 ? value * 0x8000 : value * 0x7fff, true)
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

// ---------- Understanding spoken answers ----------

const YES = [
  'yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'go ahead', 'go on', 'do it', 'allow', 'approve', 'approved', 'proceed', 'continue', 'carry on', 'fine', 'alright', 'all right', 'correct',
  'haan', 'han', 'haa', 'ha ji', 'haan ji', 'ji haan', 'ji', 'theek hai', 'thik hai', 'kar do', 'karo', 'chalo', 'chalega', 'bilkul', 'zaroor',
  'avunu', 'sare', 'aamaa', 'aama', 'seri', 'houdu', 'sari', 'hoy', 'hoi', 'athe', 'haa ji',
  'हाँ', 'हां', 'जी', 'ठीक है', 'कर दो', 'चलो', 'बिल्कुल', 'అవును', 'సరే', 'ஆமாம்', 'சரி', 'ಹೌದು', 'ಸರಿ', 'അതെ', 'ശരി', 'হ্যাঁ', 'হ্যা', 'ঠিক আছে', 'હા', 'ਹਾਂ', 'ହଁ', 'होय',
]
const NO = [
  'no', 'nope', 'nah', 'don\'t', 'do not', 'stop', 'cancel', 'reject', 'deny', 'wait', 'hold on', 'not now', 'never',
  'nahi', 'nahin', 'mat', 'mat karo', 'ruko', 'rukho', 'rehne do', 'band karo',
  'vaddu', 'kaadu', 'venda', 'vendam', 'illa', 'beda', 'alla', 'nako', 'naahi',
  'नहीं', 'ना', 'मत', 'रुको', 'వద్దు', 'కాదు', 'வேண்டாம்', 'இல்லை', 'ಬೇಡ', 'ಇಲ್ಲ', 'വേണ്ട', 'ഇല്ല', 'না', 'ના', 'ਨਹੀਂ', 'ନା', 'नको',
]

const normalise = (text: string) => ` ${text.toLowerCase().replace(/[.,!?;:"'’।]/g, ' ').replace(/\s+/g, ' ').trim()} `
/** Whole-word (or whole-phrase) match, with the word list normalised the same way as the transcript. */
const hasAny = (text: string, words: readonly string[]) => words.some(word => text.includes(normalise(word)))

/** Yes, no, or unclear (including when both are heard). Checks the raw transcript and, when given, its English translation. */
export function yesOrNo(...heard: string[]): 'yes' | 'no' | undefined {
  const text = heard.map(normalise).join(' ')
  const yes = hasAny(text, YES), no = hasAny(text, NO)
  return yes === no ? undefined : yes ? 'yes' : 'no'
}

const ORDINALS: Array<[number, string[]]> = [
  [0, ['first', 'pehla', 'pehli', 'option one', 'option 1', 'number one']],
  [1, ['second', 'doosra', 'dusra', 'doosri', 'option two', 'option 2', 'number two']],
  [2, ['third', 'teesra', 'teesri', 'option three', 'option 3', 'number three']],
]

/** The option a spoken answer names, by label words or position; undefined when unclear. */
export function pickOption(labels: readonly string[], ...heard: string[]): number | undefined {
  const text = heard.map(normalise).join(' ')
  const named = labels.map((label, index) => [index, normalise(label).trim()] as const).filter(([, label]) => label && text.includes(` ${label} `))
  if (named.length === 1) return named[0]![0]
  const ordinal = ORDINALS.filter(([index, words]) => index < labels.length && hasAny(text, words))
  if (ordinal.length === 1) return ordinal[0]![0]
  // A plain yes or no picks the option that reads as approval or refusal.
  const answer = yesOrNo(...heard)
  if (answer === undefined) return undefined
  const pattern = answer === 'yes' ? /approve|yes|allow|continue|proceed|accept|confirm/i : /keep|no|reject|cancel|deny|stop|revise/i
  const matches = labels.map((label, index) => [index, label] as const).filter(([, label]) => pattern.test(label))
  return matches.length === 1 ? matches[0]![0] : undefined
}

/**
 * Whether a question grants access (computer use of an app, system input, an "always" grant).
 * Voice never answers these: a misheard word must not hand over control of the computer.
 */
export function grantsAccess(item: Pending): boolean {
  if (item.kind !== 'question') return false
  const questions: any[] = item.request.questions ?? []
  return questions.some(q => q?.intent?.kind === 'approval' || q?.intent?.always !== undefined || /^cua-/.test(String(q?.id ?? ''))
    || (q?.options ?? []).some((option: any) => /\balways\b|\bremember\b|every app/i.test(String(option?.label ?? ''))))
}

// ---------- Transcribing audio and video files ----------

/** Longest recording transcribed from one file, in seconds. */
export const FILE_TRANSCRIPT_LIMIT_SECONDS = 600
const CHUNK_SECONDS = 28
const SEARCH_SECONDS = 4

/** Index of the quietest 100 ms window in `samples[from, to)`, for cutting between words. */
function quietestPoint(samples: Float32Array, rate: number, from: number, to: number): number {
  const step = Math.floor(rate / 10)
  let best = to, bestLevel = Number.POSITIVE_INFINITY
  for (let start = from; start + step <= to; start += step) {
    let sum = 0
    for (let i = start; i < start + step; i++) sum += samples[i]! * samples[i]!
    if (sum < bestLevel) { bestLevel = sum; best = start + Math.floor(step / 2) }
  }
  return best
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/**
 * Transcribe an audio or video file with Saaras: decode it, cut it into clips under 30 seconds at quiet points, and transcribe each.
 * @param file - any format the browser can decode (MP3, WAV, M4A, WebM, MP4…).
 * @param onProgress - called with a short status line.
 * @returns the transcript with a timestamp per clip, and whether the recording was cut at the length limit.
 */
export async function transcribeFile(
  file: Blob,
  onProgress: (status: string) => void,
): Promise<{ text: string; cut: boolean; seconds: number }> {
  onProgress('Decoding audio…')
  const context = new AudioContext()
  let audio: AudioBuffer
  try {
    audio = await context.decodeAudioData(await file.arrayBuffer())
  } catch (error) {
    throw new Error('This file has no audio the browser can read.', { cause: error })
  } finally {
    void context.close().catch(() => {})
  }
  const rate = audio.sampleRate
  const total = Math.min(audio.length, FILE_TRANSCRIPT_LIMIT_SECONDS * rate)
  const mono = new Float32Array(total)
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const data = audio.getChannelData(channel)
    for (let i = 0; i < total; i++) mono[i]! += data[i]! / audio.numberOfChannels
  }
  const lines: string[] = []
  const clips = Math.ceil(total / (CHUNK_SECONDS * rate))
  let start = 0, index = 0
  while (start < total) {
    index++
    let end = Math.min(total, start + CHUNK_SECONDS * rate)
    if (end < total) end = quietestPoint(mono, rate, end - SEARCH_SECONDS * rate, end)
    onProgress(`Transcribing ${clock(start / rate)} of ${clock(total / rate)} (part ${index} of about ${clips})…`)
    const result = await hear(encodeWav([mono.subarray(start, end)], rate), 'transcribe')
    if (result.text) lines.push(`[${clock(start / rate)}] ${result.text}`)
    start = end
  }
  return { text: lines.join('\n'), cut: audio.length > total, seconds: total / rate }
}
