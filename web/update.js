import { AVATARS, drawAvatar, poseOf } from '/avatar.js'

/**
 * The five presenters of the big update. They stand on one canvas, and the one that is pressed says the first
 * sentence of the bees film with its real recording. Nothing is loaded for a voice before the first press.
 */

const $ = (id) => document.getElementById(id)
const cast = $('up-cast')
const canvas = $('up-canvas')
const pen = canvas.getContext('2d')
const bubble = $('up-says')
const buttons = [...cast.querySelectorAll('button')]
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const order = buttons.map((button) => AVATARS.findIndex(({ id }) => id === button.dataset.presenter))

/** The one that speaks, or that is about to: { index, words, track, source, began }. */
let now
/** How far each has stepped forward, 0 to 1. */
const forward = buttons.map(() => 0)
let context
let seen = false
let frame = 0
let last = 0

// ---------- Drawing ----------

const heard = () => (now?.source ? Math.max(0, context.currentTime - now.began - (context.outputLatency || 0)) : 0)

function fit() {
  const dots = Math.min(2, devicePixelRatio || 1)
  const width = Math.round(canvas.clientWidth * dots)
  const height = Math.round(canvas.clientHeight * dots)
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  draw(performance.now())
}

function draw(time) {
  const { width, height } = canvas
  if (!width || !height) return
  const step = Math.min(0.1, (time - last) / 1000)
  last = time
  const still = calm.matches
  const speaker = now?.source ? now.index : -1
  pen.clearRect(0, 0, width, height)
  // The canvas is a little wider than the row, so that no elbow is cut off at its ends.
  const spare = (width * canvas.offsetLeft) / canvas.clientWidth
  const cell = (width + 2 * spare) / buttons.length
  // They stand close together, and the one in front has room to grow.
  const size = Math.min(cell * 1.58, height * 0.91)
  buttons.forEach((_, i) => {
    const goal = i === speaker ? 1 : 0
    forward[i] = still ? goal : forward[i] + (goal - forward[i]) * Math.min(1, step * 9)
  })
  // The speaker is drawn last, in front of its friends.
  for (const i of buttons.map((_, i) => i).sort((a, b) => forward[a] - forward[b])) {
    // Each has its own clock, or they would all blink at once. While one speaks, its friends smile.
    const pose =
      i === speaker
        ? poseOf(now.track, heard(), { still })
        : poseOf(undefined, still ? 0 : time / 1000 + i * 7.3, { still, greet: hello(i, time), ...(speaker >= 0 && { mood: 'happy' }) })
    const big = size * (1 + forward[i] * 0.098)
    drawAvatar(pen, AVATARS[order[i]].id, pose, { x: cell * (i + 0.5) - spare - big / 2, y: height - big, size: big })
  }
}

/** When they were first seen. They wave one after the other, once. */
let met
function hello(i, time) {
  if (!seen) return undefined
  met ??= time
  const since = (time - met) / 1000 - 0.5 - i * 0.28
  return since >= 0 && since < 1.3 ? since : undefined
}

function tick(time) {
  frame = 0
  // Thirty pictures a second are enough for breathing. A mouth gets all of them.
  if (now?.source || time - last > 30) draw(time)
  if (now?.source) follow()
  run()
}
/** Asks for the next picture, but only while somebody can see it, and something moves. */
function run() {
  if (!frame && seen && !document.hidden && (!calm.matches || now?.source)) frame = requestAnimationFrame(tick)
}

// ---------- Speaking ----------

const loaded = new Map()
/** The recording of a language: its sound, the mouth, and the words of the first sentence. Loaded once. */
function load(lang) {
  if (!loaded.has(lang)) {
    const name = `/samples/bees${lang === 'en' ? '' : `.${lang}`}`
    const get = async (url) => {
      const response = await fetch(url)
      if (!response.ok) throw new Error('The voice could not be loaded.')
      return response
    }
    const made = (async () => {
      const [{ trackOf }, film, sound] = await Promise.all([import('/presenter.js'), get(`${name}.json`).then((r) => r.json()), get(`${name}.mp3`).then((r) => r.blob())])
      const [track, voice] = await Promise.all([trackOf(async () => sound), sound.arrayBuffer().then((data) => context.decodeAudioData(data))])
      const all = film.scenes[0].words
      const count = all.findIndex(({ text }) => /[.!?।॥…]["'”’)»]*$/.test(text)) + 1 || all.length
      const words = all.slice(0, count)
      return { words, track, voice, end: pauseAfter(track, words.at(-1).end) }
    })()
    loaded.set(lang, made)
    // A file that did not arrive is asked for again at the next press.
    made.catch(() => loaded.delete(lang))
  }
  return loaded.get(lang)
}
/** Some word times are only close, so the voice stops in the first real pause after the sentence. */
function pauseAfter({ hop, open }, end) {
  for (let i = Math.max(0, Math.floor((end - 0.1) / hop)); i < (end + 0.5) / hop; i++) if (open.slice(i, i + 5).every((n) => n < 0.04)) return (i + 4) * hop
  return end + 0.1
}

function stop() {
  const { source } = now ?? {}
  now = undefined
  if (source) {
    source.onended = null
    try {
      source.stop()
    } catch {
      // The source may already have ended.
    }
  }
  // The sound of a phone goes back to how it was, so that the microphone works.
  if (navigator.audioSession) navigator.audioSession.type = 'auto'
  for (const button of buttons) button.ariaPressed = 'false'
  bubble.hidden = true
  $('up-hint').style.visibility = ''
  if (calm.matches && seen) draw(performance.now())
}

/** Shows a sentence over the presenter `index`. */
function say(index, parts, lang) {
  bubble.replaceChildren(...parts)
  bubble.lang = lang
  bubble.hidden = false
  $('up-hint').style.visibility = 'hidden'
  place(index)
  // The letters of a language arrive a moment later, and may be wider.
  document.fonts.ready.then(() => !bubble.hidden && now?.index === index && place(index))
}
function place(index) {
  // Sentences differ in length: a long one gets smaller letters before it covers the links above.
  bubble.style.fontSize = ''
  const top = cast.closest('.update').querySelector('.up-head').getBoundingClientRect().bottom
  for (let size = parseFloat(getComputedStyle(bubble).fontSize); size > 13 && bubble.getBoundingClientRect().top < top; size -= 0.5) bubble.style.fontSize = `${size - 0.5}px`
  const talk = bubble.parentElement
  const room = talk.clientWidth
  const middle = cast.getBoundingClientRect().left - talk.getBoundingClientRect().left + (cast.clientWidth / buttons.length) * (index + 0.5)
  const left = Math.max(0, Math.min(room - bubble.offsetWidth, middle - bubble.offsetWidth / 2))
  bubble.style.setProperty('--left', `${left}px`)
  bubble.style.setProperty('--tail', `${middle - left}px`)
}
/** The words turn white as they are spoken. */
function follow() {
  const t = heard()
  now.words.forEach(({ start }, i) => bubble.children[i]?.classList.toggle('said', t >= start - 0.05))
}

async function speak(index) {
  const again = now?.index === index
  stop()
  if (again) return
  // The film and every other voice on the page stop first.
  document.dispatchEvent(new CustomEvent('voice', { detail: 'presenter' }))
  const button = buttons[index]
  const mine = (now = { index })
  button.ariaPressed = 'true'
  // Safari only allows sound that begins inside the press, so this comes before anything that waits.
  if (navigator.audioSession) navigator.audioSession.type = 'playback'
  try {
    context ??= new AudioContext()
    const ready = context.resume()
    const { words, track, voice, end } = await load(button.dataset.lang)
    await ready
    // Somebody else was pressed while this one was loading.
    if (now !== mine) return
    const source = new AudioBufferSourceNode(context, { buffer: voice })
    const loud = new GainNode(context)
    source.connect(loud).connect(context.destination)
    const began = context.currentTime + 0.03
    loud.gain.setValueAtTime(1, began + end - 0.06)
    loud.gain.linearRampToValueAtTime(0, began + end)
    source.onended = () => now === mine && stop()
    source.start(began, 0, end)
    Object.assign(mine, { source, words, track, began })
    say(index, words.map(({ text }) => Object.assign(document.createElement('span'), { textContent: `${text} ` })), button.dataset.lang)
    last = performance.now()
    run()
  } catch {
    if (now !== mine) return
    stop()
    say(index, ['The voice did not load. Press again.'], 'en')
  }
}
buttons.forEach((button, index) => button.addEventListener('click', () => speak(index)))
document.addEventListener('voice', ({ detail }) => detail !== 'presenter' && stop())

// ---------- Only while it is seen ----------

document.addEventListener('visibilitychange', () => (document.hidden ? stop() : run()))
calm.addEventListener('change', () => {
  draw(performance.now())
  run()
})
new IntersectionObserver(([entry]) => {
  seen = entry.isIntersecting
  if (seen) run()
  else if (now) stop()
}).observe(cast)
new ResizeObserver(() => {
  // The bubble would point at the wrong one in a window of another width.
  if (now?.source) place(now.index)
  fit()
}).observe(cast)
