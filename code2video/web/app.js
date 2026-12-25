import { plainScene, sceneDocument } from './scene.js'
import { LANGUAGES, fontCss } from './languages.js'
import { join } from './sound.js'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const demoMode = params.get('demo') === '1'
/** Sarvam Harness sets this to run the page inside the app; on its own, the page talks to the local server. */
const host = globalThis.code2videoHost
const stageScript = host ? Promise.resolve(host.stageScript) : fetch('stage.js').then((r) => r.text())
const loadFont = async (file) => {
  const response = await fetch(host ? host.font(file) : `fonts/${file}.woff2`)
  if (!response.ok) throw new Error('The font could not be loaded.')
  return response.blob()
}
/** A short breath between scenes, in seconds. */
const TAIL = 0.45

let run
let video

async function post(path, body, signal) {
  if (host) {
    const reply = await host.call(`/api/${path}`, body)
    signal.throwIfAborted()
    if (reply.status !== 200) throw new Error(reply.body.error)
    return reply.body
  }
  let response
  try {
    response = await fetch(`api/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new Error('The server could not be reached. Check your connection and try again.')
  }
  const reply = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(reply.error ?? 'Something went wrong. Try again.')
  return reply
}

function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}

// ---------- Scene frames ----------

const ask = (frame, message) => frame.contentWindow?.postMessage(message, '*')

function reply(frame, type, signal, seconds = 8) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer)
      window.removeEventListener('message', hear)
      signal.removeEventListener('abort', abort)
    }
    const hear = (event) => {
      if (event.source === frame.contentWindow && event.data?.code2video && event.data.type === type) {
        stop()
        resolve(event.data)
      }
    }
    const abort = () => {
      stop()
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      stop()
      resolve(undefined)
    }, seconds * 1000)
    window.addEventListener('message', hear)
    signal.addEventListener('abort', abort)
  })
}

/** Loads a scene and has it review itself. No answer means its code never finished. */
async function load(code, look, about, signal) {
  const duration = about.length
  const frame = element('iframe', { title: 'Video scene', tabIndex: -1 })
  // Scripts only: the frame gets its own empty origin, so it cannot read this page or its storage.
  frame.setAttribute('sandbox', 'allow-scripts')
  const fonts = look.style ? await fontCss(about.language, loadFont) : ''
  frame.srcdoc = sceneDocument(code, look, await stageScript, { ...about, fonts })
  const ready = reply(frame, 'ready', signal)
  $('frames').append(frame)
  if (!(await ready)) return { frame, problems: ['the scene did not load; its code may be stuck in a loop'] }
  const reviewed = reply(frame, 'reviewed', signal)
  ask(frame, { type: 'review', duration })
  const answer = await reviewed
  const problems = Array.isArray(answer?.problems)
    ? answer.problems.slice(0, 8).map((p) => String(p).slice(0, 200))
    : ['the scene did not finish its review']
  return { frame, problems }
}

async function makeScene(scene, index, board, art, card, signal, ref) {
  const say = (text) => {
    card.note.textContent = text
  }
  say('Recording the narration')
  const voice = await post('voice', { text: scene.narration, language: board.language, ticket: board.ticket, ref }, signal)
  const length = voice.duration + TAIL
  say('Waiting for the drawings')
  const { symbols, drawn, parts } = await art
  const about = { scene, language: board.language, symbols, length, index }
  const request = {
    scene,
    look: board.look,
    language: board.language,
    duration: length,
    cast: board.cast.filter(({ id }) => drawn.includes(id)),
    parts,
    times: voice.words.map((word) => word.start),
    ticket: board.ticket,
  }
  /** What Self Review said about each attempt, shown to the viewer. */
  const log = []
  let best
  const began = performance.now()
  for (let attempt = 1; attempt <= ATTEMPTS && best?.problems.length !== 0 && performance.now() - began < BUDGET_MS; attempt++) {
    say(best ? `Self Review found ${count(best.problems.length, 'problem')}. Fixing the code` : 'Writing the scene as code')
    let result
    try {
      const code = await post('scene', best ? { ...request, previous: best.code, problems: best.problems } : request, signal)
      say('Self Review is watching the scene')
      result = { code, ...(await load(code, board.look, about, signal)) }
    } catch (error) {
      if (signal.aborted) throw error
      // Being told to wait says nothing about the code, so it does not use up an attempt.
      if (error.message.includes('(429)')) {
        say('Sarvam is busy. Waiting to try again')
        await new Promise((resolve) => setTimeout(resolve, 3000))
        signal.throwIfAborted()
        attempt--
        continue
      }
      log.push(`Attempt ${attempt}: ${error.message}`)
      continue
    }
    log.push(`Attempt ${attempt}: ${result.problems.join('; ') || 'no problems found'}`)
    const better = !best || score(result.problems) < score(best.problems)
    ;(better ? best : result)?.frame.remove()
    if (better) best = result
  }
  if (!best || best.problems.some(serious)) {
    best?.frame.remove()
    const code = plainScene(scene, length, drawn)
    best = { code, ...(await load(code, board.look, about, signal)) }
    log.push('Used a ready-made layout instead')
    say('Self Review rejected the code, so this scene uses a ready-made layout.')
  } else if (best.problems.length) say(`Self Review kept this with a small flaw: ${best.problems[0]}.`)
  else say(log.length > 1 ? `Self Review fixed this scene on attempt ${log.length}.` : 'Self Review found no problems.')
  showCode(card, log, best.code)
  card.clip.classList.remove('busy')
  return { ...voice, length, frame: best.frame, code: best.code, log, note: card.note.textContent }
}

function showCode(card, log, code) {
  card.li.append(
    element(
      'details',
      { lang: 'en' },
      element('summary', { textContent: 'Review log and code' }),
      element('ul', {}, ...log.map((line) => element('li', { textContent: line }))),
      element('pre', { textContent: `${code.style}\n\n${code.stage}\n\n${code.animation}` }),
    ),
  )
}

const ATTEMPTS = 3
/** No new attempt starts after this, so one slow scene cannot hold up the video. */
const BUDGET_MS = 40_000
/** Problems a viewer would notice at once; anything else is a small flaw. */
const serious = (problem) => /blank|failed|did not|could not|matches it|leaves the stage|overlap|hidden behind|behind the heading|points at nothing|that is hidden|sign twice/.test(problem)
const score = (problems) => problems.length + 10 * problems.filter(serious).length
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ---------- Making a video ----------

/** Clears the last video and starts a new run; anything still working for the old one is abandoned. */
function begin(message) {
  run?.abort()
  run = new AbortController()
  pause()
  video = undefined
  $('sound').removeAttribute('src')
  for (const id of ['frames', 'clips', 'scenes', 'caption', 'title']) $(id).replaceChildren()
  delete $('caption').dataset.key
  $('play').disabled = true
  $('big-play').hidden = true
  $('time').value = '0:00'
  $('studio').hidden = false
  fit()
  status('')
  $('making').textContent = message
  $('studio').scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  })
  return run.signal
}

const NO_ART = { symbols: '', drawn: [], parts: {} }

/** Shows the script and one empty clip per scene. */
function layOut(board) {
  $('title').textContent = board.title
  $('studio').lang = LANGUAGES[board.language].lang
  return board.scenes.map((scene, i) => {
    const note = element('small', { lang: 'en' }),
      clip = element(
        'button',
        { className: 'clip busy', type: 'button', disabled: true, ariaLabel: `Go to scene ${i + 1}` },
        element('i'),
      )
    clip.style.flex = '1'
    const li = element('li', {}, element('p', { textContent: scene.narration }), note)
    $('scenes').append(li)
    $('clips').append(clip)
    return { li, note, clip }
  })
}

function ready(scenes, cards, sound, look) {
  let start = 0
  video = {
    turn: TURNS[look.style] ?? TURNS.glow,
    scenes: scenes.map((scene, i) => {
      const s = { ...scene, start, clip: cards[i].clip, lines: lines(scene.words) }
      start += scene.length
      return s
    }),
  }
  video.length = start
  for (const scene of video.scenes) {
    scene.clip.style.flex = String(scene.length)
    scene.clip.disabled = false
    scene.clip.classList.remove('busy')
    scene.clip.onclick = () => {
      $('sound').currentTime = scene.start + 0.01
      draw()
    }
  }
  if ($('sound').dataset.url) URL.revokeObjectURL($('sound').dataset.url)
  $('sound').src = $('sound').dataset.url = URL.createObjectURL(sound)
  $('making').textContent = ''
  $('play').disabled = false
  $('big-play').hidden = false
  draw(Math.min(2.5, video.scenes[0].length - 0.2))
}

function failed(error, signal) {
  // A newer run has taken over the page.
  if (run.signal !== signal) return
  run.abort()
  $('making').textContent = ''
  $('studio').hidden = true
  status(error.message, true)
}

// inputs hook: speak, use a page, my voice. Not loaded in the demo, hero or harness.
let voiceInput
if (!demoMode && params.get('hero') !== '1' && !host)
  import('./inputs.js').then((inputs) => {
    voiceInput = inputs
    inputs.setupInputs({
      form: $('form'),
      topic: $('topic'),
      setLanguage: (code) => {
        const radio = document.querySelector(`input[name="language"][value="${code}"]`)
        if (radio) radio.checked = true
      },
      post,
    })
  })

$('form').addEventListener('submit', async (event) => {
  event.preventDefault()
  if (demoMode) return
  const ref = voiceInput?.currentVoice() // inputs hook: read once, so every scene has the same voice
  const signal = begin('Writing the script'),
    started = performance.now()
  $('create').disabled = true
  try {
    const board = await post(
      'plan',
      { topic: $('topic').value.trim(), language: new FormData(event.target).get('language') },
      signal,
    )
    $('making').textContent = `Making ${count(board.scenes.length, 'scene')}`
    const cards = layOut(board)
    // The objects are drawn once, while the voice is being recorded. Without them, scenes draw their own.
    const art = board.cast.length
      ? post('art', { cast: board.cast, look: board.look, ticket: board.ticket }, signal)
          .catch(() => post('art', { cast: board.cast, look: board.look, ticket: board.ticket }, signal))
          .catch(() => NO_ART)
      : Promise.resolve(NO_ART)
    const scenes = await Promise.all(board.scenes.map((scene, i) => makeScene(scene, i, board, art, cards[i], signal, ref)))
    const sound = join(scenes.map((s) => ({ audio: s.audio, length: s.length })))
    ready(scenes, cards, sound, board.look)
    status(`Ready in ${Math.round((performance.now() - started) / 1000)} seconds.`)
    dispatchEvent(new CustomEvent('code2video:ready', { detail: { board, symbols: (await art).symbols, scenes, sound } }))
  } catch (error) {
    failed(error, signal)
  } finally {
    if (run.signal === signal || run.signal.aborted) $('create').disabled = false
  }
})

// ---------- Samples: finished videos that need no credits ----------

async function playSample(id) {
  const signal = begin('Opening the sample')
  $('create').disabled = false
  try {
    const response = await fetch(`samples/${id}.json`, { signal })
    if (!response.ok) throw new Error('This sample could not be opened. Try another one.')
    const [{ board, symbols, scenes }, sound] = await Promise.all([
      response.json(),
      fetch(`samples/${id}.mp3`, { signal }).then((r) => r.blob()),
    ])
    const cards = layOut(board)
    const loaded = await Promise.all(
      scenes.map(async (scene, i) => {
        cards[i].note.textContent = scene.note
        showCode(cards[i], scene.log, scene.code)
        const about = { scene: board.scenes[i], language: board.language, symbols, length: scene.length, index: i }
        return { ...scene, ...(await load(scene.code, board.look, about, signal)) }
      }),
    )
    ready(loaded, cards, sound, board.look)
  } catch (error) {
    failed(error, signal)
  }
}

if (demoMode) {
  // The demo player only opens finished, bundled samples. It must never start a paid generation.
  $('form').hidden = true
  $('samples').hidden = true
  const sample = params.get('sample')
  // Let the normal player setup below add its audio element before the sample starts.
  if (sample && /^[a-z0-9-]+$/.test(sample)) queueMicrotask(() => playSample(sample))
} else if (!host) {
  fetch('samples/index.json')
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => {
      $('samples').hidden = !list.length
      $('sample-list').append(
        ...list.map(({ id, title, detail, look }) => {
          const button = element(
            'button',
            { type: 'button', onclick: () => playSample(id) },
            element('strong', { textContent: title }),
            element('span', { textContent: detail }),
          )
          button.style.background = look.bg
          button.style.color = look.ink
          return button
        }),
      )
    })
    .catch(() => {})
}

function status(text, bad = false) {
  $('status').textContent = text
  $('status').classList.toggle('bad', bad)
}

/** The longest caption that stays on one line, in letters and the vowel signs that take up room. Tamil and Malayalam words reach it well before six words. */
const CAPTION = 34
const letters = (line) => [...line.map((w) => w.text).join(' ').replace(/\p{Mn}/gu, '')].length

/** Caption lines of up to six words, broken at sentence ends. */
function lines(words) {
  const out = []
  let line = []
  for (const word of words) {
    if (line.length && letters([...line, word]) > CAPTION) {
      out.push(line)
      line = []
    }
    line.push(word)
    if (line.length === 6 || /[.!?।]$/.test(word.text)) {
      out.push(line)
      line = []
    }
  }
  if (line.length === 1 && out.length && out.at(-1).length < 7 && letters([...out.at(-1), ...line]) <= CAPTION) out.at(-1).push(...line)
  else if (line.length) out.push(line)
  return out
}

// ---------- Playing it ----------

/** How long one scene takes to replace another, in seconds, and how it does so in each art direction. */
const TURN = 0.5
const percent = (n) => `${(n * 100).toFixed(2)}%`
const TURNS = {
  paper: (p) => ({ clipPath: `inset(${percent(1 - p)} 0 0 0)` }),
  poster: (p) => ({ clipPath: `polygon(0 0, ${percent(p * 1.3)} 0, ${percent(p * 1.3 - 0.3)} 100%, 0 100%)` }),
  blueprint: (p) => ({ clipPath: `inset(0 ${percent(1 - p)} 0 0)` }),
  glow: (p) => ({ opacity: p }),
  folk: (p) => ({ clipPath: `circle(${percent(p * 0.8)} at 50% 46%)` }),
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function draw(at = $('sound').currentTime) {
  if (!video) return
  const t = Math.min(at, video.length - 0.01)
  const scene = video.scenes.findLast((s) => s.start <= t) ?? video.scenes[0],
    local = t - scene.start
  // The new scene comes in over the last picture of the one before it.
  const before = local < TURN ? video.scenes[video.scenes.indexOf(scene) - 1] : undefined
  for (const s of video.scenes) {
    s.frame.classList.toggle('on', s === scene || s === before)
    s.frame.style.zIndex = s === scene ? 1 : 0
    s.frame.style.clipPath = s.frame.style.opacity = ''
    s.clip.firstChild.style.transform = `scaleX(${Math.min(1, Math.max(0, (t - s.start) / s.length))})`
  }
  if (before) {
    ask(before.frame, { type: 'seek', t: before.length })
    const p = local / TURN
    Object.assign(scene.frame.style, video.turn(1 - (1 - p) ** 3))
  }
  ask(scene.frame, { type: 'seek', t: local })
  const line = scene.lines.findLast((l) => l[0].start <= local + 0.05) ?? scene.lines[0]
  const key = line ? `${scene.start}|${line[0].start}|${line.filter((w) => w.start <= local).length}` : ''
  if ($('caption').dataset.key !== key) {
    $('caption').dataset.key = key
    $('caption').replaceChildren(
      ...(line
        ? [
            element(
              'span',
              {},
              ...line.flatMap((w, i) => [
                i ? ' ' : '',
                w.start <= local && local < (line[i + 1]?.start ?? Infinity) ? element('b', { textContent: w.text }) : w.text,
              ]),
            ),
          ]
        : []),
    )
  }
  $('time').value = `${clock(t)} / ${clock(video.length)}`
}

function pause() {
  $('sound').pause()
}
async function toggle() {
  if (!video) return
  if (!$('sound').paused) return pause()
  try {
    await $('sound').play()
  } catch {
    status('Your browser blocked the sound. Tap play again.', true)
  }
}
function tick() {
  if ($('sound').paused) return
  draw()
  requestAnimationFrame(tick)
}

document.body.append(element('audio', { id: 'sound', preload: 'auto' }))
$('sound').addEventListener('play', () => {
  $('big-play').hidden = true
  $('strip').classList.add('playing')
  $('play').ariaLabel = 'Pause'
  tick()
})
$('sound').addEventListener('pause', () => {
  $('strip').classList.remove('playing')
  $('play').ariaLabel = 'Play'
})
$('sound').addEventListener('seeked', () => draw())
$('sound').addEventListener('ended', () => {
  $('big-play').hidden = false
})
$('play').onclick = $('big-play').onclick = toggle

function fit() {
  $('frames').style.transform = `scale(${$('screen').clientWidth / 1280})`
}
new ResizeObserver(fit).observe($('screen'))
