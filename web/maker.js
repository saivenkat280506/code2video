/** Builds a simulation from a question: the plan, the code, Self Review's tests, and the page to experiment on. */
import { guestHeaders } from '/guest.js'
import { languageButtons, languagesOf } from '/langs.js'
import { LANGUAGES, codeOf } from '/languages.js'
import { canSimulate, openSimulation } from '/sim-frame.js'

const $ = (id) => document.getElementById(id)
const ATTEMPTS = 3
const WAYS = { up: 'Goes up', same: 'Stays the same', down: 'Goes down' }
/** Problems that make a simulation useless or untrue. Others are small flaws. */
const serious = (problem) => /not a number|too slow|almost blank|nothing moves|changes nothing|did not answer|could not start|^error/.test(problem)
const score = (problems) => problems.length + 10 * problems.filter(serious).length
const element = (tag, props = {}, ...children) => {
  const made = Object.assign(document.createElement(tag), props)
  made.append(...children)
  return made
}
const shown = (value) => {
  const size = Math.abs(value)
  return value.toLocaleString('en-IN', { maximumFractionDigits: size >= 100 ? 0 : size >= 10 ? 1 : 2 })
}

/** A round step for a slider, small enough that its start value is one of the stops. */
const stepOf = ({ min, max, start }) => {
  const steps = [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01].filter((step) => (max - min) / step >= 20)
  const fits = (value, step) => Math.abs(value / step - Math.round(value / step)) < 1e-6
  return steps.find((step) => fits(start - min, step) && fits(max - min, step)) ?? 'any'
}

let run, live, language = 'en-IN'

async function post(path, body, signal) {
  const response = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...guestHeaders() }, body: JSON.stringify(body), signal })
  const reply = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(reply.error ?? 'Something went wrong. Please try again.')
  return reply
}
const work = (text, bad = false) => {
  $('work').textContent = text
  $('work').classList.toggle('bad', bad)
}
function begin() {
  run?.abort()
  live?.close()
  live = undefined
  $('made').hidden = true
  $('made-tank').replaceChildren()
  run = new AbortController()
  return run.signal
}

/** Opens the code out of sight and tests it. What cannot even start is a problem for the next attempt. */
async function test(design, code, signal) {
  const heard = { on: undefined }
  try {
    const opened = await openSimulation({ design, code }, $('made-tank'), (data) => heard.on?.(data), signal)
    try {
      const { problems, experiments } = await opened.review()
      return { code, opened, heard, problems, experiments }
    } catch (error) {
      opened.close()
      throw error
    }
  } catch (error) {
    if (signal.aborted) throw error
    return { code, problems: [`error: ${error.message}`], experiments: [] }
  }
}

async function build(topic) {
  const signal = begin()
  $('build').disabled = true
  const log = []
  try {
    work('Sarvam 105B is planning what you can change and measure')
    const { design, ticket } = await post('simulate', { topic, language }, signal)
    let best
    for (let attempt = 1; attempt <= ATTEMPTS && best?.problems.length !== 0; attempt++) {
      work(best ? `Self Review found ${best.problems.length === 1 ? 'a problem' : `${best.problems.length} problems`}. Fixing the code` : `Writing “${design.title}” as code`)
      let next
      try {
        const { code } = await post('simulate-code', { design, ticket, ...(best ? { previous: best.code, problems: best.problems.map((x) => x.slice(0, 400)) } : {}) }, signal)
        work('Self Review is running every experiment')
        next = await test(design, code, signal)
      } catch (error) {
        if (signal.aborted) throw error
        log.push(`Attempt ${attempt}: ${error.message}`)
        if (!best && attempt === ATTEMPTS) throw error
        continue
      }
      log.push(`Attempt ${attempt}: ${next.problems.join('; ') || 'no problems found'}`)
      const better = !best || score(next.problems) < score(best.problems)
      ;(better ? best : next)?.opened?.close()
      if (better) best = next
    }
    signal.throwIfAborted()
    if (!best?.opened || best.problems.some(serious)) {
      best?.opened?.close()
      throw new Error('Self Review did not accept this simulation, so it is not shown. Try the question in other words.')
    }
    show({ design, ticket }, best, log)
    work('')
  } catch (error) {
    if (!signal.aborted) work(error.message, true)
  } finally {
    if (run.signal === signal) $('build').disabled = false
  }
}

async function openReady(id) {
  const signal = begin()
  $('build').disabled = false
  work('Opening')
  try {
    const response = await fetch(`/sims/${id}.json`, { signal })
    if (!response.ok) throw new Error('This one could not be loaded. Please try again.')
    const { design, code } = await response.json()
    work('Self Review is running every experiment')
    const tested = await test(design, code, signal)
    signal.throwIfAborted()
    if (!tested.opened) throw new Error('This browser could not run the simulation. Try Chrome, Edge or a newer Safari.')
    show({ design }, tested, [`On your device, now: ${tested.problems.join('; ') || 'no problems found'}`])
    work('')
  } catch (error) {
    if (!signal.aborted) work(error.message, true)
  }
}

// ---------- The simulation on the page ----------

function show({ design, ticket }, { opened, heard, code, experiments }, log) {
  live = opened
  const lang = LANGUAGES[design.language].lang
  $('made').hidden = false
  $('made').lang = lang
  $('made-title').textContent = design.title
  $('made-idea').textContent = design.idea
  $('made-limits').textContent = design.limits
  $('made-code').textContent = code
  opened.frame.classList.remove('waiting')
  opened.send({ type: 'start' })

  let moving = !matchMedia('(prefers-reduced-motion: reduce)').matches
  const move = () => {
    opened.send({ type: 'move', on: moving })
    $('made-move').textContent = moving ? 'Pause' : 'Play'
  }
  $('made-move').onclick = () => {
    moving = !moving
    move()
  }
  $('made-again').onclick = () => opened.send({ type: 'again' })

  const sliders = new Map()
  $('made-controls').replaceChildren(...design.controls.map((control) => {
    const value = element('output')
    const input = element('input', { type: 'range', min: control.min, max: control.max, step: stepOf(control) })
    const tell = () => (value.textContent = `${shown(Number(input.value))} ${control.unit}`)
    input.oninput = () => {
      tell()
      opened.send({ type: 'set', controls: { [control.id]: Number(input.value) } })
    }
    sliders.set(control.id, { input, tell })
    input.value = control.start
    tell()
    return element('label', { className: 'slide' }, element('span', {}, control.label, value), input)
  }))
  const put = (values) => {
    for (const [id, value] of Object.entries(values)) {
      sliders.get(id).input.value = value
      sliders.get(id).tell()
    }
    opened.send({ type: 'set', controls: values })
  }
  const start = Object.fromEntries(design.controls.map(({ id, start }) => [id, start]))
  $('made-reset').onclick = () => {
    put(start)
    opened.send({ type: 'again' })
  }

  const numbers = new Map()
  $('made-meters').replaceChildren(...design.meters.map(({ id, label, unit }) => {
    const value = element('dd', { textContent: '…' })
    numbers.set(id, { value, unit })
    return element('div', {}, element('dt', { textContent: label }), value)
  }))
  heard.on = (data) => {
    if (data.type === 'beat') for (const [id, { value, unit }] of numbers) value.textContent = `${shown(Number(data.meters?.[id]) || 0)} ${unit}`
    if (data.type === 'failed') {
      moving = false
      $('made-move').textContent = 'Play'
      work('The simulation stopped because of a fault in its code. Press “Start again”.', true)
    }
  }

  // An experiment that did not come out as it was told is left out: a wrong lesson is worse than a short one.
  const proven = design.experiments.map((experiment, i) => ({ ...experiment, ...experiments[i], number: i })).filter(({ ok }) => ok)
  const dropped = design.experiments.length - proven.length
  if (dropped) log.push(`Left out ${dropped} ${dropped === 1 ? 'experiment whose' : 'experiments whose'} answer the simulation did not show.`)
  $('made-log').replaceChildren(...[...log, ...proven.map((e) => `Experiment ${e.number + 1}: ran 10 seconds before and after. ${design.meters.find((m) => m.id === e.meter).label}: ${shown(e.from)} to ${shown(e.to)}.`)].map((text) => element('li', { textContent: text })))
  document.querySelector('.predict').hidden = !proven.length
  $('made-experiments').replaceChildren(...proven.map((experiment) => {
    const { label, unit } = design.meters.find((m) => m.id === experiment.meter)
    const answer = element('p', { className: 'answer', hidden: true })
    const buttons = Object.entries(WAYS).map(([way, text]) => {
      const button = element('button', { type: 'button', textContent: text })
      button.setAttribute('aria-pressed', 'false')
      button.onclick = () => {
        for (const other of buttons) {
          other.disabled = true
          other.classList.toggle('was', other === buttons[Object.keys(WAYS).indexOf(experiment.goes)])
        }
        button.setAttribute('aria-pressed', 'true')
        put({ ...start, ...experiment.set })
        opened.send({ type: 'again' })
        moving = true
        move()
        const right = way === experiment.goes
        answer.replaceChildren(
          element('strong', { lang: 'en', textContent: right ? 'You were right. ' : 'A surprise. ' }), experiment.answer,
          element('small', { textContent: `${label}: ${shown(experiment.from)} → ${shown(experiment.to)} ${unit}` }),
        )
        answer.hidden = false
        if (ticket) answer.append(listen(experiment.answer, design.language, ticket))
        $('made-tank').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' })
      }
      return button
    })
    return element('li', {}, element('p', { className: 'ask-it', textContent: experiment.ask }), element('div', { className: 'langs small', lang: 'en' }, ...buttons), answer)
  }))
  move()
  $('made').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
}

const speaker = new Audio()
/** Bulbul reads an answer aloud, only when somebody asks for it. */
function listen(text, language, ticket) {
  const button = element('button', { type: 'button', className: 'listen', lang: 'en', textContent: 'Listen' })
  let sound
  button.onclick = async () => {
    button.disabled = true
    try {
      sound ??= `data:audio/wav;base64,${(await post('voice', { text, language, ticket })).audio}`
      speaker.src = sound
      await speaker.play()
    } catch (error) {
      work(error.message, true)
    } finally {
      button.disabled = false
    }
  }
  return button
}

// ---------- The page ----------

const codes = languagesOf({ languages: Object.values(LANGUAGES).map(({ lang }) => lang) })
$('ask-languages').replaceChildren(...languageButtons(codes, 'en', (lang) => {
  language = codeOf(lang)
  for (const button of $('ask-languages').children) button.setAttribute('aria-pressed', String(button.dataset.lang === lang))
}))
$('ask-languages').setAttribute('role', 'group')
$('ask').addEventListener('submit', (event) => {
  event.preventDefault()
  if (canSimulate()) build($('topic').value.trim())
  else work('This browser cannot run simulations. Try Chrome, Edge or a newer Safari.', true)
})
fetch('/sims/index.json').then((r) => (r.ok ? r.json() : [])).then((ready) => {
  $('ready').replaceChildren(...ready.map(({ id, title, new: fresh }) => element('button', { type: 'button', className: fresh ? 'fresh' : '', onclick: () => openReady(id) }, element('span', {}, ...(fresh ? [element('b', { textContent: 'New' })] : []), title))))
  const wanted = new URLSearchParams(location.search).get('open')
  if (ready.some(({ id }) => id === wanted)) openReady(wanted)
}).catch(() => {})
