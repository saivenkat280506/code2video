/**
 * A playable video. The player (video.html?film=1) shows the picture and speaks; this page has the controls.
 * At a planned moment the player stops by itself, and the simulation opens inside the same picture.
 */
import { WAYS, canSimulate, openSimulation, serious, shown, stepOf } from '/sim-frame.js'
import { LANGUAGES } from '/languages.js'
import { problemsIn, stopAt } from '/play-spec.js'
import { isTeaching, leaveTeacher, offerTeacher } from '/teacher.js'

const $ = (id) => document.getElementById(id)
const film = $('film'), player = $('player'), slider = $('slider')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const WENT = { up: 'goes up', same: 'stays about the same', down: 'goes down' }
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const element = (tag, props = {}, ...children) => {
  const made = Object.assign(document.createElement(tag), props)
  made.append(...children)
  return made
}
const json = async (path) => {
  const response = await fetch(path)
  if (!response.ok) throw new Error('This video could not be opened. Refresh to try again.')
  return response.json()
}

let play, design
/** The running simulation, once its review has passed. */
let sim
/** What the player told about the film: { length, scenes }. */
let reel
/** The moments whose answers the review proved: { ...moment, at, control, meter, goes, target, first, then }, `first` and `then` as measured. */
let moments = []
/** The guesses, by the moment they belong to. */
let guesses = new Map()
/** The moment that is open, and how far it has come: 'ask', 'run' or 'done'. */
let open, phase
let playing = false, at = 0
/** Whether the questions are known not to come. */
let broken = false

const tell = (message) => player.contentWindow?.postMessage({ code2video: 'film', ...message }, location.origin)

// ---------- The film ----------

addEventListener('message', ({ origin, source, data }) => {
  if (origin !== location.origin || source !== player.contentWindow || data?.code2video !== 'film') return
  if (data.is === 'failed') return trouble('This video could not be opened. Refresh to try again.')
  if (data.is === 'blocked') return trouble('Your browser blocked the sound. Tap play again.')
  if (data.is === 'ready') {
    reel = data
    $('line').max = data.length
    $('line').disabled = $('play').disabled = false
    plan()
  }
  at = data.t
  playing = data.playing
  if (playing) {
    // The first tap is made inside the player, so that every browser lets it speak. After that this page has the controls.
    film.dataset.started = ''
    // The keys have to reach this page.
    if (document.activeElement === player) $('play').focus({ preventScroll: true })
    trouble('')
    // The film was started from inside the player while something else was on the stage.
    if (film.dataset.view !== 'film' && data.is === 'time' && !leaving) tell({ do: 'pause' })
  }
  if (data.is === 'stop') {
    const moment = moments.find((m) => Math.abs(m.at - data.t) < 0.01)
    if (moment) begin(moment)
    else tell({ do: 'play' })
  }
  if (data.is === 'ended') finish()
  warm()
  showBar()
})

function showBar() {
  const { view } = film.dataset
  film.classList.toggle('playing', playing)
  $('play').ariaLabel = view === 'end' ? 'Replay' : view === 'stop' ? 'Go on with the video' : playing ? 'Pause' : 'Play'
  if (!reel) return
  $('line').value = at
  $('line').style.setProperty('--at', at / reel.length)
  $('line').setAttribute('aria-valuetext', `${clock(at)} of ${clock(reel.length)}`)
  $('time').value = `${clock(at)} / ${clock(reel.length)}`
}
const trouble = (text) => {
  if ($('trouble').textContent !== text) $('trouble').textContent = text
}

/** True between leaving a stop and the first moment the film moves again. */
let leaving = false
function goOn() {
  leaveTeacher()
  leave()
  leaving = true
  setTimeout(() => (leaving = false), 600)
  tell({ do: 'play' })
}
function seek(t) {
  leave()
  at = t
  tell({ do: 'seek', t })
  warm()
  showBar()
}
function replay() {
  guesses = new Map()
  showStops()
  seek(0)
  goOn()
}
function toggle() {
  if (!reel) return
  if (film.dataset.view === 'end') return replay()
  if (open) return goOn()
  tell({ do: playing ? 'pause' : 'play' })
}
$('play').onclick = $('tap').onclick = toggle
$('line').oninput = () => seek(Number($('line').value))

// ---------- The simulation, tested while the film plays ----------

let beat = 0
async function prepare(file) {
  if (!canSimulate()) throw new Error('this browser cannot run simulations')
  const opened = await openSimulation(file, $('sim'), hear)
  let result
  try {
    result = await opened.review()
    const bad = result.problems.find(serious)
    if (bad) throw new Error(bad)
  } catch (error) {
    opened.close()
    throw error
  }
  sim = opened
  sim.send({ type: 'start' })
  // An experiment that did not come out as it was told is not asked about: a wrong lesson is worse than a short one.
  moments = play.moments.map((moment) => {
    const { set, meter, goes } = design.experiments[moment.experiment]
    const { ok, from, to } = result.experiments[moment.experiment]
    return {
      ...moment, ok, goes, target: set[moment.control], first: from, then: to,
      control: design.controls.find(({ id }) => id === moment.control),
      meter: design.meters.find(({ id }) => id === meter),
    }
  }).filter(({ ok }) => ok)
  if (!moments.length) return giveUp('no experiment did what its question needs')
  plan()
}

/** Puts the stops into the film. It needs both the film and the reviewed simulation, whichever comes last. */
function plan() {
  if (!reel || !sim) return
  for (const moment of moments) moment.at = stopAt(moment, reel.scenes)
  tell({ do: 'stops', stops: moments.map((m) => m.at) })
  showStops()
}

function hear(data) {
  if (data.type === 'beat') {
    beat = performance.now()
    live(data.meters)
  }
  if (data.type === 'failed' && sim) giveUp(data.message)
}
/** The simulation broke. The film does not depend on it, so it goes on without questions. */
function giveUp(reason) {
  broken = true
  console.warn(`The video plays without its questions: ${reason}`)
  const was = open
  sim?.close()
  sim = undefined
  moments = []
  tell({ do: 'stops', stops: [] })
  showStops()
  if (was) goOn()
}

const START = () => Object.fromEntries(design.controls.map(({ id, start }) => [id, start]))
let warmed, moving = false
function move(on) {
  if (moving === on) return
  moving = on
  beat = performance.now()
  sim?.send({ type: 'move', on })
}
/** Everything back to where the review started, so that a change from an earlier stop cannot spoil this one. */
function reset() {
  sim.send({ type: 'set', controls: START() })
  sim.send({ type: 'again' })
  // A simulation that stands still draws itself again only when it is stopped.
  if (!moving) for (const on of [true, false]) sim.send({ type: 'move', on })
}
/** Just before a stop the simulation starts to run out of sight, so it is already going when it is seen. */
function warm() {
  if (open || film.dataset.view !== 'film' || !sim || calm.matches) return
  const next = playing ? moments.find((m) => m.at > at && m.at - at < 2.5) : undefined
  if (next && warmed !== next) {
    reset()
    move(true)
  }
  if (!next && !leaving) move(false)
  warmed = next
}
setInterval(() => {
  if (open && moving && !document.hidden && performance.now() - beat > 5000) giveUp('the simulation stopped answering')
}, 1000)

// ---------- A stop ----------

const unit = (value, of) => (of.unit === '%' ? `${shown(value)}%` : `${shown(value)} ${of.unit}`)
const isOpen = (moment) => open === moment

function view(name) {
  film.dataset.view = name
  $('side').inert = $('under').inert = name === 'film'
  $('asking').hidden = $('trying').hidden = name === 'end'
  $('ending').hidden = $('results').hidden = $('after').hidden = name !== 'end'
  $('next').hidden = name === 'end'
  showBar()
}

function begin(moment) {
  if (warmed !== moment) reset()
  warmed = undefined
  open = moment
  phase = film.dataset.phase = 'ask'
  move(!calm.matches)
  const { control, meter } = moment
  const [x, y] = moment.from ?? [50, 50]
  film.style.setProperty('--x', `${x}%`)
  film.style.setProperty('--y', `${y}%`)
  $('count').textContent = moments.length > 1 ? `Question ${moments.indexOf(moment) + 1} of ${moments.length}` : 'Your turn'
  $('question').textContent = moment.ask
  $('hint').textContent = moment.hint ?? ''
  $('verdict').replaceChildren()
  $('verdict').className = 'verdict'
  $('guesses').replaceChildren(...Object.entries(WAYS).map(([way, text]) => {
    const button = element('button', { type: 'button', textContent: text, onclick: () => guess(way) })
    button.dataset.way = way
    button.ariaPressed = 'false'
    return button
  }))
  say('next', 'Skip', 'skip')
  slider.disabled = true
  Object.assign(slider, { min: control.min, max: control.max, step: stepOf(control) })
  slider.value = control.start
  $('slider-name').textContent = control.label
  $('target').style.setProperty('--at', (moment.target - control.min) / (control.max - control.min))
  showSlider()
  $('meter-name').textContent = meter.label
  const short = (value) => `At ${shown(value)}${control.unit === '%' ? '%' : ''}`
  $('label-before').textContent = short(control.start)
  $('label-after').textContent = short(moment.target)
  $('now').textContent = ''
  const most = Math.max(moment.first, moment.then) * 1.12
  moment.most = most
  $('value-before').textContent = unit(moment.first, meter)
  $('bar-before').style.setProperty('--at', moment.first / most)
  $('value-after').textContent = '?'
  $('bar-after').style.setProperty('--at', 0)
  view('stop')
  $('question').focus({ preventScroll: true })
}
const say = (id, text, className) => Object.assign($(id), { textContent: text, className })

function showSlider() {
  const { control } = open
  $('slider-value').textContent = unit(Number(slider.value), control)
  slider.style.setProperty('--at', (slider.value - control.min) / (control.max - control.min))
  slider.setAttribute('aria-valuetext', $('slider-value').textContent)
}
/** What the running simulation reads now. */
function live(meters) {
  if (!open || !moving) return
  const value = (reading = Number(meters?.[open.meter.id]) || 0)
  $('now').textContent = `now ${unit(value, open.meter)}`
  if (phase === 'run') $('bar-after').style.setProperty('--at', Math.min(1, value / open.most))
}

/** Whether the viewer moved the slider, and how often: every new touch ends a glide that is on its way. */
let touched = false, touches = 0
let sent, reading = 0
function guess(way) {
  phase = film.dataset.phase = 'run'
  touched = false
  guesses.set(open, way)
  for (const button of $('guesses').children) {
    button.disabled = true
    button.ariaPressed = String(button.dataset.way === way)
  }
  slider.disabled = false
  $('verdict').replaceChildren(element('p', { textContent: `Now change it: drag the slider to ${unit(open.target, open.control)}, or watch it move.` }))
  slider.focus({ preventScroll: true })
  move(true)
  glide(open)
}
/** Takes the slider the rest of the way, and shows the answer once the running numbers have got there too, or after some seconds. */
async function glide(moment) {
  const mine = ++touches
  const goes = () => isOpen(moment) && phase === 'run' && touches === mine
  await wait(1300)
  const from = Number(slider.value), far = Math.abs(moment.target - from) / Math.abs(moment.target - moment.control.start)
  const began = performance.now(), long = calm.matches ? 1 : Math.min(1700, 1700 * far)
  for (let p = far ? 0 : 1; p < 1; ) {
    if (!goes()) return
    p = Math.min(1, (performance.now() - began) / long)
    slider.value = from + (moment.target - from) * p * p * (3 - 2 * p)
    change()
    await new Promise(requestAnimationFrame)
  }
  const there = performance.now()
  await wait(1200)
  while (goes() && Math.abs(reading - moment.then) > Math.abs(moment.then) * 0.04 && performance.now() - there < 6000) await wait(100)
  if (goes()) reveal()
}
function change() {
  showSlider()
  const value = Number(slider.value)
  if (sent !== value) sim?.send({ type: 'set', controls: { [open.control.id]: (sent = value) } })
}
const touch = () => {
  if (!open || phase === 'ask') return
  touched = true
  touches++
  change()
}
const release = () => open && phase === 'run' && glide(open)
slider.oninput = slider.onpointerdown = touch
slider.onchange = slider.onpointerup = slider.onpointercancel = release

function reveal() {
  const { goes, meter, control, target, first, then, most } = open
  const right = guesses.get(open) === goes
  phase = film.dataset.phase = 'done'
  for (const button of $('guesses').children) button.classList.toggle('was', button.dataset.way === goes)
  $('verdict').className = `verdict ${right ? 'right' : 'surprise'}`
  // These two numbers and the way between them are what the review measured, wherever the slider is now.
  $('verdict').replaceChildren(
    element('strong', { textContent: right ? 'You were right' : 'A surprise' }),
    element('p', { textContent: `With ${control.label.toLowerCase()} at ${unit(target, control)}, ${meter.label.toLowerCase()} ${WENT[goes]}: ${shown(first)} to ${unit(then, meter)}.` }),
  )
  $('value-after').textContent = unit(then, meter)
  $('bar-after').style.setProperty('--at', then / most)
  say('next', 'Continue', 'all')
  if (!touched) $('next').focus({ preventScroll: true })
  showStops()
}

/** Back to the film, which waits at the same place. */
function leave() {
  if (film.dataset.view === 'film') return
  // A guess counts once its answer has been seen.
  if (phase === 'run') guesses.delete(open)
  const had = $('side').contains(document.activeElement) || $('under').contains(document.activeElement)
  open = phase = undefined
  sent = undefined
  view('film')
  // It keeps moving until it is out of sight.
  setTimeout(() => film.dataset.view === 'film' && !warmed && move(false), 900)
  if (had) $('play').focus({ preventScroll: true })
}
$('next').onclick = goOn

// ---------- The marks, and the end ----------

const outcome = (moment) => {
  if (!guesses.has(moment) || (open === moment && phase !== 'done')) return ''
  return guesses.get(moment) === moment.goes ? 'right' : 'surprise'
}
function showStops() {
  const { length } = moments
  $('marks').replaceChildren(...moments.map((moment, i) => {
    const mark = element('button', { type: 'button', className: outcome(moment), title: moment.ask, ariaLabel: `Go to question ${i + 1}, at ${clock(moment.at)}`, onclick: () => jump(moment) })
    mark.style.setProperty('--at', moment.at / reel.length)
    return mark
  }))
  $('idle-say').textContent = length ? `The film stops ${length === 1 ? 'once' : `${length} times`} and asks you.` : !broken ? 'Press play. The film stops by itself.' : 'On this device the film plays without its questions.'
  $('idle-stops').replaceChildren(...moments.map((moment, i) => element('li', {}, element('button', { type: 'button', onclick: () => jump(moment) }, element('b', { textContent: clock(moment.at) }), element('span', { textContent: { right: 'You were right', surprise: 'A surprise' }[outcome(moment)] ?? `Question ${i + 1}: ${moment.meter.label.toLowerCase()}`, className: outcome(moment) })))))
}
function jump(moment) {
  if (open === moment) return
  tell({ do: 'pause' })
  seek(moment.at)
  begin(moment)
}

function finish() {
  const right = moments.filter((m) => outcome(m) === 'right').length
  const guessed = moments.filter(outcome).length
  $('score').textContent = guessed ? `You guessed ${right} of ${moments.length}` : 'That was the film'
  $('score-say').textContent = !moments.length ? '' : !guessed ? 'Play it again and try the questions.' : right === moments.length ? 'Every one of them right.' : guessed < moments.length ? 'There is still a question to try.' : right ? 'And learned something from the rest.' : 'Surprises are how you learn it.'
  $('results').replaceChildren(...moments.map((moment) => {
    const { control, target, meter, goes, first, then } = moment, how = outcome(moment)
    return element('li', { className: how },
      element('b', { textContent: `${control.label} at ${unit(target, control)}` }),
      element('span', { textContent: how ? `${meter.label} ${WENT[goes]}: ${shown(first)} to ${unit(then, meter)}` : 'You have not tried this one yet' }),
      how ? element('em', { textContent: how === 'right' ? 'You were right' : 'A surprise' }) : element('button', { type: 'button', textContent: 'Try it', onclick: () => jump(moment) }))
  }))
  view('end')
  $('score').focus({ preventScroll: true })
}
$('replay').onclick = replay

// ---------- The teacher ----------

/** Whether the film was running when the viewer turned to the teacher. */
let interrupted = false
/** The film waits, and so does a question with its simulation. */
function hold() {
  interrupted = playing
  if (playing) tell({ do: 'pause' })
  touches++
  move(false)
}
/** Back to the same place: the film goes on, or the same question is there again. */
function resume() {
  if (interrupted && !open) return goOn()
  if (!open) return
  move(!calm.matches || phase !== 'ask')
  if (phase === 'run') glide(open)
}

// ---------- The page ----------

const filled = () => document.fullscreenElement === film || film.classList.contains('filled')
$('full').onclick = async () => {
  if (document.fullscreenElement) return document.exitFullscreen()
  // An iPhone has no full screen for a part of a page, so the film fills the window there.
  if (film.classList.contains('filled') || !film.requestFullscreen) fill(!film.classList.contains('filled'))
  else await film.requestFullscreen().catch(() => fill(true))
}
function fill(on) {
  film.classList.toggle('filled', on)
  document.documentElement.classList.toggle('still', on)
  showFull()
}
const showFull = () => {
  $('full').ariaPressed = String(filled())
  $('full').ariaLabel = filled() ? 'Leave full screen' : 'Full screen'
}
document.addEventListener('fullscreenchange', showFull)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (playing) tell({ do: 'pause' })
    move(false)
  } else if (open && !isTeaching()) move(!calm.matches || phase !== 'ask')
})
document.addEventListener('keydown', (event) => {
  // The teacher's panel is in front of the film and has its own keys.
  if (isTeaching()) return
  if (event.key === 'Escape' && film.classList.contains('filled')) fill(false)
  if (event.key !== ' ' || event.target.closest('button, a, summary')) return
  event.preventDefault()
  // A stop comes by itself, so a key pressed to pause must not skip the question.
  if (!open || phase === 'done') toggle()
})

try {
  const list = await json('/plays/index.json')
  const wanted = new URLSearchParams(location.search).get('open')
  const { id } = list.find((one) => one.id === wanted) ?? list[0]
  if (list.length > 1) {
    $('picks').hidden = false
    $('picks').append(...list.map((one) => element('a', { href: `/play?open=${one.id}`, textContent: one.title, ariaCurrent: one.id === id ? 'true' : 'false' })))
  }
  play = await json(`/plays/${id}.json`)
  $('title').textContent = play.title
  document.title = `${play.title}: a playable video`
  $('open-sim').href = `/simulations?open=${play.sim}`
  player.src = `/video.html?demo=1&film=1&sample=${encodeURIComponent(play.sample)}`
  try {
    const [file, sample] = await Promise.all([json(`/sims/${play.sim}.json`), json(`/samples/${play.sample}.json`)])
    const problems = problemsIn(play, { sample, sim: file })
    if (problems.length) throw new Error(problems.join('; '))
    design = file.design
    film.lang = LANGUAGES[design.language].lang
    $('limits').textContent = design.limits
    offerTeacher({ play: id, language: design.language, opened: hold, closed: resume })
    await prepare(file)
  } catch (error) {
    giveUp(error.message)
  }
} catch (error) {
  trouble(error.message)
}
