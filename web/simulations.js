/** The Simulation Lab: shows one simulation at a time and turns a voice clip into the numbers that push it. */
import { measure } from '/feel.js'
import { setWorld } from '/world.js'
import { languageButtons } from '/langs.js'
import { flock, info as flockInfo } from '/sim-flock.js'
import { fluid, info as fluidInfo } from '/sim-fluid.js'
import { water, info as waterInfo } from '/sim-water.js'
import { wind, info as windInfo } from '/sim-wind.js'

const $ = (id) => document.getElementById(id)
const HOP = 0.04
/** Each kind: what makes it, and what it says about itself and its controls. */
const KINDS = {
  water: { make: water, info: waterInfo },
  wind: { make: wind, info: windInfo },
  fluid: { make: fluid, info: fluidInfo },
  flock: { make: flock, info: flockInfo },
}
/** Links to the ripples of before now lead to the water. */
const OLD = { waves: 'water' }
const MOODS = {
  calm: [0.16, 0.62, 0.95], happy: [1, 0.66, 0.08], sad: [0.26, 0.36, 1], angry: [1, 0.16, 0.08],
  fear: [0.62, 0.22, 0.95], confused: [0.5, 0.86, 0.16], whisper: [0.62, 0.72, 0.86], shout: [1, 0.38, 0.05],
}
/** The colour of a finger, and of the simulation when no voice speaks. */
const PLAIN = [1, 0.42, 0.08]
const title = (word) => word[0].toUpperCase() + word.slice(1)
const still = matchMedia('(prefers-reduced-motion: reduce)')
const audio = new Audio()
audio.crossOrigin = 'anonymous'
/** What the page around each kind looks like. */
const WORLDS = { water: { pattern: 'waves' }, wind: { pattern: 'blueprint' }, fluid: { pattern: 'sound', bg: '#3a2486' }, flock: { pattern: 'glow', bg: '#6b2a4a', line: '#f2a07a' } }
let lab, lang = 'hi', kind, sim, canvas, running = false, inSight = true, last = 0, clock = 0
/** The clip that plays: { mood, loud, pitch, usual }. */
let voice
/** What the controls of this kind are set to, and the event listeners of its canvas. */
let values = {}, listening
let measured = 0
/** 1, or less on a device that is too slow for the full size. */
let detail = 1
let ticking = false, slow = 0, frames = 0

const shown = (value) => (typeof value === 'number' ? value.toLocaleString('en-IN', { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2 }) : value)
const element = (tag, props = {}, ...children) => {
  const made = Object.assign(document.createElement(tag), props)
  made.append(...children)
  return made
}

/** One slider, or a row of choices, for each control of the kind. */
function controls(list) {
  $('controls').replaceChildren(...list.map(({ id, label, min, max, step, unit, options, mark }) => {
    if (options) {
      const buttons = options.map((option) => {
        const button = element('button', { type: 'button', textContent: option.label })
        button.setAttribute('aria-pressed', String(values[id] === option.value))
        button.onclick = () => {
          values[id] = option.value
          for (const other of buttons) other.setAttribute('aria-pressed', String(other === button))
          redraw()
        }
        return button
      })
      const row = element('div', { className: 'langs small' }, ...buttons)
      row.setAttribute('role', 'group')
      row.setAttribute('aria-label', label)
      return element('div', { className: 'choice' }, label, row)
    }
    const output = element('output')
    const input = element('input', { type: 'range', min, max, step })
    // A label belongs to the first field in it, which here is the <output>, so the slider needs a name of its own.
    input.setAttribute('aria-label', label)
    const tell = () => {
      output.textContent = `${shown(values[id])} ${unit}`
      input.setAttribute('aria-valuetext', output.textContent)
      input.style.setProperty('--fill', `${((values[id] - min) / (max - min)) * 100}%`)
    }
    input.value = values[id]
    input.oninput = () => {
      values[id] = Number(input.value)
      tell()
      redraw(1)
    }
    input.onchange = () => redraw()
    tell()
    const slide = element('label', { className: 'slide' }, element('span', {}, label, output), input)
    // A value worth trying on both sides of, such as the density of water.
    if (mark) {
      const spot = element('small', { className: 'mark', textContent: mark.label })
      spot.style.setProperty('--at', (mark.value - min) / (max - min))
      slide.append(spot)
    }
    return slide
  }))
}

/** The measurements beside the stage. */
function read() {
  const list = sim?.read() ?? []
  if ($('live').children.length !== list.length)
    $('live').replaceChildren(...list.map(() => element('div', {}, element('dt'), element('dd'))))
  list.forEach(({ label, value, unit }, i) => {
    const [name, number] = $('live').children[i].children
    name.textContent = label
    number.textContent = `${shown(value)} ${unit}`
  })
}

const silent = () => ({ loud: 0, tone: 0, breath: false, colour: PLAIN, voice: false })
/**
 * A simulation that waits to be started still shows what it has: a few seconds pass out of sight, then it holds still.
 * They are spread over some frames, because a graphics chip hands its measurements back a frame later.
 */
let drawing = 0
async function redraw(steps = 180) {
  if (running) return
  const mine = ++drawing, made = canvas
  made.style.visibility = steps > 1 ? 'hidden' : ''
  for (let done = 0; done < steps && !running; done++) {
    if (done && done % 12 === 0) await new Promise(requestAnimationFrame)
    // A newer call, or another simulation, takes over.
    if (mine !== drawing || made !== canvas) return
    sim?.step(1 / 60, clock + done / 60, silent(), values)
  }
  made.style.visibility = ''
  read()
}

function open(next) {
  const fresh = next !== kind
  kind = next
  const { make, info } = KINDS[kind]
  for (const button of $('kinds').children) button.setAttribute('aria-pressed', String(button.dataset.kind === kind))
  setWorld(WORLDS[kind], $('kinds').querySelector('[aria-pressed="true"]'))
  $('name').textContent = info.name
  $('about').textContent = info.about
  $('science').textContent = info.science
  // A simulation that is opened again, smaller or after a fault, keeps its settings.
  if (fresh) values = Object.fromEntries(info.controls.map(({ id, start }) => [id, start]))
  controls(info.controls)
  // A browser allows only a few WebGL contexts, so the one before is given back.
  if (canvas) {
    listening.abort()
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  const made = (canvas = element('canvas', { width: 1280 * detail, height: 720 * detail }))
  made.setAttribute('role', 'img')
  made.setAttribute('aria-label', `${info.name}, a moving simulation`)
  $('screen').replaceChildren(made)
  listening = new AbortController()
  made.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    setTimeout(() => canvas === made && open(kind), 500)
  }, { once: true, signal: listening.signal })
  sim = undefined
  try {
    sim = make(made, detail)
  } catch (error) {
    console.error(error)
  }
  $('say').hidden = !!sim
  if (!sim) $('say').textContent = 'This device cannot run this simulation in the browser. Try another one.'
  slow = frames = measured = 0
  $('live').replaceChildren()
  redraw()
  read()
  history.replaceState(null, '', location.pathname + location.search + (kind === 'water' ? '' : `#${kind}`))
}

/** What the voice does now. Without one, everything is quiet. */
function hear() {
  if (!voice || audio.paused) return silent()
  const at = Math.min(voice.loud.length - 1, Math.floor(audio.currentTime / HOP))
  const db = voice.loud[at]
  const loud = Math.min(1, Math.max(0, (db + 42) / 32))
  const hz = voice.pitch[at]
  // The gaps between voiced sounds keep the pitch before them. Only a clip without tone is breath.
  if (hz) voice.tone = Math.min(1, Math.max(-1, Math.log2(hz / voice.usual) * 1.3))
  return { loud, tone: voice.breath ? 0 : voice.tone, breath: voice.breath, colour: MOODS[voice.mood], voice: true }
}

function frame(now) {
  if (!running || !inSight || document.hidden) return (ticking = false)
  if (last && detail === 1 && !recorder && frames < 40) {
    // The first frames are spent on getting ready, so they say little.
    if (++frames > 8 && now - last > 45) slow++
    if (slow > 8) {
      detail = 0.5
      open(kind)
    }
  }
  // A slow device gets a slower simulation, never one that jumps.
  const dt = last ? Math.min(1 / 30, (now - last) / 1000) : 1 / 60
  last = now
  clock += dt
  const sound = hear()
  sim?.step(dt, clock, sound, values)
  if (now - measured > 200) {
    measured = now
    read()
  }
  $('loud').style.setProperty('--at', sound.loud)
  $('tone').style.setProperty('--at', sound.voice && !sound.breath && sound.loud > 0.05 ? (sound.tone + 1) / 2 : 0)
  requestAnimationFrame(frame)
}
function go() {
  if (!running || ticking) return
  ticking = true
  last = 0
  requestAnimationFrame(frame)
}

// ---------- The voice ----------

const clips = new Map()
function clip(name) {
  if (!clips.has(name))
    clips.set(name, (async () => {
      const response = await fetch(`/lab/${name}.mp3`)
      if (!response.ok) throw new Error('The clip could not be loaded.')
      const bytes = await response.arrayBuffer()
      const sound = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(bytes)
      return measure(sound.getChannelData(0), 16000)
    })().catch((error) => {
      clips.delete(name)
      throw error
    }))
  return clips.get(name)
}

let asked = 0
async function speak(mood) {
  const mine = ++asked
  if (voice?.mood === mood && voice.lang === lang && !audio.paused) return audio.pause()
  const name = `${lang}-${mood}`
  $('status').textContent = ''
  // The sound is started in the same tap, because a phone allows it only then.
  audio.src = `/lab/${name}.mp3`
  const started = audio.play()
  running = true
  $('start').hidden = true
  reveal()
  go()
  try {
    const [heard] = await Promise.all([clip(name), started])
    if (mine !== asked) return
    const { voiced } = lab.languages[lang].takes[mood]
    voice = { ...heard, mood, lang, tone: 0, usual: lab.languages[lang].takes.calm.pitch, breath: mood === 'whisper' && voiced < 0.6 }
    show()
  } catch (error) {
    if (mine === asked && error.name !== 'AbortError') $('status').textContent = 'This clip could not be played. Please try again.'
  }
}
function show() {
  for (const button of $('moods').children) button.setAttribute('aria-pressed', String(!audio.paused && voice?.mood === button.dataset.mood))
}
audio.addEventListener('pause', show)
audio.addEventListener('ended', show)

/** The voice buttons sit under the stage, so the stage is brought back into sight when it is out of it. */
function reveal() {
  const box = $('screen').getBoundingClientRect()
  if (box.top < 0 || box.bottom > innerHeight) $('screen').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'nearest' })
}

// ---------- Recording ----------

let recorder
let mixer
$('record').hidden = !globalThis.MediaRecorder || !HTMLCanvasElement.prototype.captureStream
$('record').onclick = async () => {
  if (recorder) return recorder.stop()
  // The clip gets the voice too. From here on the sound goes through the mixer.
  if (!mixer) {
    const context = new AudioContext(),
      source = context.createMediaElementSource(audio),
      out = context.createMediaStreamDestination()
    source.connect(out)
    source.connect(context.destination)
    mixer = { context, out }
  }
  await mixer.context.resume()
  running = true
  $('start').hidden = true
  reveal()
  go()
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t))
  const parts = []
  const what = kind
  const made = (recorder = new MediaRecorder(new MediaStream([...canvas.captureStream(30).getTracks(), ...mixer.out.stream.getTracks()]), { mimeType: type, videoBitsPerSecond: 8e6 }))
  made.ondataavailable = ({ data }) => data.size && parts.push(data)
  const from = Date.now()
  const tell = () => ($('record').textContent = `Stop recording (${Math.round((Date.now() - from) / 1000)} s)`)
  const timer = setInterval(() => (Date.now() - from > 30_000 ? made.state !== 'inactive' && made.stop() : tell()), 500)
  made.onstop = () => {
    clearInterval(timer)
    recorder = undefined
    $('record').textContent = 'Record a clip'
    for (const button of $('kinds').children) button.disabled = false
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob(parts, { type: type.split(';')[0] }))
    link.download = `Code2Video ${what}.${type.includes('mp4') ? 'mp4' : 'webm'}`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    $('status').textContent = `Saved ${link.download}`
  }
  // Another simulation has another canvas, which the recording would not see.
  for (const button of $('kinds').children) button.disabled = true
  tell()
  $('status').textContent = 'Recording. Now choose a feeling, or press on the simulation.'
  made.start(1000)
}

// ---------- Touch ----------

let before
const spot = (event) => {
  const box = $('screen').getBoundingClientRect()
  return { x: (event.clientX - box.left) / box.width, y: 1 - (event.clientY - box.top) / box.height }
}
const colour = () => (voice && !audio.paused ? MOODS[voice.mood] : PLAIN)
$('screen').addEventListener('pointermove', (event) => {
  const { x, y } = spot(event)
  // Ink is stirred by a finger that only passes over it. The others answer to a press.
  if (before && running && (kind === 'fluid' || event.buttons)) sim?.touch({ x, y, dx: x - before.x, dy: y - before.y, down: false }, colour())
  before = { x, y }
})
$('screen').addEventListener('pointerdown', (event) => {
  before = spot(event)
  if (running) sim?.touch({ ...before, dx: 0, dy: 0, down: true }, colour())
})
for (const gone of ['pointerleave', 'pointercancel']) $('screen').addEventListener(gone, () => (before = undefined))

// ---------- The page ----------

for (const button of $('kinds').children) button.onclick = () => button.dataset.kind !== kind && open(button.dataset.kind)
$('moods').replaceChildren(...Object.keys(MOODS).map((mood) => {
  const button = document.createElement('button')
  Object.assign(button, { type: 'button', textContent: title(mood), disabled: true, onclick: () => speak(mood) })
  button.dataset.mood = mood
  button.setAttribute('aria-pressed', 'false')
  return button
}))
$('reset').onclick = () => {
  sim?.reset()
  redraw()
}
$('start').onclick = () => {
  running = true
  $('start').hidden = true
  go()
}
document.addEventListener('visibilitychange', go)
new IntersectionObserver(([entry]) => {
  inSight = entry.isIntersecting
  if (inSight) go()
}).observe($('screen'))
const linked = () => {
  const name = location.hash.slice(1)
  return Object.hasOwn(KINDS, OLD[name] ?? name) ? OLD[name] ?? name : undefined
}
if (still.matches) $('start').hidden = false
else running = true
open(linked() ?? 'water')
addEventListener('hashchange', () => {
  const next = linked()
  if (next && next !== kind && !recorder) open(next)
})
go()

try {
  const response = await fetch('/lab/lab.json')
  if (!response.ok) throw new Error(response.status)
  lab = await response.json()
  const menu = $('languages')
  menu.replaceChildren(...languageButtons(Object.keys(lab.languages), lang).map(({ textContent, lang: script, dataset }) => Object.assign(new Option(textContent, dataset.lang), { lang: script })))
  menu.value = lang
  menu.onchange = () => {
    lang = menu.value
    audio.pause()
  }
  menu.disabled = false
  for (const button of $('moods').children) button.disabled = false
} catch {
  $('status').textContent = 'The voices could not be loaded. The simulations still work with your finger.'
}
