/** The three requests behind a video. No Node code here: the local server and the Sarvam Harness page both use it. */
import { SarvamError } from './sarvam.ts'
import { plan } from './director.ts'
import { voiceover } from './voice.ts'
import { codeScene } from './coder.ts'
import { chat } from './chat.ts'
import type { Language, Look, Scene, SceneCode, SceneRequest } from './types.ts'

const languages: Language[] = ['te-IN', 'hi-IN', 'en-IN']
const json = (status: number, body: unknown) => ({ status, body })
const obj = (v: any): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
function text(v: unknown, min: number, max: number, name: string) {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max)
    throw new Error(`${name} must be ${min}-${max} characters.`)
  return v.trim()
}
function validLook(v: any): Look {
  if (!obj(v)) throw new Error('look must be an object.')
  for (const k of ['bg', 'ink', 'accent', 'soft'])
    if (typeof v[k] !== 'string' || v[k].length > 20) throw new Error('look has invalid colours.')
  return v as Look
}
function validCode(v: any): SceneCode {
  if (!obj(v)) throw new Error('previous must be an object.')
  for (const k of ['style', 'stage', 'animation'])
    if (typeof v[k] !== 'string' || v[k].length > 20000) throw new Error('previous code is invalid.')
  return v as SceneCode
}
export async function handleApi(path: string, body: unknown, sarvam: any) {
  try {
    if (!obj(body)) return json(400, { error: 'Request body must be a JSON object.' })
    if (path === '/api/chat') return json(200, await chat({ messages: body.messages }, sarvam))
    if (path === '/api/plan') {
      const topic = text(body.topic, 3, 1500, 'topic')
      if (!languages.includes(body.language)) throw new Error('language must be te-IN, hi-IN, or en-IN.')
      return json(200, await plan({ topic, language: body.language }, sarvam))
    }
    if (path === '/api/voice') {
      const value = text(body.text, 1, 600, 'text')
      if (!languages.includes(body.language)) throw new Error('language must be te-IN, hi-IN, or en-IN.')
      return json(200, await voiceover({ text: value, language: body.language }, sarvam))
    }
    if (path === '/api/scene') {
      if (!languages.includes(body.language)) throw new Error('language must be te-IN, hi-IN, or en-IN.')
      if (typeof body.duration !== 'number' || body.duration < 1 || body.duration > 30)
        throw new Error('duration must be from 1 to 30 seconds.')
      const s = body.scene
      if (!obj(s)) throw new Error('scene must be an object.')
      const scene: Scene = {
        id: text(s.id, 1, 30, 'scene id'),
        narration: text(s.narration, 1, 600, 'narration'),
        heading: text(s.heading, 1, 100, 'heading'),
        visual: text(s.visual, 1, 1000, 'visual'),
        items: Array.isArray(s.items) ? s.items.slice(0, 4).map((x: unknown) => text(x, 1, 100, 'item')) : [],
      }
      if (!Array.isArray(s.items) || s.items.length > 4) throw new Error('scene items must contain at most four items.')
      const look = validLook(body.look)
      const req: SceneRequest = { scene, look, language: body.language, duration: body.duration }
      if (body.previous !== undefined) req.previous = validCode(body.previous)
      if (body.problems !== undefined) {
        if (!Array.isArray(body.problems) || body.problems.length > 30) throw new Error('problems must be a short list.')
        req.problems = body.problems.map((x: unknown) => text(x, 1, 500, 'problem'))
      }
      if ((req.previous === undefined) !== (req.problems === undefined))
        throw new Error('previous and problems must be supplied together.')
      if (req.previous && req.previous.style.length + req.previous.stage.length + req.previous.animation.length > 20000)
        throw new Error('previous code must be 20,000 characters or fewer.')
      return json(200, await codeScene(req, sarvam))
    }
    return json(404, { error: 'API endpoint not found.' })
  } catch (e) {
    // Our own errors are plain Error or SarvamError and are worded for people. Anything else is a fault: log it, do not show it.
    const known = e instanceof SarvamError || (e instanceof Error && e.constructor === Error)
    if (!known) console.error('Unexpected failure:', e)
    const message = known ? (e as Error).message : 'Something went wrong on the server. Try again.'
    const status =
      /^message|^topic |^text |^language |^duration |^scene |^look |^previous |^problems |^heading |^visual |^narration |^item /.test(
        message,
      )
        ? 400
        : 500
    return json(status, { error: message })
  }
}
