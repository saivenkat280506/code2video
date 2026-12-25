/** The contract between the server steps and the page. Every step is stateless: the page carries the data. */

export type Language = 'te-IN' | 'hi-IN' | 'en-IN'

/** Colours shared by every scene, as #rrggbb. Scenes read them as CSS variables. */
export interface Look {
  bg: string
  ink: string
  accent: string
  soft: string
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
}

export interface Storyboard {
  title: string
  language: Language
  look: Look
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
  previous?: SceneCode
  problems?: string[]
}

/** Every failed request answers with a 4xx or 5xx status and this body. */
export interface ApiError {
  error: string
}
