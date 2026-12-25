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

export type ArtStyle = 'paper' | 'poster' | 'blueprint' | 'glow' | 'folk'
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
}

export interface Storyboard {
  title: string
  language: Language
  look: Look
  cast: Prop[]
  scenes: Scene[]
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
/** POST /api/voice */
export interface VoiceRequest {
  text: string
  language: Language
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

/** Every failed request answers with a 4xx or 5xx status and this body. */
export interface ApiError {
  error: string
}
