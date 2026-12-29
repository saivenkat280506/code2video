/** The requests behind a video. No Node code here: the local server and the Sarvam Harness page both use it. */
import { SarvamError } from './sarvam.ts'
import { direct, plan, scriptFrom } from './director.ts'
import { deliveryFrom } from './delivery.ts'
import { expressiveVoice } from './expressive.ts'
import { editFrom, editScenes } from './edit.ts' // edit hook
import { voiceover } from './voice.ts'
import { ownVoice } from './inputs.ts' // inputs hook
import { PART, codeScene, drawCast } from './coder.ts'
import { chat } from './chat.ts'
import { LANGUAGE_ERROR, isLanguage } from './languages.ts'
import { translateBoard, translationFrom } from './translate.ts'
import { showcaseFrom, writeShowcase } from './showcase.ts'
import { adFrom, writeAd } from './ad.ts'
import { codeSimulation, designFrom, designSimulation, type CodeRequest } from './simulate.ts'
import { ART_STYLES, STYLE_ERROR, isArtStyle, isLayout } from './looks.ts'
import type { Look, Prop, Scene, SceneCode, SceneRequest } from './types.ts'

const json = (status: number, body: unknown) => ({ status, body })
const obj = (v: any): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
function text(v: unknown, min: number, max: number, name: string) {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max)
    throw new Error(`${name} must be ${min}-${max} characters.`)
  return v.trim()
}
function validLook(v: any): Look {
  if (!obj(v)) throw new Error('look must be an object.')
  if (typeof v.style !== 'string' || !Object.hasOwn(ART_STYLES, v.style)) throw new Error('look has an unknown style.')
  for (const k of ['bg', 'ink', 'accent', 'soft', 'pop'])
    if (typeof v[k] !== 'string' || !/^#[0-9a-f]{6}$/i.test(v[k])) throw new Error('look has invalid colours.')
  return v as Look
}
function validParts(v: unknown): Record<string, string[]> {
  const ok = obj(v) && Object.entries(v).length <= 4 && Object.entries(v).every(
    ([id, names]) => PART.test(id) && Array.isArray(names) && names.length <= 8 && names.every((x) => typeof x === 'string' && PART.test(x)),
  )
  if (!ok) throw new Error('cast has an invalid part.')
  return v as Record<string, string[]>
}
function validCast(v: unknown): Prop[] {
  if (!Array.isArray(v) || v.length > 4) throw new Error('cast must be a list of at most four objects.')
  return v.map((prop) => {
    if (!obj(prop) || !/^[a-z][a-z-]{0,19}$/.test(prop.id)) throw new Error('cast has an invalid name.')
    return { id: prop.id, draw: text(prop.draw, 1, 300, 'cast drawing') }
  })
}
function validCode(v: any): SceneCode {
  if (!obj(v)) throw new Error('previous must be an object.')
  for (const k of ['style', 'stage', 'animation'])
    if (typeof v[k] !== 'string' || v[k].length > 20000) throw new Error('previous code is invalid.')
  return v as SceneCode
}
export const isVoice = (v: unknown): v is 'natural' | 'expressive' => v === 'natural' || v === 'expressive'
export async function handleApi(path: string, body: unknown, sarvam: any) {
  try {
    if (!obj(body)) return json(400, { error: 'Request body must be a JSON object.' })
    if (path === '/api/chat') return json(200, await chat({ messages: body.messages }, sarvam))
    if (path === '/api/plan') {
      const topic = text(body.topic, 3, 1500, 'topic')
      if (!isLanguage(body.language)) throw new Error(LANGUAGE_ERROR)
      if (body.style !== undefined && !isArtStyle(body.style)) throw new Error(STYLE_ERROR)
      if (body.voice !== undefined && !isVoice(body.voice)) throw new Error('voice must be natural or expressive.')
      // Without that voice there is nothing to write moods for, and the video is made with the usual one.
      const voice = sarvam.perform ? body.voice : undefined
      return json(200, await plan({ topic, language: body.language, style: body.style, voice }, sarvam))
    }
    if (path === '/api/edit') { // edit hook
      const request = editFrom(body)
      validLook(request.board.look)
      validCast(request.board.cast)
      return await editScenes(request, sarvam)
    }
    if (path === '/api/translate') return json(200, await translateBoard(translationFrom(body), sarvam))
    if (path === '/api/delivery') {
      const script = scriptFrom(body)
      if (!sarvam.perform) return json(503, { error: 'The expressive voice is not available right now.' })
      return json(200, await direct(script, sarvam))
    }
    if (path === '/api/voice') {
      const value = text(body.text, 1, 600, 'text')
      if (!isLanguage(body.language)) throw new Error(LANGUAGE_ERROR)
      if (body.ref !== undefined) return json(200, await ownVoice({ text: value, language: body.language }, body.ref, sarvam)) // inputs hook
      if (body.delivery !== undefined)
        return json(200, await expressiveVoice({ text: value, language: body.language, delivery: deliveryFrom(body.delivery) }, sarvam))
      return json(200, await voiceover({ text: value, language: body.language }, sarvam))
    }
    if (path === '/api/simulate') {
      const topic = text(body.topic, 3, 500, 'topic')
      if (!isLanguage(body.language)) throw new Error(LANGUAGE_ERROR)
      return json(200, { design: await designSimulation({ topic, language: body.language }, sarvam) })
    }
    if (path === '/api/simulate-code') {
      if (!obj(body.design) || !isLanguage(body.design.language)) throw new Error('design must be a plan made here.')
      let design
      try {
        design = designFrom(body.design, body.design.language)
      } catch (error) {
        throw new Error(`design is not valid: ${(error as Error).message}.`)
      }
      const request: CodeRequest = { design }
      if ((body.previous === undefined) !== (body.problems === undefined)) throw new Error('previous and problems must be supplied together.')
      if (body.previous !== undefined) {
        request.previous = text(body.previous, 1, 16000, 'previous')
        if (!Array.isArray(body.problems) || body.problems.length > 12) throw new Error('problems must be a short list.')
        request.problems = body.problems.map((x: unknown) => text(x, 1, 400, 'problem'))
      }
      return json(200, await codeSimulation(request, sarvam))
    }
    if (path === '/api/showcase') {
      const made = await writeShowcase(showcaseFrom(body), sarvam)
      // Our own words, never the model's.
      if ('refused' in made) return json(422, { error: 'We do not make weapons, sexual things or real people. Describe an everyday product, such as a bottle or a lamp.' })
      return json(200, made)
    }
    if (path === '/api/showcase-ad') {
      const made = await writeAd(adFrom(body), sarvam)
      if ('refused' in made) return json(422, { error: 'We do not make ads for weapons, drugs, tobacco, gambling, sexual or hateful things, or real people. Choose an everyday product.' })
      return json(200, made)
    }
    if (path === '/api/art') {
      const cast = validCast(body.cast)
      if (!cast.length) throw new Error('cast must name at least one object.')
      return json(200, await drawCast({ cast, look: validLook(body.look) }, sarvam))
    }
    if (path === '/api/scene') {
      if (!isLanguage(body.language)) throw new Error(LANGUAGE_ERROR)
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
        layout: s.layout,
      }
      if (!isLayout(s.layout)) throw new Error('scene layout is unknown.')
      if (!Array.isArray(s.items) || s.items.length > 4) throw new Error('scene items must contain at most four items.')
      const look = validLook(body.look)
      const req: SceneRequest = { scene, look, language: body.language, duration: body.duration, cast: validCast(body.cast ?? []) }
      if (body.parts !== undefined) req.parts = validParts(body.parts)
      if (body.times !== undefined) {
        if (!Array.isArray(body.times) || body.times.length > 120 || !body.times.every((x: unknown) => typeof x === 'number' && x >= 0 && x <= 60))
          throw new Error('scene times must be a short list of seconds.')
        req.times = body.times
      }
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
      /^message|^instruction |^style |^target |^board |^title |^topic |^text |^language |^duration |^scene |^look |^cast |^previous |^design |^problem |^problems |^heading |^visual |^narration |^item |^ref |^voice |^delivery |^showcase /.test(
        message,
      )
        ? 400
        : 500
    return json(status, { error: message })
  }
}
