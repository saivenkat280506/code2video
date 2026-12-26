/** A topic becomes a working simulation: 105B plans what can be changed and measured, and the coder writes how it moves. */
import { LANGUAGES } from './languages.ts'
import { SarvamError } from './sarvam.ts'
import { SARVAM_CODER } from './stage-guide.ts'
import type { Language } from './types.ts'

export type Control = { id: string; label: string; min: number; max: number; start: number; unit: string }
export type Meter = { id: string; label: string; unit: string }
/** `set` changes the controls; `meter` must then go `goes`, which the page tests by running both. */
export type Experiment = { ask: string; set: Record<string, number>; meter: string; goes: 'up' | 'down' | 'same'; answer: string }
export type Design = {
  title: string
  language: Language
  idea: string
  /** What the coder needs: what moves, by which rule, and what is simplified. In English. */
  physics: string
  limits: string
  controls: Control[]
  meters: Meter[]
  words: Record<string, string>
  experiments: Experiment[]
}
type Sarvam = { chatJson: (x: any) => Promise<Record<string, unknown>> }

const ID = /^[a-z][a-zA-Z0-9]{0,19}$/
/** Names that already mean something on every object. */
const taken = (id: string) => id in {}
const obj = (v: any): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])

/** Text for a student. A model often writes a little too much, so a long text ends at its last whole sentence or word. */
function line(v: unknown, max: number, name: string, min = 1): string {
  let text = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''
  if (text.length > max) {
    const cut = text.slice(0, max + 1)
    const sentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('। '))
    text = sentence > max / 2 ? cut.slice(0, sentence + 1) : cut.slice(0, Math.max(cut.lastIndexOf(' '), 0) || max)
  }
  if (text.length < min) throw new Error(`${name} must have ${min} to ${max} characters`)
  return text
}
function id(v: unknown, name: string, used: Set<string>): string {
  if (typeof v !== 'string' || !ID.test(v) || taken(v)) throw new Error(`${name} needs a short English id such as "mass"`)
  if (used.has(v)) throw new Error(`the id "${v}" is used twice`)
  used.add(v)
  return v
}
const number = (value: unknown, name: string) => {
  const v = typeof value === 'string' && value.trim() ? Number(value) : value
  if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e9) throw new Error(`${name} must be a number`)
  return v
}
const unit = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 12) : '')

/** Reads a plan, from the model or from a page, and says in words what is wrong with it. */
export function designFrom(raw: any, language: Language): Design {
  if (!obj(raw)) throw new Error('the plan must be an object')
  const used = new Set<string>()
  const controls = list(raw.controls).slice(0, 4).map((c, i): Control => {
    const name = `control ${i + 1}`
    const out = {
      id: id(c?.id, name, used), label: line(c?.label, 32, `the label of ${name}`), unit: unit(c?.unit),
      min: number(c?.min, `min of ${name}`), max: number(c?.max, `max of ${name}`), start: number(c?.start, `start of ${name}`),
    }
    if (!(out.min < out.max) || out.start < out.min || out.start > out.max) throw new Error(`${name} needs min < max, with start between them`)
    return out
  })
  if (controls.length < 2) throw new Error('at least 2 controls are needed')
  const meters = list(raw.meters).slice(0, 3).map((m, i): Meter => ({
    id: id(m?.id, `meter ${i + 1}`, used), label: line(m?.label, 32, `the label of meter ${i + 1}`), unit: unit(m?.unit),
  }))
  if (!meters.length) throw new Error('at least 1 meter is needed')
  const experiments = list(raw.experiments).slice(0, 3).map((e, i): Experiment => {
    const name = `experiment ${i + 1}`
    if (!obj(e?.set)) throw new Error(`${name} must set a control`)
    const set: Record<string, number> = {}
    for (const [key, value] of Object.entries(e.set)) {
      const control = controls.find((c) => c.id === key)
      if (!control) throw new Error(`${name} sets "${key}", which is not a control`)
      set[key] = Math.min(control.max, Math.max(control.min, number(value, `${key} in ${name}`)))
    }
    if (!controls.some((c) => c.id in set && set[c.id] !== c.start)) throw new Error(`${name} must move a control away from its start`)
    if (!meters.some((m) => m.id === e.meter)) throw new Error(`${name} must name one of the meters`)
    if (!['up', 'down', 'same'].includes(e.goes)) throw new Error(`"goes" of ${name} must be up, down or same`)
    return { ask: line(e.ask, 200, `the question of ${name}`, 8), set, meter: e.meter, goes: e.goes, answer: line(e.answer, 300, `the answer of ${name}`, 8) }
  })
  if (!experiments.length) throw new Error('at least 1 experiment is needed')
  const words: Record<string, string> = {}
  for (const [key, value] of Object.entries(obj(raw.words) ? raw.words : {}).slice(0, 8)) if (ID.test(key) && !taken(key)) words[key] = line(value, 24, `the word "${key}"`)
  const design = {
    title: line(raw.title, 70, 'the title', 3), language, idea: line(raw.idea, 420, 'the idea', 20), physics: line(raw.physics, 1200, 'the physics', 40),
    limits: line(raw.limits, 260, 'the limits', 8), controls, meters, words, experiments,
  }
  const { script, name } = LANGUAGES[language]
  if (language !== 'en-IN') {
    const read = [design.title, design.idea, ...experiments.flatMap((e) => [e.ask, e.answer])].join(' ')
    if ((read.match(script)?.length ?? 0) < read.replace(/[^\p{L}\p{M}]/gu, '').length * 0.5) throw new Error(`the title, idea, labels, questions and answers must be in ${name}`)
  }
  return design
}

const planner = (language: Language) => `You plan small interactive simulations that let a school student discover one idea by changing things and watching what happens.

LANGUAGE
Everything a student reads (title, idea, limits, labels, words, ask, answer) is in ${LANGUAGES[language].name}. ${LANGUAGES[language].style}
"physics" and every id are in English.

PLAN
Choose the one mechanism that explains the topic and can be drawn as moving things in 2D: particles, bodies, waves, flows, populations, queues, money growing, signals. If the topic is broad, take its most visual part. Topics from biology, economics or daily life are welcome.
Be scientifically right. Say in "limits" what is simplified.

Reply only with a JSON object:
{
"title": up to 8 words,
"idea": 2 short sentences: what we see and why it happens,
"physics": for the programmer, in English: the things on the screen, their state, the exact equations or rules with sensible constants in screen units (the stage is 1280 by 720), what each control changes in the equations, and how each meter is computed. Under 150 words,
"limits": 1 sentence on what is simplified,
"controls": 2 to 4 of {"id": short English word, "label": 1 to 3 words, "min": number, "max": number, "start": number, "unit": short or ""}. Each must clearly change what is seen,
"meters": 1 to 3 of {"id", "label", "unit"}: numbers measured in the running simulation,
"words": up to 6 labels drawn on the stage, as {"englishKey": "word in the language"},
"experiments": exactly 3 of {"ask": a question that makes the student predict, "set": {"controlId": number}, "meter": "meterId", "goes": "up" | "down" | "same", "answer": 1 or 2 short sentences on what happens and why}
}
Each experiment starts from the start values, changes only the controls in "set" by a large step, and is judged by whether the average of "meter" over 10 seconds goes up, goes down or stays the same. One surprising "same" is good when it is true. Use a meter that settles, not one that swings around zero.`

export async function designSimulation({ topic, language }: { topic: string; language: Language }, sarvam: Sarvam): Promise<Design> {
  let again = ''
  const began = Date.now()
  for (let attempt = 0; attempt < 3 && Date.now() - began < 35_000; attempt++)
    try {
      const raw = await sarvam.chatJson({ model: 'sarvam-105b-conversations', system: planner(language), user: `Topic: ${topic}${again}`, maxTokens: 3000 })
      return designFrom(raw, language)
    } catch (error) {
      if (error instanceof SarvamError && !error.retryable) throw error
      console.warn(`Simulation plan ${attempt + 1} was refused:`, (error as Error).message)
      again = error instanceof SarvamError ? '' : `\nYour last plan was refused: ${(error as Error).message}. Reply with the whole plan again.`
    }
  throw new Error('The plan for this simulation did not come out right. Try again, or say the topic in another way.')
}

const coder = (design: Design) => `You write small, correct, beautiful simulations in plain JavaScript, drawn on a 2D canvas.

THE PROGRAM
Reply only with a JSON object {"js": "..."} whose string defines exactly these functions, and constants or helpers if needed:
function setup(c) { return s }            // the state at time 0. c holds the controls
function step(s, c, dt) { }              // moves the state on by dt seconds (always 1/60). Reads c every time, so a slider works at once
function draw(p, s, c) { }               // p is a CanvasRenderingContext2D, already cleared to the background
function read(s, c) { return { ${design.meters.map((m) => m.id).join(', ')} } }   // plain numbers, one for each meter

READY TO USE
W = 1280, H = 720, TAU
look: { bg, ink, soft, accent, second, third } colours for a dark stage. Use only these, with p.globalAlpha for lighter ones.
words: { ${Object.keys(design.words).join(', ')} } the only text you may draw, as label(p, words.key, x, y). Nothing else: the page shows the title, sliders and meters.
label(p, text, x, y, size = 26, colour = look.ink, align = 'center')
arrow(p, x1, y1, x2, y2, colour, width = 5)
ball(p, x, y, r, colour) a shaded ball. glow(p, x, y, r, colour) a soft light.
random() from 0 to 1, clamp(v, low, high), lerp(a, b, k)

RULES
- Get the science right. Small steps: split dt into substeps when things are stiff or fast. Nothing may become NaN, fly away for ever or stop for good. When something ends (it lands, everybody recovered), start it again after a short pause.
- Fill the stage: the main things are large, between 40 and 1240 across and 40 and 680 down. Draw the setting too (ground, water, container, axis), with depth, shades and trails. A plain dot on black is a failure.
- Show the invisible: arrows for forces or speed, or a small live graph of the main meter in a corner, without text on it.
- Every control visibly changes the motion or the drawing.
- Meters are smooth: average over a second or more, or compute them from the state. They must be right from the first seconds.
- At most 600 moving things and no heavy loop: step and draw together take under 6 ms.
- No other names: no document, window, fetch, import, timers, Date or Math.random (use random()).`

const FORBIDDEN = ['fetch', 'XMLHttpRequest', 'WebSocket', 'eval', 'Function', 'import', 'importScripts', 'postMessage', 'onmessage', 'self', 'globalThis', 'window', 'document', 'location', 'indexedDB', 'caches', 'navigator', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'constructor', '__proto__', 'close']

/** A first look at the code. What really holds it is the page: a worker without a network, in a frame without an origin. */
export function checkSimulation(js: unknown): string[] {
  if (typeof js !== 'string' || !js.trim()) return ['js must be the source code.']
  if (js.length > 16000) return ['The code must be 16,000 characters or fewer.']
  const problems = ['setup', 'step', 'draw', 'read'].filter((name) => !new RegExp(`function\\s+${name}\\s*\\(`).test(js)).map((name) => `function ${name} is missing.`)
  const bare = js.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''")
  for (const name of FORBIDDEN) if (new RegExp(`(^|[^\\w$])${name}(?![\\w$])`).test(bare)) problems.push(`Remove ${name}.`)
  if (/\bMath\s*\.\s*random\b/.test(bare)) problems.push('Use random() instead of Math.random().')
  if (/while\s*\(\s*(?:true|1)\s*\)|for\s*\(\s*;\s*;/.test(bare)) problems.push('Remove the endless loop.')
  return problems
}

export type CodeRequest = { design: Design; previous?: string; problems?: string[] }
export async function codeSimulation({ design, previous, problems }: CodeRequest, sarvam: Sarvam): Promise<{ code: string }> {
  const { idea, physics, controls, meters, words, experiments } = design
  const task = JSON.stringify({ idea, physics, controls, meters, words, experiments: experiments.map(({ set, meter, goes }) => ({ set, meter, goes })) })
  let prior = previous,
    issues = problems ?? []
  const began = Date.now()
  for (let i = 0; i < 2 && Date.now() - began < 20_000; i++) {
    const user = prior
      ? `Fix this simulation. Keep what works, solve every problem, and reply with the whole program again.\nProblems: ${JSON.stringify(issues)}\nPlan: ${task}\nProgram: ${JSON.stringify({ js: prior })}`
      : `Plan: ${task}\nThe page will run each experiment and test that its meter really goes the way it says.`
    const { js } = await sarvam.chatJson({ ...SARVAM_CODER, timeout: 38_000, system: coder(design), user })
    issues = checkSimulation(js)
    if (!issues.length) return { code: (js as string).trim() }
    prior = typeof js === 'string' ? js : ''
  }
  throw new Error(`The simulation's code was refused: ${issues.join(' ')}`)
}

/** What is read aloud, in order: the idea, then each question and each answer. */
export const spoken = (design: Design) => [design.idea, ...design.experiments.flatMap(({ ask, answer }) => [ask, answer])]
