/**
 * "How it works" on the home page: what each step really made for one scene of the bees film.
 * Everything shown is read from the film's own files, so nothing here is acted out.
 */
import { knobsOf } from '/knobs.js'

const section = document.getElementById('how')
const stage = document.getElementById('making-stage')
const buttons = [...section.querySelectorAll('.steps button')]
const auto = document.getElementById('making-auto')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const SCENE = 1
const LANGS = ['en', 'hi', 'te', 'ta', 'kn', 'ml', 'mr', 'gu', 'bn', 'pa', 'or']

const el = (tag, className = '', ...children) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children)
  return node
}
const json = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(url))))
let film
const load = () => (film ??= json('/samples/bees.json').catch((error) => ((film = undefined), Promise.reject(error))))
const startOf = ({ scenes }) => scenes.slice(0, SCENE).reduce((sum, { length }) => sum + length, 0)
/** Children that come in one after another. */
const inTurn = (nodes, gap = 90) => nodes.map((node, i) => (node.classList.add('in'), node.style.setProperty('--wait', `${i * gap}ms`), node))

const voice = new Audio()
voice.preload = 'none'
let bars
async function waveform(film) {
  const data = await (await fetch('/samples/bees.mp3')).arrayBuffer()
  const sound = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(data)
  const samples = sound.getChannelData(0)
  const from = startOf(film) * sound.sampleRate
  const size = (film.scenes[SCENE].length * sound.sampleRate) / 72
  const loud = Array.from({ length: 72 }, (_, i) => {
    let sum = 0
    for (let n = Math.floor(from + i * size); n < from + (i + 1) * size; n++) sum += (samples[n] ?? 0) ** 2
    return Math.sqrt(sum / size)
  })
  const top = Math.max(...loud) || 1
  return loud.map((value) => value / top)
}

const SHOW = {
  async director(film) {
    const { heading, narration, visual, items } = film.board.scenes[SCENE]
    return inTurn([
      el('p', 'm-topic', el('small', '', 'The film'), film.board.title),
      el('p', 'm-say', el('small', '', 'What the voice says'), narration),
      el('p', 'm-row', el('small', '', 'On the screen'), ...[heading, ...items].map((t) => el('b', '', t))),
      el('p', 'm-draw', el('small', '', 'What to draw'), visual),
    ], 260)
  },
  async check(film) {
    return inTurn(film.board.checks.map(({ name, ok, confidence }) => {
      const meter = el('i')
      meter.style.setProperty('--to', `${confidence * 100}%`)
      return el('p', 'm-check', el('b', '', name), el('span', '', `${ok ? 'Fine' : 'Look again'}, ${Math.round(confidence * 100)}% sure`), meter)
    }), 220)
  },
  async voice(film) {
    bars ??= await waveform(film)
    const wave = el('div', 'm-wave', ...bars.map((h) => {
      const bar = el('i')
      bar.style.height = `${Math.max(3, h * 100)}%`
      return bar
    }))
    wave.setAttribute('aria-hidden', 'true')
    const play = el('button', 'sound', 'Hear it')
    play.type = 'button'
    const start = startOf(film)
    const { length } = film.scenes[SCENE]
    const paint = () => {
      const done = voice.paused ? 0 : (voice.currentTime - start) / length
      ;[...wave.children].forEach((bar, i) => bar.classList.toggle('on', i / 72 < done))
      if (voice.currentTime >= start + length) voice.pause()
      if (!voice.paused && play.isConnected) requestAnimationFrame(paint)
    }
    voice.onplay = () => ((play.textContent = 'Stop'), paint())
    voice.onpause = () => ((play.textContent = 'Hear it'), paint())
    play.onclick = () => {
      stopAuto()
      if (!voice.paused) return voice.pause()
      if (!voice.src) voice.src = '/samples/bees.mp3'
      const go = () => ((voice.currentTime = start), voice.play().catch(() => {}))
      if (voice.readyState) go()
      else voice.addEventListener('loadedmetadata', go, { once: true }), voice.load()
    }
    return [wave, el('p', 'm-say', film.board.scenes[SCENE].narration), play]
  },
  async captions(film) {
    const { words } = film.scenes[SCENE]
    const rows = []
    for (let i = 0; i < words.length; i += 5) rows.push(words.slice(i, i + 5))
    return inTurn(rows.map((row) => el('div', 'm-words', ...row.map(({ text, start, end }) => {
      const word = el('span', '', el('b', '', text), el('small', '', `${start.toFixed(2)} s`))
      word.style.flexGrow = String(Math.max(0.25, end - start))
      return word
    }))), 240)
  },
  async coder(film) {
    const { animation } = film.scenes[SCENE].code
    const list = el('ol', 'm-code', ...inTurn(animation.split(/(?<=\));\s*(?=tl\.)|\n/).filter((line) => line.trim()).slice(0, 13).map((line) => el('li', '', line.trim())), 110))
    return [list, el('p', 'm-note', `${(animation.length + film.scenes[SCENE].code.stage.length).toLocaleString('en-IN')} letters of code draw and move this scene. ${knobsOf(animation).length} of its numbers can be changed above.`)]
  },
  async review(film) {
    const picture = Object.assign(el('img', 'm-picture'), { src: '/images/making-bees.jpg', width: 960, height: 540, alt: 'The finished scene: a bee drinking nectar from a flower' })
    return [...inTurn(film.scenes[SCENE].log.map((entry) => {
      const [attempt, ...said] = entry.split(': ')
      const good = /no problems found/.test(entry)
      return el('p', `m-try ${good ? 'good' : 'bad'}`, el('b', '', attempt), el('span', '', good ? 'No problems found' : `Sent back: ${said.join(': ')}`))
    }), 700), ...inTurn([picture]).map((node) => (node.style.setProperty('--wait', '1100ms'), node))]
  },
  async translate(film) {
    const lines = await Promise.all(LANGS.map(async (lang) => {
      const text = lang === 'en' ? film.board.scenes[SCENE].narration : (await json(`/samples/bees.${lang}.json`)).board.scenes[SCENE].narration
      const line = el('li', '', text)
      line.lang = lang
      return line
    }))
    return [el('ul', 'm-langs', ...inTurn(lines, 110))]
  },
}

let turn = 0
async function show(name) {
  const mine = ++turn
  voice.pause()
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.step === name))
  const button = buttons.find((b) => b.dataset.step === name)
  // On a phone the steps are one row that slides, and only that row should move.
  const row = section.querySelector('.steps')
  row.scrollTo({ left: button.parentElement.offsetLeft - row.offsetLeft - 14, behavior: calm.matches ? 'auto' : 'smooth' })
  let made
  try {
    made = await SHOW[name](await load())
  } catch {
    made = [el('p', 'm-note', 'This part could not be loaded. Choose the step again to retry.')]
  }
  if (mine !== turn) return
  const says = button.parentElement.querySelector('p').textContent
  stage.dataset.step = name
  stage.replaceChildren(el('p', 'm-says', says), ...made)
}

let timer
let seen = false
let going = !calm.matches
function plan() {
  clearTimeout(timer)
  auto.textContent = going ? 'Pause' : 'Play the steps'
  if (going && seen) timer = setTimeout(next, 5200)
}
async function next() {
  const at = buttons.findIndex((b) => b.getAttribute('aria-pressed') === 'true')
  await show(buttons[(at + 1) % buttons.length].dataset.step)
  plan()
}
function stopAuto() {
  going = false
  plan()
}
for (const button of buttons)
  button.addEventListener('click', () => {
    stopAuto()
    show(button.dataset.step)
  })
auto.addEventListener('click', () => {
  going = !going
  if (going) next()
  else plan()
})
new IntersectionObserver(([{ isIntersecting }]) => {
  if (isIntersecting && !seen && !stage.dataset.step) show('director')
  seen = isIntersecting
  if (!seen) voice.pause()
  plan()
}, { threshold: 0.25 }).observe(section.querySelector('.making'))
