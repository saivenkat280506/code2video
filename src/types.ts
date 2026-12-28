/** The contract between the server steps and the page. Every step is stateless: the page carries the data. */

export type Language =
  | 'en-IN'
  | 'hi-IN'
  | 'te-IN'
  | 'ta-IN'
  | 'kn-IN'
  | 'ml-IN'
  | 'mr-IN'
  | 'gu-IN'
  | 'bn-IN'
  | 'pa-IN'
  | 'od-IN'

export type ArtStyle = 'paper' | 'poster' | 'blueprint' | 'glow' | 'folk' | 'science'
export type Layout = 'left' | 'right' | 'top' | 'wide' | 'low'

/** Shared by every scene: an art direction, and colours as #rrggbb that scenes read as CSS variables. */
export interface Look {
  style: ArtStyle
  bg: string
  ink: string
  accent: string
  soft: string
  pop: string
}

/** An object the video shows more than once. It is drawn once, so it looks the same in every scene. */
export interface Prop {
  id: string
  /** What it looks like, in English. */
  draw: string
}

export type Mood = 'calm' | 'happy' | 'sad' | 'angry' | 'fear' | 'confused' | 'whisper' | 'shout'
export type Sound = 'laugh' | 'cry' | 'sigh' | 'cough'
/** How the expressive voice says one sentence. */
export interface Delivery {
  mood: Mood
  sound?: Sound
}

export interface Scene {
  id: string
  /** What the narrator says, in the video's language. */
  narration: string
  /** Text allowed on screen: a heading and up to four short items, in the video's language. */
  heading: string
  items: string[]
  /** What to draw and how it moves, in English, for the Scene Coder. */
  visual: string
  layout: Layout
  /** One entry for each sentence of the narration. Only in videos made for the expressive voice. */
  delivery?: Delivery[]
}

export interface Storyboard {
  title: string
  language: Language
  look: Look
  cast: Prop[]
  scenes: Scene[]
  /** What Sarvam Prism thought of the script. Missing when it did not answer. */
  /** Sums the script relies on, each worked out again by checkSums. */
  sums?: string[]
  checks?: ScriptCheck[]
}

/** One question about the script. `ok` is null when the answer was not certain; `confidence` is from 0.5 to 1. */
export interface ScriptCheck {
  name: string
  ok: boolean | null
  /** Only for checks that give one. */
  confidence?: number
  /** What is wrong and what is true, for the viewer, when a check can say so. */
  about?: string[]
}

export interface Word {
  text: string
  start: number
  end: number
}

/** `audio` is a base64 WAV; times are in seconds. */
export interface Voiceover {
  audio: string
  duration: number
  words: Word[]
}

/** One scene as code: CSS, the HTML inside the 1280x720 stage, and statements that use `tl`. */
export interface SceneCode {
  style: string
  stage: string
  animation: string
}

/** POST /api/plan */
export interface PlanRequest {
  topic: string
  language: Language
  /** One of ART_STYLES. Without it the Director chooses. */
  style?: ArtStyle
  /** With 'expressive' every scene gets a `delivery`, if the server has that voice. */
  voice?: 'natural' | 'expressive'
}
/** POST /api/art. Answers with the cast as SVG symbols; `drawn` lists the ones that came out right. */
export interface ArtRequest {
  cast: Prop[]
  look: Look
}
export interface Art {
  symbols: string
  drawn: string[]
  /** The parts of each drawing that a label can point at, such as { boat: ['hull', 'sail'] }. */
  parts: Record<string, string[]>
}
/** POST /api/voice. With a `delivery` the reply also has `voice`: 'expressive', or 'usual' when that voice could not be used. */
export interface VoiceRequest {
  text: string
  language: Language
  delivery?: Delivery[]
}
/** POST /api/delivery. How to perform a finished script. Answers with one list for each scene; the public site adds a ticket for the voices. */
export interface DeliveryRequest {
  board: { title: string; language: Language; scenes: Pick<Scene, 'narration'>[] }
}
/** POST /api/scene. `previous` and `problems` are sent together when a scene needs a fix. */
export interface SceneRequest {
  scene: Scene
  look: Look
  language: Language
  duration: number
  cast: Prop[]
  /** The named parts of each drawing, as /api/art gave them. */
  parts?: Record<string, string[]>
  /** When each word of the narration starts, in seconds. */
  times?: number[]
  previous?: SceneCode
  problems?: string[]
}

/** The words of a video, without its pictures. */
export interface TranslatedBoard {
  title: string
  language: Language
  scenes: Pick<Scene, 'narration' | 'heading' | 'items' | 'delivery'>[]
}
/** POST /api/translate. Answers with a TranslatedBoard; the public site adds a ticket for its voices. */
export interface TranslateRequest {
  board: TranslatedBoard
  target: Language
}

/** Every failed request answers with a 4xx or 5xx status and this body. */
export interface ApiError {
  error: string
}
