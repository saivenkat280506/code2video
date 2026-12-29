import { dictate, stopRecording } from './inputs.js'
import { guestHeaders } from '/guest.js'

const $ = (id) => document.getElementById(id)
const LANG = { 'en-IN': 'en', 'hi-IN': 'hi', 'te-IN': 'te', 'ta-IN': 'ta', 'kn-IN': 'kn', 'ml-IN': 'ml', 'mr-IN': 'mr', 'gu-IN': 'gu', 'bn-IN': 'bn', 'pa-IN': 'pa', 'od-IN': 'or' }
const labels = { got: 'Got it', almost: 'Almost', missed: 'Missed' }
const INSTRUCTION = 'Explain this video in your own words. Speak for up to 30 seconds, or type.'
const FAILED = 'Your explanation could not be checked. Please try again.'

const boardOf = (board) => ({
  title: board.title,
  language: board.language,
  scenes: board.scenes.map(({ narration }) => ({ narration })),
})
const post = async (path, body, signal) => {
  try {
    const response = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...guestHeaders() },
      body: JSON.stringify(body),
      signal,
    })
    return { status: response.status, body: await response.json().catch(() => undefined) }
  } catch {
    return { status: 0, body: undefined }
  }
}

export function setupTeach({ current, pause, watch }) {
  const box = $('teach'),
    updateLabel = $('new-update'),
    updateGo = $('new-update-go'),
    start = $('teach-start'),
    panel = $('teach-panel'),
    prompt = $('teach-prompt'),
    answer = $('teach-answer'),
    speak = $('teach-speak'),
    check = $('teach-check'),
    status = $('teach-status'),
    result = $('teach-result'),
    score = $('teach-score'),
    improvement = $('teach-improvement'),
    rows = $('teach-rows'),
    again = $('teach-again')
  let key = '',
    generation = 0,
    started = false,
    working = false,
    recording = false,
    retried = false,
    firstScore,
    latest

  const say = (text, bad = false) => {
    status.textContent = text
    status.classList.toggle('bad', bad)
  }
  const sync = () => {
    const available = !!current()
    box.hidden = !available
    updateLabel.hidden = !available
    start.hidden = !available || started
    panel.hidden = !started || latest !== undefined
    result.hidden = latest === undefined
    speak.disabled = working && !recording
    check.disabled = working || answer.value.trim().length < 15 || answer.value.length > 1500
    again.hidden = latest === undefined
    prompt.textContent = INSTRUCTION
  }
  const clear = () => {
    generation++
    if (recording) stopRecording()
    started = false
    working = false
    recording = false
    retried = false
    firstScore = undefined
    latest = undefined
    answer.value = ''
    rows.replaceChildren()
    score.textContent = ''
    improvement.textContent = ''
    result.hidden = true
    panel.hidden = true
    say('')
  }
  function update() {
    const source = current()
    const next = source ? [source.ticket ?? '', source.board.language, source.board.title, ...source.board.scenes.map(({ narration }) => narration)].join('\u0000') : ''
    if (next !== key) {
      key = next
      clear()
    }
    sync()
  }
  function render(data, source, mine) {
    if (!Array.isArray(data?.results) || data.results.length !== source.board.scenes.length || mine !== generation) return false
    let got = 0,
      covered = 0
    const shown = data.results.map((entry, index) => {
      if (entry.scene !== index + 1 || !Object.hasOwn(labels, entry.state) || typeof entry.note !== 'string') return undefined
      if (entry.state === 'got') got++
      if (entry.state !== 'missed') covered++
      const item = document.createElement('li')
      item.className = `teach-item is-${entry.state}`
      item.lang = LANG[source.board.language] ?? 'en'
      item.append(
        Object.assign(document.createElement('strong'), { textContent: labels[entry.state] }),
        Object.assign(document.createElement('p'), { textContent: entry.note }),
      )
      if (entry.state !== 'got') {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = 'Watch this part'
        button.addEventListener('click', () => watch(index))
        item.append(button)
      }
      return item
    })
    if (shown.some((item) => !item)) return false
    if (firstScore === undefined) firstScore = covered
    latest = covered
    score.textContent = `You covered ${covered} of ${shown.length} ideas.`
    improvement.textContent = retried ? `First try: ${firstScore} of ${shown.length}. Now: ${latest} of ${shown.length}.` : ''
    rows.replaceChildren(...shown)
    answer.value = ''
    say('')
    return true
  }

  updateGo.addEventListener('click', (event) => {
    if (!current()) return
    event.preventDefault()
    const target = start.hidden ? box : start
    target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
    if (target === box) box.tabIndex = -1
    target.focus({ preventScroll: true })
  })
  start.addEventListener('click', () => {
    if (!current() || working) return
    pause()
    started = true
    latest = undefined
    answer.value = ''
    say('')
    sync()
    answer.focus()
  })
  answer.addEventListener('input', sync)
  speak.addEventListener('click', async () => {
    if (stopRecording()) {
      recording = false
      return
    }
    if (working || !current()) return
    const mine = generation
    working = true
    recording = true
    sync()
    say('Say your explanation, then press Speak again to stop.')
    try {
      const dictatePost = async (path, body, signal) => {
        const reply = await post(path, body, signal)
        if (reply.status !== 200 || !reply.body) {
          throw new Error(typeof reply.body?.error === 'string' ? reply.body.error : 'Speech could not be written down. Try again.')
        }
        return reply.body
      }
      const heard = await dictate(speak, 'Speak', dictatePost, () => say('Writing what you said.'))
      recording = false
      if (mine !== generation) return
      answer.value = heard.text.slice(0, 1500)
      answer.dispatchEvent(new Event('input', { bubbles: true }))
      answer.focus()
      say('Check the text, then check your explanation.')
    } catch (error) {
      recording = false
      if (mine === generation) say(error.message, true)
    } finally {
      if (mine === generation) {
        working = false
        sync()
      }
    }
  })
  check.addEventListener('click', async () => {
    const source = current()
    const text = answer.value.trim()
    if (!source || working || text.length < 15 || text.length > 1500) return
    const mine = generation
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 47_000)
    working = true
    check.disabled = speak.disabled = true
    say('Checking your explanation.')
    try {
      const reply = await post('teach', { board: boardOf(source.board), answer: text, ...(source.ticket ? { ticket: source.ticket } : {}) }, controller.signal)
      if (mine !== generation) return
      if (reply.status !== 200 || !render(reply.body, source, mine)) {
        say(typeof reply.body?.error === 'string' ? reply.body.error : FAILED, true)
        return
      }
    } catch {
      if (mine === generation) say(FAILED, true)
    } finally {
      clearTimeout(timer)
      if (mine === generation) {
        working = false
        sync()
      }
    }
  })
  again.addEventListener('click', () => {
    if (working || !current()) return
    latest = undefined
    retried = true
    answer.value = ''
    say('')
    sync()
    answer.focus()
  })

  update()
  return { update }
}
