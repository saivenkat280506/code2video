/**
 * "Lesson pack": a Cowork (Managed Agents) agent on Sarvam turns the finished video's script into a lesson plan,
 * a five-question quiz and one homework task. Everything the agent writes is shown as text, never as markup.
 * app.js loads this only where a video can be made.
 */
import { guestHeaders } from '/guest.js'
import { LANGUAGES } from '/languages.js'

const $ = (id) => document.getElementById(id)
const POLL_MS = 2000
const LIMIT_MS = 90_000
const ASKING = 'Making your lesson pack. This can take a few moments.'
const WAITED = 'The lesson pack is taking longer than it should. Try again.'
const LOST = 'The lesson pack could not be made. Try again.'
const AWAY = 'The lesson pack is not available now. The video still works.'
const EXPIRED = 'This lesson has expired. Make it again.'
const COPIED = 'Copied.'
const NO_COPY = 'Could not copy it here. Select the text and copy it instead.'
const LETTERS = ['A', 'B', 'C', 'D']

const isLocal = () => ['localhost', '127.0.0.1'].includes(location.hostname)
/** A video on the public site needs its ticket; on this computer a script is enough. */
const usable = (source) => !!source && !!source.board && Array.isArray(source.board.scenes) && (isLocal() || (typeof source.ticket === 'string' && source.ticket.length > 0))
/** Only the script fields the server checks go to it, whatever else the page hands over. */
const boardOf = (board) => ({
  title: typeof board.title === 'string' ? board.title : '',
  language: typeof board.language === 'string' ? board.language : '',
  scenes: board.scenes.map((scene) => ({ narration: typeof scene?.narration === 'string' ? scene.narration : '' })),
})
/** What makes two sources the same video: the ticket, and the words of its script. */
const keyOf = (source) => {
  const board = source?.board
  if (!board) return ''
  const scenes = Array.isArray(board.scenes) ? board.scenes : []
  return [typeof source.ticket === 'string' ? source.ticket : '', board.language ?? '', board.title ?? '', ...scenes.map((scene) => scene?.narration ?? '')].join('\u0000')
}
const element = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const messageOf = (body, fallback) => (body && typeof body.error === 'string' && body.error ? body.error.slice(0, 300) : fallback)

async function post(path, body, timeout) {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...guestHeaders() },
      body: JSON.stringify(body),
      // A request that has not answered by the deadline is dropped, so giving up is never held up by it.
      ...(timeout === undefined ? {} : { signal: AbortSignal.timeout(Math.max(1, Math.ceil(timeout))) }),
    })
    return { status: response.status, body: await response.json().catch(() => undefined) }
  } catch {
    return { status: 0, body: undefined }
  }
}

/** The whole pack as readable plain text, for Copy and Print. */
export function packText(lesson, title = '') {
  const lines = [title ? `Lesson pack: ${title}` : 'Lesson pack', '', 'Lesson plan', lesson.plan, '', 'Quiz', '']
  for (const [i, item] of lesson.quiz.entries()) {
    lines.push(`${i + 1}. ${item.question}`)
    item.options.forEach((option, n) => lines.push(`   ${LETTERS[n] ?? n + 1}. ${option}`))
    lines.push(`   Answer: ${LETTERS[item.answer] ?? item.answer + 1}. ${item.options[item.answer] ?? ''}`)
    lines.push(`   Why: ${item.reason}`, '')
  }
  lines.push('Homework', lesson.homework)
  return lines.join('\n')
}

/**
 * `current` answers the video on the screen that a lesson pack can be made from:
 * `{ ticket, board: { title, language, scenes: [{ narration }] } }`, or undefined.
 * Answers what app.js calls when a video starts, or another one is shown.
 */
export function setupLesson({ current }) {
  const box = $('lesson'),
    start = $('lesson-start'),
    status = $('lesson-status'),
    pack = $('lesson-pack'),
    actions = $('lesson-actions'),
    copy = $('lesson-copy'),
    print = $('lesson-print'),
    paper = $('lesson-print-text')
  let enabled = false,
    working = false,
    lesson,
    title = '',
    key = '',
    round = 0

  const say = (text, bad = false) => {
    status.textContent = text
    status.classList.toggle('bad', bad)
  }
  function sync() {
    const ok = enabled && usable(current())
    box.hidden = !ok
    start.hidden = !ok || working || !!lesson
    start.disabled = working
    pack.hidden = !lesson
    actions.hidden = !lesson
    copy.disabled = print.disabled = working
  }
  function clear() {
    round++
    working = false
    lesson = undefined
    title = ''
    pack.replaceChildren()
    if (paper) paper.textContent = ''
    delete document.documentElement.dataset.print
    say('')
  }
  function update() {
    const source = current()
    const next = enabled && usable(source) ? keyOf(source) : ''
    if (next !== key) {
      key = next
      clear()
    }
    sync()
  }

  /** Shows a checked lesson pack with text and elements only. Answers false when its shape is not one. */
  function render(data) {
    const { plan, quiz, homework } = data ?? {}
    if (typeof plan !== 'string' || typeof homework !== 'string' || !Array.isArray(quiz)) return false
    const lang = LANGUAGES[current()?.board?.language]?.lang
    const written = (tag, props, text) => element(tag, { ...props, ...(lang ? { lang } : {}), textContent: text })
    const parts = [
      element('h4', { textContent: 'Lesson plan' }),
      written('p', { className: 'lesson-plan' }, plan),
      element('h4', { textContent: 'Quiz' }),
    ]
    let answered = 0,
      right = 0
    const score = element('p', { className: 'lesson-score', role: 'status', hidden: true })
    quiz.forEach((item, index) => {
      const question = typeof item?.question === 'string' ? item.question : ''
      const options = Array.isArray(item?.options) ? item.options.map((option) => (typeof option === 'string' ? option : '')) : []
      const reason = typeof item?.reason === 'string' ? item.reason : ''
      const answer = Number.isInteger(item?.answer) ? item.answer : -1
      const why = written('p', { className: 'lesson-reason', hidden: true }, reason)
      const buttons = options.map((text) => written('button', { type: 'button', className: 'lesson-option' }, text))
      let done = false
      buttons.forEach((button, n) =>
        button.addEventListener('click', () => {
          if (done) return
          done = true
          buttons.forEach((other, m) => {
            other.disabled = true
            other.classList.toggle('right', m === answer)
            other.classList.toggle('wrong', m === n && n !== answer)
          })
          why.hidden = false
          answered++
          if (n === answer) right++
          if (answered === quiz.length) {
            score.textContent = `You got ${right} of ${quiz.length} right.`
            score.hidden = false
          }
        }),
      )
      parts.push(
        element(
          'div',
          { className: 'lesson-question' },
          written('p', { className: 'lesson-question-text' }, `${index + 1}. ${question}`),
          element('div', { className: 'lesson-options', role: 'group', ariaLabel: `Question ${index + 1}` }, ...buttons),
          why,
        ),
      )
    })
    parts.push(score, element('h4', { textContent: 'Homework' }), written('p', { className: 'lesson-homework' }, homework))
    pack.replaceChildren(...parts)
    return true
  }

  start.onclick = async () => {
    const source = current()
    if (!enabled || working || !usable(source)) return
    const mine = ++round
    const until = Date.now() + LIMIT_MS
    working = true
    lesson = undefined
    title = typeof source.board.title === 'string' ? source.board.title : ''
    pack.replaceChildren()
    sync()
    say(ASKING)
    const gone = () => round !== mine
    try {
      const reply = await post('/api/lesson', { ...(source.ticket === undefined ? {} : { ticket: source.ticket }), board: boardOf(source.board) }, until - Date.now())
      if (gone()) return
      const ticket = reply.body?.ticket
      if (reply.status !== 200 || typeof ticket !== 'string' || !ticket) {
        working = false
        sync()
        say(reply.status === 0 && Date.now() >= until ? WAITED : messageOf(reply.body, AWAY), true)
        return
      }
      while (Date.now() < until) {
        const seen = await post('/api/lesson-status', { ticket }, until - Date.now())
        if (gone()) return
        if (seen.status === 200 && seen.body?.status === 'done') {
          const got = seen.body.lesson
          working = false
          if (!render(got)) {
            sync()
            say(LOST, true)
            return
          }
          lesson = got
          sync()
          say('')
          return
        }
        if (seen.status === 200 && seen.body?.status === 'pending') {
          // The agent is still writing.
        } else if (seen.status === 0 || seen.status === 503) {
          // Sarvam or the network did not answer just now. The same check may work in a moment.
        } else {
          working = false
          sync()
          say(messageOf(seen.body, seen.status === 401 ? EXPIRED : LOST), true)
          return
        }
        const rest = until - Date.now()
        if (rest <= 0) break
        await new Promise((resolve) => setTimeout(resolve, Math.min(POLL_MS, rest)))
        if (gone()) return
      }
      if (gone()) return
      working = false
      sync()
      say(WAITED, true)
    } catch {
      if (gone()) return
      working = false
      sync()
      say(AWAY, true)
    }
  }

  copy.onclick = async () => {
    if (!lesson) return
    try {
      if (!navigator.clipboard?.writeText) throw new Error('No clipboard')
      await navigator.clipboard.writeText(packText(lesson, title))
      say(COPIED)
    } catch {
      say(NO_COPY, true)
    }
  }

  print.onclick = () => {
    if (!lesson || !paper) return
    paper.textContent = packText(lesson, title)
    document.documentElement.dataset.print = 'lesson'
    window.print()
  }
  addEventListener('afterprint', () => {
    if (document.documentElement.dataset.print !== 'lesson') return
    delete document.documentElement.dataset.print
    if (paper) paper.textContent = ''
  })
  addEventListener('pagehide', () => {
    round++
    delete document.documentElement.dataset.print
  })

  fetch('/api/status', { headers: guestHeaders() })
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}))
    .then((data) => {
      if (data?.lesson !== true) return
      enabled = true
      update()
    })
  sync()
  return { update }
}
