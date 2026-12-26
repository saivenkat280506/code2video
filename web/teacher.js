/**
 * "Ask the teacher": the film waits, and the viewer talks aloud with a voice agent on Sarvam Voice Agents.
 * A talk costs money for every minute, so each way out of it closes the connection and the microphone.
 */
import { guestHeaders } from '/guest.js'
import { LANGUAGES } from '/languages.js'

const $ = (id) => document.getElementById(id)
const LONGEST = 110, SILENCE = 20, CONNECT = 12
/** Louder than a quiet room, 0 to 1. */
const VOICE = 0.02
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const AWAY = 'The teacher is not available now. The film still works.'
const ENDS = {
  time: 'That was all the time for one talk.',
  silence: `Nobody spoke for ${SILENCE} seconds, so the talk ended.`,
  hidden: 'The talk ended because you left this page.',
  over: 'The teacher ended the talk.',
  lost: 'The connection was lost, so the talk ended. The film still works.',
  offline: 'You are not connected to the internet. Connect, then try again.',
  away: AWAY,
  busy: 'You are already talking with the teacher in another window.',
  old: 'This browser cannot talk with the teacher. A newer Chrome, Edge or Safari can.',
  denied: 'The microphone is blocked. Allow it for this site in your browser, then try again.',
  none: 'No microphone was found. Connect one, then try again.',
  taken: 'The microphone could not be opened. Another app may be using it.',
}
const MICROPHONE = { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'none', OverconstrainedError: 'none' }

/** The talk that is on, or on its way: { started, heard, state, agent, microphone, ... }. */
let talk
let dialog

export const isTeaching = () => !!dialog?.open
/** Ends the talk and closes the panel. */
export const leaveTeacher = () => dialog?.open && dialog.close()

/** Shows the buttons if the teacher knows this video. `opened` and `closed` stop the film and let it go on. */
export async function offerTeacher({ play, language, opened, closed }) {
  const { teacher } = await fetch('/api/status', { headers: guestHeaders() }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
  if (!Array.isArray(teacher) || !teacher.includes(play)) return
  dialog = $('teacher')
  $('teacher-language').replaceChildren(...Object.entries(LANGUAGES).map(([code, { name, own, lang }]) =>
    Object.assign(document.createElement('option'), { value: code, textContent: own === name ? name : `${own} (${name})`, lang })))
  $('teacher-language').value = language
  for (const button of document.querySelectorAll('.ask-teacher')) {
    button.hidden = false
    button.onclick = () => {
      opened()
      $('teacher-log').replaceChildren()
      show('ready')
      dialog.showModal()
      $('teacher-start').focus()
    }
  }
  $('teacher-privacy').hidden = false
  $('teacher-start').onclick = () => begin(play)
  $('teacher-back').onclick = leaveTeacher
  $('teacher-mute').onclick = mute
  dialog.addEventListener('close', () => {
    end()
    closed()
  })
  addEventListener('pagehide', () => end('hidden'))
  addEventListener('offline', () => talk?.agent && end('lost'))
  document.addEventListener('visibilitychange', () => {
    // The question for the microphone may cover the page, so only a talk that has a link ends here.
    if (document.hidden && talk?.link) end('hidden')
  })
}

/** 'ready', 'connecting', 'talking' or 'ended', and what the page says about it. */
function show(phase, text = '') {
  dialog.dataset.phase = phase
  dialog.dataset.state = ''
  $('teacher-message').textContent = phase === 'ended' ? text : ''
  $('teacher-start').hidden = phase !== 'ready' && phase !== 'ended'
  $('teacher-start').textContent = phase === 'ended' ? 'Try again' : 'Start talking'
  $('teacher-mute').hidden = phase !== 'talking'
  $('teacher-language').disabled = phase === 'connecting' || phase === 'talking'
  $('teacher-state').textContent = { ready: 'Ready when you are', connecting: 'Connecting', talking: 'Listening', ended: 'The talk has ended' }[phase]
  $('teacher-left').textContent = ''
  showMute(false)
  $('teacher-orb').style.setProperty('--level', 0)
}
/** For a screen reader. It says little, because it would talk into the microphone. */
const tell = (text) => ($('teacher-say').textContent = text)

const microphone = () => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })

async function begin(play) {
  if (talk) return
  if (!navigator.onLine) return stopped('offline')
  if (!globalThis.WebSocket || !globalThis.AudioWorkletNode || !navigator.mediaDevices?.getUserMedia) return stopped('old')
  const mine = (talk = {})
  /** False once the viewer has gone back, or the talk has ended in another way. */
  const on = () => talk === mine
  $('teacher-log').replaceChildren()
  show('connecting')
  $('teacher-back').focus()
  tell('Connecting. Your browser may ask for the microphone.')
  if (!(await alone(mine))) return on() && end('busy')
  if (!on()) return
  // The microphone comes before the link, so a "no" costs nothing.
  try {
    const stream = await microphone()
    if (!on()) return hush(stream)
    mine.microphone = stream
  } catch (error) {
    return on() && end(MICROPHONE[error?.name] ?? 'taken')
  }
  let startTalk
  try {
    ;({ startTalk } = await import('/teacher-agent.js'))
    if (!on()) return
    const response = await fetch('/api/teacher', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...guestHeaders() },
      body: JSON.stringify({ play, language: $('teacher-language').value }),
      signal: AbortSignal.timeout(15000),
    })
    const answer = await response.json()
    if (!on()) return
    if (!response.ok) return end('refused', response.status === 429 || response.status === 503 ? answer.error : AWAY, answer.limited)
    mine.link = answer
  } catch {
    return on() && end(navigator.onLine ? 'away' : 'offline')
  }
  if (document.hidden) return end('hidden')
  mine.started = mine.heard = performance.now()
  mine.length = Math.min(LONGEST, Number(mine.link.seconds) || LONGEST)
  mine.level = 0
  const only = (does) => (...told) => on() && does(...told)
  mine.agent = startTalk({
    link: mine.link,
    microphone: mine.microphone,
    on: {
      state: only(state),
      said: only(said),
      event: only((type) => {
        if (/user_speech|user_interrupt/.test(type)) mine.heard = performance.now()
        if (type.endsWith('user_interrupt')) $('teacher-log').querySelector('.bot:last-child')?.classList.add('cut')
      }),
      level: only((loud) => {
        if (mine.muted) return
        mine.level = loud
        if (loud > VOICE) mine.heard = performance.now()
      }),
      over: only(() => finish(mine, 'over')),
      // After a goodbye, finish() lets the last words be heard first.
      gone: only((clean) => !mine.finishing && (mine.connected && clean ? finish(mine, 'over') : end(mine.connected ? 'lost' : 'away'))),
    },
  })
  if (!on()) return
  mine.clock = setInterval(tick, 200)
  requestAnimationFrame(draw)
}

/** One talk at a time, in all windows of this browser. */
function alone(mine) {
  if (!navigator.locks) return true
  return new Promise((resolve) => {
    navigator.locks.request('code2video-teacher', { ifAvailable: true }, (lock) => {
      resolve(!!lock)
      return lock && new Promise((release) => {
        if (talk === mine) mine.release = release
        else release()
      })
    }).catch(() => resolve(true))
  })
}
const hush = (stream) => stream?.getTracks().forEach((track) => track.stop())

function state(name) {
  if ((name === 'listening' || name === 'speaking') && !talk.connected) {
    talk.connected = true
    show('talking')
    tell('The teacher is listening. Ask your question aloud.')
  }
  if (name === 'listening' || name === 'speaking') {
    talk.state = dialog.dataset.state = name
    talk.heard = performance.now()
    showState()
  }
}
const showState = () => ($('teacher-state').textContent = talk.state === 'speaking' ? 'Speaking' : talk.muted ? 'Your microphone is off' : 'Listening')

/** The words of both sides. A line that is told again with more words replaces itself. */
function said(role, words) {
  const text = String(words ?? '').trim()
  if (!text) return
  const log = $('teacher-log'), who = role === 'user' ? 'user' : 'bot'
  talk.heard = performance.now()
  const last = log.lastElementChild
  const same = last?.classList.contains(who) && !last.classList.contains('cut') ? last.lastElementChild : undefined
  if (same && text.startsWith(same.textContent)) same.textContent = text
  else if (same) same.textContent += ` ${text}`
  else {
    const line = document.createElement('p')
    line.className = who
    line.append(Object.assign(document.createElement('b'), { textContent: who === 'user' ? 'You' : 'Teacher' }), Object.assign(document.createElement('span'), { textContent: text, dir: 'auto', lang: LANGUAGES[$('teacher-language').value].lang }))
    log.append(line)
  }
  log.scrollTop = log.scrollHeight
}

function tick() {
  const now = performance.now(), gone = (now - talk.started) / 1000, left = Math.max(0, Math.ceil(talk.length - gone))
  if (talk.agent.loudness() > 0.004) talk.heard = now
  if (!talk.connected) return gone > CONNECT && end('away')
  if (!left) return end('time')
  if (now - talk.heard > SILENCE * 1000) return end('silence')
  $('teacher-left').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} left`
  if (left <= 10 && !talk.warned) {
    talk.warned = true
    tell('10 seconds left.')
  }
}

function draw() {
  if (!talk?.agent) return
  const loud = talk.state === 'speaking' ? talk.agent.loudness() * 4 : talk.muted ? 0 : talk.level * 7
  talk.shown = (talk.shown ?? 0) + (Math.min(1, loud) - (talk.shown ?? 0)) * 0.18
  $('teacher-orb').style.setProperty('--level', calm.matches ? 0 : talk.shown.toFixed(3))
  requestAnimationFrame(draw)
}

const showMute = (off) => {
  $('teacher-mute').ariaPressed = String(off)
  $('teacher-mute').lastElementChild.textContent = off ? 'Unmute' : 'Mute'
}
function mute() {
  if (!talk?.connected) return
  talk.muted = !talk.muted
  talk.level = 0
  talk.agent.mute(talk.muted)
  for (const track of talk.microphone.getTracks()) track.enabled = !talk.muted
  showMute(talk.muted)
  showState()
}

/** The teacher has said goodbye, and its last words may still be on their way to the ear. */
async function finish(mine, reason) {
  if (mine.finishing) return
  mine.finishing = true
  hush(mine.microphone)
  for (let i = 0; i < 80 && talk === mine && mine.agent?.left() > 0; i++) await new Promise((resolve) => setTimeout(resolve, 100))
  if (talk === mine) end(reason)
}

/** Closes everything. Without a reason the viewer has gone back, and nothing is left to say. */
function end(reason, text, last) {
  if (!talk) return
  const mine = talk
  talk = undefined
  clearInterval(mine.clock)
  hush(mine.microphone)
  mine.agent?.stop()
  mine.release?.()
  if (reason) stopped(reason, text, last, mine.connected)
  else tell('')
}
function stopped(reason, text = ENDS[reason], last = false, talked = false) {
  show('ended', text)
  if (!talked) $('teacher-state').textContent = 'The talk did not start'
  if (talked) $('teacher-start').textContent = 'Talk again'
  if (last) $('teacher-start').hidden = true
  tell(text)
  $('teacher-back').focus()
}
