/** The Simulation Lab: shows one simulation at a time and turns a voice clip into the numbers that push it. */
import { measure } from '/feel.js'
import { languageButtons } from '/langs.js'
import { flock } from '/sim-flock.js'
import { fluid } from '/sim-fluid.js'
import { waves } from '/sim-waves.js'

const $ = (id) => document.getElementById(id)
const HOP = 0.04
const KINDS = {
  fluid: {
    make: fluid, name: 'Ink in water', slide: ['Thin', 'Thick'], start: 0.12,
    about: 'Drag through it and it swirls on by itself. Make it thicker and the swirls die, as in honey.',
    science: 'The fluid follows the Navier-Stokes equations: ink is carried along, whirls spin on, and pressure keeps the water from piling up. The method is Jos Stam’s “Stable Fluids” from 1999.',
  },
  waves: {
    make: waves, name: 'Two ripples meet', slide: ['Close together', 'Far apart'], start: 0.45,
    about: 'Two points move the water together. Where the waves meet they add up, or cancel into calm lines. Tap to drop a stone.',
    science: 'The water follows the wave equation: each point is pulled towards the height of its neighbours. A higher voice makes shorter waves, which is also true of sound.',
  },
  flock: {
    make: flock, name: 'Birds without a leader', slide: ['Loose', 'Close'], start: 0.4,
    about: '850 birds, and none is in charge. Tap to startle them, or try a shout.',
    science: 'Each bird does three things: keep a little space, fly the way its neighbours fly, and stay near them. The flock appears by itself. Craig Reynolds described these rules in 1987.',
  },
}
const MOODS = {
  calm: [0.16, 0.62, 0.95], happy: [1, 0.66, 0.08], sad: [0.26, 0.36, 1], angry: [1, 0.16, 0.08],
  fear: [0.62, 0.22, 0.95], confused: [0.5, 0.86, 0.16], whisper: [0.62, 0.72, 0.86], shout: [1, 0.38, 0.05],
}
/** The colours of the breeze, when no voice speaks. */
const BREEZE = [[1, 0.36, 0.04], [0.16, 0.2, 0.95], [1, 0.62, 0.04]]
const title = (word) => word[0].toUpperCase() + word.slice(1)
const still = matchMedia('(prefers-reduced-motion: reduce)')
const audio = new Audio()
audio.crossOrigin = 'anonymous'
let lab, lang = 'hi', kind, sim, canvas, running = false, inSight = true, last = 0, clock = 0
/** The clip that plays: { mood, loud, pitch, usual }. */
let voice
let quiet = 0
/** 1, or less on a device that is too slow for the full size. */
let detail = 1
let ticking = false, slow = 0, frames = 0

function open(next) {
  kind = next
  const about = KINDS[kind]
  for (const button of $('kinds').children) button.setAttribute('aria-pressed', String(button.dataset.kind === kind))
  $('name').textContent = about.name
  $('about').textContent = about.about
  $('science').textContent = about.science
  $('slide-name').textContent = about.slide.join(' to ')
  $('slide').value = about.start
  canvas = Object.assign(document.createElement('canvas'), { width: 1280 * detail, height: 720 * detail })
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', `${about.name}, a moving simulation`)
  $('screen').replaceChildren(canvas)
  sim = undefined
  try {
    sim = about.make(canvas, detail)
  } catch (error) {
    console.error(error)
  }
  $('say').hidden = !!sim
  if (!sim) $('say').textContent = 'This device cannot calculate this one in the browser. Try Birds.'
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    const lost = kind
    setTimeout(() => kind === lost && open(lost), 500)
  }, { once: true })
  quiet = slow = frames = 0
  history.replaceState(null, '', kind === 'fluid' ? location.pathname : `#${kind}`)
}

/** What the voice does now. Without one, a soft breeze keeps the picture from standing still. */
function hear(dt) {
  if (voice && !audio.paused) {
    quiet = 0
    const at = Math.min(voice.loud.length - 1, Math.floor(audio.currentTime / HOP))
    const db = voice.loud[at]
    const loud = Math.min(1, Math.max(0, (db + 42) / 32))
    const hz = voice.pitch[at]
    // The gaps between voiced sounds keep the pitch before them. Only a clip without tone is breath.
    if (hz) voice.tone = Math.min(1, Math.max(-1, Math.log2(hz / voice.usual) * 1.3))
    return { loud, tone: voice.breath ? 0 : voice.tone, breath: voice.breath, colour: MOODS[voice.mood] }
  }
  quiet += dt
  const n = Math.floor(clock / 7) % BREEZE.length, k = Math.max(0, ((clock / 7) % 1) * 4 - 3)
  return {
    loud: quiet > 1.2 ? 0.26 + 0.12 * Math.sin(clock * 0.9) : 0,
    tone: 0.45 * Math.sin(clock * 0.5), breath: false,
    colour: BREEZE[n].map((c, i) => c + (BREEZE[(n + 1) % BREEZE.length][i] - c) * k),
  }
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
  const sound = hear(dt)
  sim?.step(dt, clock, sound, Number($('slide').value))
  const heard = voice && !audio.paused
  $('loud').style.setProperty('--at', heard ? sound.loud : 0)
  $('tone').style.setProperty('--at', heard && !sound.breath && sound.loud > 0.05 ? (sound.tone + 1) / 2 : 0)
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
  $('status').textContent = 'Recording. Now choose a feeling, or stir it yourself.'
  made.start(1000)
}

// ---------- Touch ----------

let before
$('screen').addEventListener('pointermove', (event) => {
  const box = $('screen').getBoundingClientRect()
  const x = (event.clientX - box.left) / box.width, y = 1 - (event.clientY - box.top) / box.height
  if (before && running && (kind === 'fluid' || event.buttons)) sim?.touch({ x, y, dx: x - before.x, dy: y - before.y }, voice && !audio.paused ? MOODS[voice.mood] : [1, 0.42, 0.08])
  before = { x, y }
})
$('screen').addEventListener('pointerdown', (event) => {
  const box = $('screen').getBoundingClientRect()
  before = { x: (event.clientX - box.left) / box.width, y: 1 - (event.clientY - box.top) / box.height }
  if (running) sim?.touch({ ...before, dx: 0, dy: 0.012 }, [1, 0.42, 0.08])
})
$('screen').addEventListener('pointerleave', () => (before = undefined))

// ---------- The page ----------

for (const button of $('kinds').children) button.onclick = () => button.dataset.kind !== kind && open(button.dataset.kind)
$('moods').replaceChildren(...Object.keys(MOODS).map((mood) => {
  const button = document.createElement('button')
  Object.assign(button, { type: 'button', textContent: title(mood), disabled: true, onclick: () => speak(mood) })
  button.dataset.mood = mood
  button.setAttribute('aria-pressed', 'false')
  return button
}))
$('reset').onclick = () => sim?.reset()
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
const wanted = location.hash.slice(1)
open(Object.hasOwn(KINDS, wanted) ? wanted : 'fluid')
addEventListener('hashchange', () => {
  const next = location.hash.slice(1)
  if (Object.hasOwn(KINDS, next) && next !== kind && !recorder) open(next)
})
if (still.matches) $('start').hidden = false
else running = true
go()

try {
  const response = await fetch('/lab/lab.json')
  if (!response.ok) throw new Error(response.status)
  lab = await response.json()
  const choose = (code) => {
    lang = code
    audio.pause()
    for (const button of $('languages').children) button.setAttribute('aria-pressed', String(button.dataset.lang === code))
  }
  $('languages').replaceChildren(...languageButtons(Object.keys(lab.languages), lang, choose))
  for (const button of $('moods').children) button.disabled = false
} catch {
  $('status').textContent = 'The voices could not be loaded. The simulations still work with your finger.'
}
