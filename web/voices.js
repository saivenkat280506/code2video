/** Voice Lab: one sentence acted in eight feelings, drawn and counted from /lab/lab.json. */
import { languageButtons } from '/langs.js'
import { setWorld } from '/world.js'
import { LANGUAGES, codeOf } from '/languages.js'

const $ = (id) => document.getElementById(id)
const W = 320
const H = 120
const still = matchMedia('(prefers-reduced-motion: reduce)')
const cards = [...$('moods').children]
const audio = new Audio()
const warmed = new Set()
let data
let lang = 'hi'
let mood = null
let playing = false
let queue = false
let token = 0
let frame = 0

const title = (word) => word[0].toUpperCase() + word.slice(1)
const clip = (name) => `/lab/${lang}-${name}.mp3`
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}
const signed = (value, digits = 1) => {
  const text = Math.abs(value).toFixed(digits)
  return (Number(text) === 0 ? '' : value > 0 ? '+' : '−') + text
}
const percent = (value) => `${Math.round(value * 100)}%`

/** The same pitch (semitones) and time scales for all eight takes of a language. A whisper has too little voice to set the range. */
function scales(takes) {
  const hz = data.moods.filter((m) => m !== 'whisper').flatMap((m) => takes[m].curve.filter(Boolean))
  const min = Math.min(...hz)
  const max = Math.max(...hz)
  const low = Math.log2(min)
  const high = Math.log2(max)
  return {
    min,
    max,
    secs: Math.max(...data.moods.map((m) => takes[m].secs)),
    y: (value) => H - 6 - ((Math.log2(value) - low) / (high - low || 1)) * (H - 12),
  }
}

function drawing(take, calm, scale) {
  const width = (take.secs / scale.secs) * W
  const x = (i, n) => ((i / (n - 1)) * width).toFixed(1)
  const top = take.wave.map((v, i) => `${x(i, take.wave.length)} ${(H / 2 - (v * H) / 2).toFixed(1)}`)
  const bottom = take.wave.map((v, i) => `${x(i, take.wave.length)} ${(H / 2 + (v * H) / 2).toFixed(1)}`).reverse()
  let pitch = ''
  // Only a whisper can fall outside the scale: those stray readings are left out rather than pinned to the edge.
  const curve = take.curve.map((hz) => (hz >= scale.min && hz <= scale.max ? hz : null))
  curve.forEach((hz, i) => {
    if (!hz) return
    const point = `${x(i, curve.length)} ${scale.y(hz).toFixed(1)}`
    // A lone point still shows, as a dot.
    pitch += curve[i - 1] ? `L${point}` : `M${point}h0`
  })
  const base = scale.y(calm.pitch).toFixed(1)
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="loud" d="M${top.join('L')}L${bottom.join('L')}Z"/><path class="base" d="M0 ${base}H${W}"/><path class="pitch" d="${pitch}"/></svg>`
}

function figure(name, take) {
  if (name === 'calm') return 'the baseline'
  if (name === 'whisper') return `${percent(take.voiced)} voiced, ${signed(take.loud)} dB`
  return `${signed(take.above)} semitones`
}

function draw() {
  const { line, takes } = data.languages[lang]
  const scale = scales(takes)
  $('line').textContent = line
  $('line').lang = lang
  for (const card of cards) {
    const name = card.dataset.mood
    const take = takes[name]
    card.innerHTML = `<span class="head"><span class="icon" aria-hidden="true"></span><b>${title(name)}</b><small>${figure(name, take)}</small></span><span class="plot">${drawing(take, takes.calm, scale)}<i class="playhead" style="--end:${take.secs / scale.secs}"></i></span>`
    card.disabled = false
  }
  for (const button of $('languages').children) button.setAttribute('aria-pressed', String(button.dataset.lang === lang))
  mark()
}

function mark() {
  for (const card of cards) {
    const current = card.dataset.mood === mood
    card.classList.toggle('current', current)
    card.classList.toggle('playing', current && playing)
    card.setAttribute('aria-pressed', String(current && playing))
  }
  $('all').textContent = queue ? 'Stop' : 'Play all eight'
}

function stop() {
  token++
  playing = queue = false
  cancelAnimationFrame(frame)
  audio.pause()
  mark()
}

function follow() {
  const card = cards.find((c) => c.dataset.mood === mood)
  const head = card.querySelector('.playhead')
  if (!still.matches && audio.duration) head.style.left = `${(audio.currentTime / audio.duration) * head.style.getPropertyValue('--end') * 100}%`
  frame = requestAnimationFrame(follow)
}

async function play(name) {
  const mine = ++token
  dispatchEvent(new Event('lab:play'))
  cancelAnimationFrame(frame)
  mood = name
  playing = true
  // The page takes the colour of the feeling that is heard.
  const card = cards.find((c) => c.dataset.mood === name)
  setWorld({ pattern: 'sound', bg: getComputedStyle(card).getPropertyValue('--mood').trim() }, card)
  $('status').textContent = ''
  mark()
  for (const head of document.querySelectorAll('.playhead')) head.style.left = '0'
  audio.src = clip(name)
  try {
    await audio.play()
    if (mine === token) follow()
  } catch {
    // A newer choice interrupts an older one; only a real failure is worth saying.
    if (mine !== token) return
    stop()
    $('status').textContent = 'This clip could not be played. Please try again.'
  }
}

addEventListener('game:play', stop)

audio.addEventListener('ended', () => {
  if (!playing) return
  const next = queue && data.moods[data.moods.indexOf(mood) + 1]
  if (next) play(next)
  else stop()
})

function warm(name) {
  const src = clip(name)
  if (warmed.has(src)) return
  warmed.add(src)
  fetch(src).catch(() => warmed.delete(src))
}

for (const card of cards) {
  card.addEventListener('click', () => {
    const same = playing && mood === card.dataset.mood
    stop()
    if (!same) play(card.dataset.mood)
  })
  card.addEventListener('pointerenter', () => data && warm(card.dataset.mood))
  card.addEventListener('focus', () => data && warm(card.dataset.mood))
}
$('all').addEventListener('click', () => {
  if (queue) return stop()
  stop()
  queue = true
  play(data.moods[0])
})

function choose(code) {
  if (code === lang) return
  lang = code
  draw()
  dispatchEvent(new CustomEvent('lab:language', { detail: lang }))
  if (playing) play(mood)
}

function changed() {
  const all = Object.values(data.languages)
  const of = (name, key) => all.map((l) => l.takes[name][key])
  const takes = all.flatMap((l) => data.moods.map((m) => l.takes[m]))
  $('shout-up').textContent = signed(mean(of('shout', 'above')))
  const facts = [
    ['Whisper', `${percent(mean(of('whisper', 'voiced')))} voiced`, `against ${percent(mean(of('calm', 'voiced')))} for calm, and ${signed(mean(of('whisper', 'loud')))} dB. Pitch is left out: there is hardly any voiced sound to measure it on.`],
    ['Angry', `${signed(mean(of('angry', 'above')))} semitones`, 'above calm on average.'],
    ['Sad', `${signed(mean(of('sad', 'above')))} semitones`, 'against calm: the voice drops.'],
    ['Words kept', `${takes.filter((t) => t.off <= 0.05).length} of ${takes.length}`, `takes came back word for word from Sarvam's speech-to-text, allowing 5% for spelling. ${takes.filter((t) => t.off === 0).length} matched exactly.`],
    ['Time to make', `${(median(takes.map((t) => t.took)) / 1000).toFixed(2)} s`, 'for one take, the median.'],
  ]
  $('facts').innerHTML = facts.map(([term, value, rest]) => `<div><dt>${term}</dt><dd><strong>${value}</strong> ${rest}</dd></div>`).join('')
}

function table() {
  const moods = data.moods.filter((m) => m !== 'calm')
  const rows = Object.entries(data.languages)
  const most = Math.max(...rows.flatMap(([, l]) => moods.filter((m) => m !== 'whisper').map((m) => Math.abs(l.takes[m].above))))
  const cell = (take, name) => {
    if (name === 'whisper') return `<td class="share">${percent(take.voiced)}</td>`
    const heat = ((Math.abs(take.above) / most) * 0.55).toFixed(2)
    return `<td style="background:rgba(${take.above < 0 ? '61,100,190' : '223,91,23'},${heat})">${signed(take.above)}</td>`
  }
  $('table').innerHTML = `<thead><tr><th scope="col">Language</th>${moods.map((m) => `<th scope="col">${title(m)}${m === 'whisper' ? '<small>voiced</small>' : ''}</th>`).join('')}</tr></thead><tbody>${rows
    .map(([code, l]) => `<tr><th scope="row">${LANGUAGES[codeOf(code)].name}</th>${moods.map((m) => cell(l.takes[m], m)).join('')}</tr>`)
    .join('')}</tbody>`

  // The weakest whispers: those that keep more voice than the average.
  const share = rows.map(([code, l]) => [LANGUAGES[codeOf(code)].name, l.takes.whisper.voiced]).sort((a, b) => b[1] - a[1])
  const average = mean(share.map(([, v]) => v))
  const weak = share.filter(([, v]) => v > average).map(([name, v]) => `${name} (${percent(v)})`)
  $('feedback').innerHTML = `<strong>Worth knowing:</strong> how much a whisper whispers depends on the speaker. More voiced sound is left in ${new Intl.ListFormat('en').format(weak)} than the ${percent(average)} average.`
}

try {
  const response = await fetch('/lab/lab.json')
  if (!response.ok) throw new Error(response.status)
  data = await response.json()
  $('languages').replaceChildren(...languageButtons(Object.keys(data.languages), lang, choose))
  draw()
  changed()
  table()
  $('all').disabled = false
} catch {
  $('status').textContent = 'Couldn’t load the measurements. Refresh to try again.'
}
