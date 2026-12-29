import { guestHeaders } from './guest.js'
import { plainScene, sceneDocument } from './scene.js'
import { LANGUAGES, codeOf, fontCss } from './languages.js'
import { join } from './sound.js'
import { turn } from './knobs.js'
import { applyRemix, cleanRemix, fromCode, touches } from './remix.js'
import { TURN, TURNS } from './frame.js'
import { feelOf, filterOf, moodAt, poseAt, transformOf } from './feel.js'
import { checkLine, moodLine, pictureTime, relabel, reword, variantFile, variantOf, voiceDetail, voiceOf } from './versions.js'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const demoMode = params.get('demo') === '1'
/** Only the picture, for a frame on the home page: silent until the page around it asks for sound. */
const hero = demoMode && params.get('hero') === '1'
/** Only the picture too, but with its voice. The page around it has the controls, and may ask for stops (see play.js). */
const filmed = demoMode && !hero && params.get('film') === '1'
const calm = matchMedia('(prefers-reduced-motion: reduce)')
/** Sarvam Harness sets this to run the page inside the app; on its own, the page talks to the local server. */
const host = globalThis.code2videoHost
let stageScriptPromise
function stageScript() {
  if (host) return Promise.resolve(host.stageScript)
  return (stageScriptPromise ??= fetch('stage.js').then((r) => {
    if (!r.ok) throw new Error('The player script could not be loaded. Please try again.')
    return r.text()
  }).catch(() => {
    stageScriptPromise = undefined
    throw new Error('The player script could not be loaded. Please try again.')
  }))
}
const loadFont = async (file) => {
  const response = await fetch(host ? host.font(file) : `fonts/${file}.woff2`)
  if (!response.ok) throw new Error('The font could not be loaded.')
  return response.blob()
}
/** A short breath between scenes, in seconds. */
const TAIL = 0.45

let run
/** What is on the screen now. */
let video
/** The finished video in every language and voice opened so far: { original, voice, shown, wanted, versions, offered, listed, sample, busy, opening }. */
let film

/** Sarvam's rate limit passes in seconds, so a step waits for it. Scenes count their own tries (see makeScene). */
async function post(path, body, signal) {
  for (let wait = 1; ; wait++)
    try {
      return await send(path, body, signal)
    } catch (error) {
      if (signal.aborted || path === 'scene' || path === 'edit' || wait > 3 || !/\((?:429|503)\)/.test(error.message ?? '')) throw error
      await new Promise((resolve) => setTimeout(resolve, 2500 * wait))
      signal.throwIfAborted()
    }
}

async function send(path, body, signal) {
  if (demoMode) throw new Error('This page only plays finished videos.')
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
      headers: { 'content-type': 'application/json', ...guestHeaders() },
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
    if (signal.aborted) abort()
  })
}

/** Loads a scene and has it review itself. No answer means its code never finished. */
async function load(code, look, about, signal, checked = false) {
  const duration = about.length
  const frame = element('iframe', { title: 'Video scene', tabIndex: -1 })
  // Scripts only: the frame gets its own empty origin, so it cannot read this page or its storage.
  frame.setAttribute('sandbox', 'allow-scripts')
  const fonts = look.style ? await fontCss(about.language, loadFont) : ''
  const script = await stageScript()
  signal.throwIfAborted()
  frame.srcdoc = sceneDocument(code, look, script, { ...about, fonts })
  const ready = reply(frame, 'ready', signal)
  $('frames').append(frame)
  if (!(await ready)) return { frame, problems: ['the scene did not load; its code may be stuck in a loop'] }
  if (checked) return { frame, problems: [] }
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
  const voice = await post('voice', { text: scene.narration, language: board.language, delivery: scene.delivery, ticket: board.ticket, ref }, signal)
  const length = voice.duration + TAIL
  say('Waiting for the drawings')
  const { symbols, drawn, parts } = await art
  const about = { scene, said: saidIn(board), language: board.language, symbols, length, index }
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
      if (/\((?:429|503)\)/.test(error.message)) {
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
  return { ...voice, length, pictureLength: length, frame: best.frame, code: best.code, log, note: card.note.textContent }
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
const serious = (problem) => /blank|failed|did not|could not|matches it|leaves the stage|overlap|hidden behind|behind the heading|points at nothing|that is hidden|sign twice|match the narration/.test(problem)
const score = (problems) => problems.length + 10 * problems.filter(serious).length
/** Everything that is said in a video. A picture may show a number that comes in another scene. */
const saidIn = (board) => board.scenes.map(({ narration }) => narration).join(' ')
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ---------- Making a video ----------

/** Clears the last video and starts a new run; anything still working for the old one is abandoned. */
function begin(message) {
  run?.abort()
  run = new AbortController()
  pause()
  for (const { url } of film?.versions.values() ?? []) if (url) URL.revokeObjectURL(url)
  video = film = turning = poster = undefined
  presenter?.update() // presenter hook
  editor?.update() // edit hook
  teach?.update() // teach it back hook
  lesson?.update() // lesson hook
  tellStudy() // study hook
  $('languages').hidden = $('checks').hidden = $('voices').hidden = true
  showDownload?.()
  sayLanguage('')
  sayVoice('')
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
  // Inside another page's frame this would scroll that page.
  // Inside another page this would scroll that page too.
  if (!hero && !demoMode) $('studio').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' })
  return run.signal
}

const NO_ART = { symbols: '', drawn: [], parts: {} }

/** Shows the script and one empty clip per scene. */
function layOut(board) {
  for (const id of ['clips', 'scenes']) $(id).replaceChildren()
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
    const mood = element('small', { className: 'mood', lang: 'en', textContent: scene.delivery ? `Voice: ${moodLine(scene.delivery)}` : '', hidden: !scene.delivery })
    const li = element('li', {}, element('p', { textContent: scene.narration }), mood, note)
    $('scenes').append(li)
    $('clips').append(clip)
    return { li, note, clip, mood }
  })
}

/** Loads the scenes of a version. Until it is shown, they wait behind the ones on the screen. */
async function mount({ board, symbols, scenes }, signal) {
  const worn = scenes.map((scene) => wear(scene))
  const stale = scenes.map((scene, i) => !scene.frame || !sameCode(scene.code, worn[i].code))
  if (!stale.includes(true)) return
  const loaded = await Promise.all(
    scenes.map((scene, i) =>
      stale[i] && load(worn[i].code, board.look, { scene: board.scenes[i], said: saidIn(board), language: board.language, symbols, length: scene.pictureLength, index: i }, signal, scene.frame && remixed),
    ),
  )
  scenes.forEach((scene, i) => {
    if (!stale[i]) return
    scene.frame?.remove()
    Object.assign(scene, loaded[i], worn[i])
  })
}

// ---------- A film that a visitor has changed (see remix.js) ----------

/** What the visitor of the home page asked for. */
let remix = { parts: {} }
let remixed = false
const sameCode = (a, b) => a.stage === b.stage && a.style === b.style && a.animation === b.animation
/** The scene's own code stays in `plain`, so that every change starts from it and can be taken back. */
function wear(scene) {
  if (!remixed) return { code: scene.code }
  scene.plain ??= scene.code
  return applyRemix(scene.plain, remix)
}
let asked = 0
async function changeFilm(wanted) {
  const version = film?.shown
  if (!version) return
  const mine = ++asked
  remix = cleanRemix(film.sample, wanted)
  remixed = true
  const { board, symbols } = version
  const place = sceneAt(poster ?? now())
  // The scenes that change are loaded behind the picture, which goes on meanwhile.
  const fresh = await Promise.all(
    version.scenes.map(async (scene, index) => {
      const worn = wear(scene)
      if (sameCode(scene.code, worn.code)) return
      const { frame, problems } = await load(worn.code, board.look, { scene: board.scenes[index], said: saidIn(board), language: board.language, symbols, length: scene.pictureLength, index }, run.signal, true)
      return { frame, bad: problems.length > 0, ...worn }
    }),
  )
  if (mine !== asked || film?.shown !== version || fresh.some((scene) => scene?.bad)) {
    for (const scene of fresh) scene?.frame.remove()
    return
  }
  fresh.forEach((made, i) => {
    if (!made) return
    const { bad: _, ...parts } = made
    version.scenes[i].frame.remove()
    Object.assign(version.scenes[i], parts)
    Object.assign(video.scenes[i], parts)
  })
  if (poster !== undefined) seek(poster)
  poster = undefined
  turning = undefined
  // The change is seen at once: here, or in the first scene that has the drawing.
  const here = video.scenes.indexOf(sceneAt(now()).scene)
  if (!touches(video.scenes[here].plain ?? video.scenes[here].code, remix)) {
    const next = video.scenes.find((scene) => touches(scene.plain ?? scene.code, remix))
    if (next) seek(next.start + Math.min(1.5, next.length / 3))
  } else if (fresh[here] && place.local > video.scenes[here].length * 0.6) seek(video.scenes[here].start + Math.min(1.5, video.scenes[here].length / 3))
  draw()
  tell()
}

/** Listens to an expressive narration, so that the picture can follow it. */
async function feel({ sound, scenes, board }) {
  const context = new OfflineAudioContext(1, 1, 16000)
  const heard = await context.decodeAudioData(await (await sound()).arrayBuffer())
  let start = 0
  const placed = scenes.map(({ words, length }) => ({ words, start: (start += length) - length }))
  return feelOf(heard.getChannelData(0), heard.sampleRate, placed, board.scenes.map(({ delivery }) => delivery))
}

/** Puts a version on the screen, at the moment that was there. Answers false when the viewer has chosen another one meanwhile. */
async function present(version) {
  const mine = film
  const url = silent.on ? undefined : (version.url ??= URL.createObjectURL(await version.sound()))
  if (voiceOf(version) === 'expressive') version.feel ??= await feel(version).catch(() => undefined)
  if (film !== mine || mine.wanted !== keyOf(version.board.language, voiceOf(version))) return false
  const { board } = version
  const goes = playing()
  let place
  if (video) {
    const { scene, local } = sceneAt(poster ?? now())
    // While a waiting picture is shown, the voice waits somewhere else in the same scene.
    const heard = silent.on || poster === undefined ? local : Math.max(0, posterFor - scene.start)
    place = { index: video.scenes.indexOf(scene), part: heard / scene.length }
    if (!calm.matches) turning = { frame: scene.frame, t: pictureTime(scene, local), from: performance.now() }
  }
  pause()
  const cards = layOut(board)
  let start = 0
  video = {
    feel: version.feel,
    turn: TURNS[board.look.style] ?? TURNS.glow,
    scenes: version.scenes.map((scene, i) => {
      const { li, note, clip, mood } = cards[i]
      note.textContent = scene.note
      if (scene.voice === 'usual') mood.textContent = 'Voice: the usual one'
      else if (scene.again) mood.textContent += '. The first take did not sound like that, so it was recorded again'
      showCode(cards[i], scene.log, scene.code)
      const s = { ...scene, start, clip, li, lines: lines(scene.words) }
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
      poster = undefined
      seek(scene.start + 0.01)
      draw()
    }
  }
  const { checks } = board
  $('checks').hidden = !checks?.length
  if (checks?.length) {
    $('checks').querySelector('summary').textContent = `Script check: ${checkLine(checks)}`
    $('checks').querySelector('ul').replaceChildren(
      ...checks.map(({ name, ok, confidence, about }) =>
        element(
          'li',
          { textContent: `${name}: ${ok ? 'fine' : ok === null ? 'not sure' : 'possible problem'}${confidence === undefined ? '' : ` (${Math.round(confidence * 100)}% confident)`}` },
          ...(about?.length ? [element('ul', {}, ...about.map((text) => element('li', { textContent: text })))] : []),
        ),
      ),
    )
    // A mistake that a check can name is not hidden behind a click.
    $('checks').open = checks.some(({ ok, about }) => ok === false && about?.length)
  }
  const last = mine.shown
  mine.shown = version
  // A phone cannot hold the scenes of eleven languages. The original and the last two stay loaded; the others load again when asked for.
  for (const other of mine.versions.values())
    if (other !== version && other !== last && other !== mine.original)
      for (const scene of other.scenes) {
        scene.frame?.remove()
        scene.frame = undefined
      }
  const scene = video.scenes[place?.index ?? 0]
  // The voice goes on from the start of the line at the same point; without it the same picture stays and only the words change.
  const same = place ? place.part * scene.length : 0
  const line = scene.lines.findLast((l) => l[0].start <= same)
  const at = place ? scene.start + (silent.on ? same : Math.max(0.01, line?.[0].start ?? 0)) : 0
  poster = goes ? at : Math.max(at, scene.start + Math.min(2.5, scene.length - 0.2))
  posterFor = at
  $('making').textContent = ''
  $('play').disabled = false
  $('big-play').hidden = false
  showDownload?.()
  presenter?.update() // presenter hook
  draw()
  if (turning) go()
  if (url) await listen(url, at)
  else seek(at)
  if (film !== mine || mine.shown !== version) return false
  const { usual } = voiceDetail(version)
  sayVoice(usual.length ? `The expressive voice was not available for ${usual.length === version.scenes.length ? 'this video' : `scene ${usual.join(', ')}`}, so you hear the usual voice there.` : '')
  showLanguages()
  if (goes) await play()
  tell()
  return true
}

// ---------- One video, many languages and two voices ----------

/** How a version is known in `film.versions`. */
const keyOf = (language, voice) => `${language} ${voice}`

/** Whether this page can make a new language. An app around it says so when it can pass the translation on. */
const canTranslate = !demoMode && (!host || !!host.translates)

function openFilm(original, { sample, listed = [], expressive = [], lessons = [] } = {}) {
  const own = original.board.language,
    voice = voiceOf(original)
  // Videos from before there were art directions have their words drawn into the picture.
  const makes = canTranslate && !!original.board.look.style
  const short = (code) => LANGUAGES[code].lang
  film = {
    original,
    sample,
    listed,
    /** Languages in which the sample comes with a lesson pack. */
    lessons,
    /** Languages in which the sample also comes with the expressive voice, when it was not made for that voice. */
    expressive: voice === 'natural' ? expressive : [],
    voice,
    wanted: keyOf(own, voice),
    versions: new Map([[keyOf(own, voice), original]]),
    opening: new Map(),
    offered: Object.keys(LANGUAGES).filter((code) => code === own || listed.includes(short(code)) || makes),
  }
  $('language-list').replaceChildren(
    ...film.offered.map((code) => {
      const button = element('button', { type: 'button', lang: short(code), textContent: LANGUAGES[code].own, onclick: () => watchIn(code) })
      button.dataset.code = code
      if (code === own) button.title = 'The original'
      return button
    }),
  )
}

/** Whether a version is here already, or came with the sample. */
const exists = (mine, code, voice) => mine.versions.has(keyOf(code, voice)) || (voice === mine.voice ? mine.listed : mine.expressive).includes(LANGUAGES[code].lang)
/** The voice to go on with in another language: the one that plays now, where there is one. */
const voiceIn = (mine, code) => {
  const now = mine.wantedVoice ?? (mine.shown ? voiceOf(mine.shown) : mine.voice)
  return exists(mine, code, now) ? now : mine.voice
}
const needsMaking = (code) => !exists(film, code, voiceIn(film, code))

/** Whether this server has the expressive voice (see ready.js). */
const canPerform = () => !demoMode && !host && document.documentElement.dataset.expressive === 'true'
/** The public site makes a voice only for scripts it has signed. A server on this computer does so for samples too. */
const isSigned = ({ ticket, board }) => !!(ticket ?? board.ticket) || ['localhost', '127.0.0.1'].includes(location.hostname)

function showVoices() {
  const { shown } = film
  const code = shown?.board.language
  const both = !!shown && exists(film, code, 'natural') && exists(film, code, 'expressive')
  $('voice-switch').hidden = !both
  for (const button of $('voice-switch').children) button.ariaPressed = String(!!shown && voiceOf(shown) === button.dataset.voice)
  $('hear').hidden = !shown || both || !canPerform() || voiceOf(shown) === 'expressive' || !!film.original.own || !isSigned(shown)
  $('hear').disabled = !!film.busy
  $('voices').hidden = $('voice-switch').hidden && $('hear').hidden && !$('voice-status').textContent
}
for (const button of $('voice-switch').children) button.onclick = () => film?.shown && watchIn(film.shown.board.language, button.dataset.voice)
$('hear').onclick = () => film?.shown && watchIn(film.shown.board.language, 'expressive')
addEventListener('code2video:expressive', () => film && showVoices())

function showLanguages() {
  $('languages').hidden = film.offered.length < 2
  for (const button of $('language-list').children) {
    const { code } = button.dataset
    button.ariaPressed = String(film.shown?.board.language === code)
    button.ariaBusy = String(film.opening.has(keyOf(code, voiceIn(film, code))))
    // One new language at a time, because each one is recorded for the viewer. The finished ones can still be watched.
    button.ariaDisabled = String(!!film.busy && needsMaking(code))
  }
  showVoices()
  editor?.update(film) // edit hook
  teach?.update() // teach it back hook
  lesson?.update() // lesson hook
  tellStudy() // study hook
}
function sayVoice(text, bad = false) {
  $('voice-status').textContent = text
  $('voice-status').classList.toggle('bad', bad)
}
function sayLanguage(text, bad = false) {
  $('language-status').textContent = text
  $('language-status').classList.toggle('bad', bad)
}

async function watchIn(language, voice = voiceIn(film, language)) {
  const mine = film,
    { signal } = run
  const making = !exists(mine, language, voice)
  if (making && mine.busy) return
  const performs = voice !== mine.voice
  const say = performs ? sayVoice : sayLanguage
  mine.wanted = keyOf(language, voice)
  // A language chosen while a voice is still loading keeps that voice.
  mine.wantedVoice = voice
  if (!mine.busy) sayLanguage('')
  if (mine.versions.get(mine.wanted) === mine.shown) return
  if (making) mine.busy = language
  let made
  try {
    const version = versionIn(mine, language, voice, signal)
    showLanguages()
    made = await version
    if (making) mine.busy = undefined
    if (film !== mine) return
    // What present() says about the voice stays.
    if (await present(made)) sayLanguage('')
    else if (film === mine && making) say(`${performs ? `The expressive voice in ${LANGUAGES[language].name}` : LANGUAGES[language].name} is ready to watch.`)
    // The film was changed while this language was loading.
    if (remixed && film === mine && mine.shown === made && made.scenes.some((scene) => !sameCode(scene.code, wear(scene).code))) await changeFilm(remix)
  } catch (error) {
    if (film !== mine || signal.aborted) return
    if (mine.wanted === keyOf(language, voice)) {
      mine.wanted = keyOf(mine.shown.board.language, voiceOf(mine.shown))
      mine.wantedVoice = undefined
    }
    say(error.message, true)
  } finally {
    if (making && mine.busy === language) mine.busy = undefined
    if (film === mine) {
      showLanguages()
      tellVoice()
    }
  }
}

addEventListener('code2video:forget-voice', () => {
  // The versions that Undo can bring back forget it too.
  for (let version = film?.original; version; version = version.before) version.ref = undefined
})

// edit hook: change a scene of a video made here. Not loaded in the demo or hero, nor in a harness that cannot pass it on.
let editor
if (!demoMode && (!host || host.edits))
  import('./edit.js').then(({ setupEdit }) => {
    editor = setupEdit({ after: $('strip'), post, makeScene, replace, refresh: showLanguages, signal: () => run.signal, microphone: !host })
    if (film) editor.update(film)
  })

/** Puts an edited, or undone, original on the screen. Its other languages no longer match, so they are dropped. */
async function replace(version, number) {
  const { signal } = run
  await mount(version, signal)
  signal.throwIfAborted()
  // The recording may have been deleted while the scenes were loading.
  if (!film.original.ref) version.ref = undefined
  pause()
  const kept = new Set(version.scenes.map((scene) => scene.frame))
  for (const frame of [...$('frames').children]) if (!kept.has(frame)) frame.remove()
  for (const { url } of film.versions.values()) if (url) URL.revokeObjectURL(url)
  video = turning = poster = undefined
  sayLanguage('')
  openFilm(version, {})
  await present(version)
  signal.throwIfAborted()
  // Shows the first scene that changed.
  const scene = video.scenes[number - 1]
  posterFor = scene.start + 0.01
  seek(posterFor)
  poster = scene.start + Math.min(2.5, scene.length - 0.2)
  draw()
}

/** A version with its scenes loaded: one from before, one that came with the sample, or a new one. */
function versionIn(mine, language, voice, signal) {
  const key = keyOf(language, voice)
  if (!mine.opening.has(key))
    mine.opening.set(
      key,
      (async () => {
        let version = mine.versions.get(key)
        const performs = voice !== mine.voice
        const isNew = !exists(mine, language, voice)
        version ??= !isNew ? await bundled(mine, language, voice, signal) : performs ? await performed(mine, language, signal) : await translated(mine, language, signal)
        await mount(version, signal)
        mine.versions.set(key, version)
        if (isNew) {
          for (const scene of version.scenes) {
            const flaw = scene.problems.find(serious)
            scene.log = [`${LANGUAGES[language].name}, same code: ${scene.problems.join('; ') || 'no problems found'}`]
            const what = performs ? 'The same pictures as with the natural voice.' : 'The same scene, with new words and a new voice.'
            scene.note = flaw ? `${what} Self Review found a problem in it: ${flaw}.` : what
          }
          const { board, symbols, scenes } = version
          const detail = {
            board, symbols, scenes, sound: await version.sound(), file: variantFile(version), ...voiceDetail(version),
            // The name to save it under, after the sample's: <id>.hi or <id>.x-hi.
            variant: `${performs ? 'x-' : ''}${LANGUAGES[language].lang}`,
            ...(performs ? {} : { translatedFrom: mine.original.board.language }),
          }
          dispatchEvent(new CustomEvent('code2video:ready', { detail }))
        }
        return version
      })().finally(() => mine.opening.delete(key)),
    )
  return mine.opening.get(key)
}

async function translated({ original }, language, signal) {
  // A video in the viewer's own voice keeps that voice in every language.
  const { ref } = original
  const { name } = LANGUAGES[language],
    { board } = original
  sayLanguage(`Translating into ${name}`)
  const { ticket, ...words } = await post(
    'translate',
    {
      board: {
        title: board.title,
        language: board.language,
        scenes: board.scenes.map(({ narration, heading, items, delivery }) => ({ narration, heading, items, delivery })),
      },
      target: language,
    },
    signal,
  )
  const next = reword(board, words)
  const say = (done) => sayLanguage(`Recording the narration in ${name}: ${done} of ${next.scenes.length}`)
  const codes = original.scenes.map(({ code }, i) => relabel(code, board, next, i))
  return { board: next, ticket, symbols: original.symbols, ...(await recorded(next, original.scenes, codes, { ticket, ref }, say, signal)) }
}

/** The same words and pictures in the expressive voice. Only the moods are new. */
async function performed(mine, language, signal) {
  const natural = await versionIn(mine, language, mine.voice, signal)
  const { ticket: _, ...board } = natural.board
  sayVoice('Choosing how to say each sentence')
  const { delivery, ticket } = await post(
    'delivery',
    {
      board: { title: board.title, language, scenes: board.scenes.map(({ narration }) => ({ narration })) },
      ticket: natural.ticket ?? natural.board.ticket,
    },
    signal,
  )
  const next = { ...board, scenes: board.scenes.map((scene, i) => ({ ...scene, delivery: delivery[i] })) }
  const say = (done) => sayVoice(`Recording the expressive voice: ${done} of ${next.scenes.length}`)
  const codes = natural.scenes.map(({ code }) => code)
  return { board: next, symbols: natural.symbols, ...(await recorded(next, natural.scenes, codes, { ticket }, say, signal)) }
}

/** Records every scene of a board again, for pictures that are finished. */
async function recorded(board, pictures, codes, { ticket, ref }, say, signal) {
  let done = 0
  say(done)
  const scenes = await Promise.all(
    board.scenes.map(async (scene, i) => {
      const record = () => post('voice', { text: scene.narration, language: board.language, delivery: scene.delivery, ticket, ref }, signal)
      const voice = await record().catch((error) => {
        if (signal.aborted) throw error
        return record()
      })
      say(++done)
      // The code was written to last as long as the first voice; pictureLength keeps that for the player.
      return { ...voice, length: voice.duration + TAIL, pictureLength: pictures[i].pictureLength, code: codes[i], log: [], note: '' }
    }),
  )
  const sound = join(scenes.map(({ audio, length }) => ({ audio, length })))
  return { scenes, sound: async () => sound }
}

async function bundled({ original, sample, voice: usual }, language, voice, signal) {
  const name = `${sample}.${voice === usual ? '' : 'x-'}${LANGUAGES[language].lang}`
  // A changed film gives its own code to the other languages, and they are changed by themselves.
  const own = { ...original, scenes: original.scenes.map((scene) => ({ ...scene, code: scene.plain ?? scene.code })) }
  return { ...variantOf(own, await sampleJson(name, signal)), sound: sampleSound(name) }
}

function failed(error, signal) {
  // A newer run has taken over the page.
  if (run.signal !== signal) return
  run.abort()
  $('making').textContent = ''
  $('studio').hidden = true
  status(error.message, true)
  // The page had moved down to the video, which is gone now.
  if (!demoMode && !host) $('status').scrollIntoView({ block: 'center' })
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
        if (!radio) return
        radio.checked = true
        radio.dispatchEvent(new Event('change', { bubbles: true }))
      },
      post,
    })
  })

/** Your own voice always wins, and the form says so before a video is made. */
function noteVoice() {
  const both = $('form').elements.voice.value === 'expressive' && voiceInput?.currentVoice()
  $('voice-note').textContent = both ? 'Your own voice is on, so it is used instead of the expressive one.' : ''
}
addEventListener('code2video:own-voice', noteVoice)
for (const radio of $('form').elements.voice) radio.addEventListener('change', noteVoice)

/** A link such as ?sample=bees&save=1 goes to the buttons that save the film. */
async function saveLink() {
  if (demoMode || !params.get('sample') || params.get('save') !== '1') return
  for (let n = 0; n < 100 && !(video && film?.shown); n++) await new Promise((resolve) => setTimeout(resolve, 100))
  $('download').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' })
}

// presenter hook: a drawn character beside the picture, whose mouth follows the voice. Not in the picture on the home page, a film with stops or the harness.
let presenter, presenterParts
/** Kept here too, because the demos page may choose before the presenter has loaded. */
let wantedPresenter = params.get('presenter')
if (!hero && !filmed && !host && $('presenters'))
  import('./presenter.js').then((parts) => {
    presenterParts = parts
    presenter = parts.setupPresenter({
      screen: $('screen'),
      canvas: $('presenter'),
      picker: demoMode ? undefined : $('presenters'),
      initial: wantedPresenter,
      calm,
      current: () =>
        video && film?.shown && { version: film.shown, look: film.shown.board.look, feel: video.feel, t: sceneAt(poster ?? now()).t, waiting: poster !== undefined },
      changed: fit,
    })
  })
/** What a downloaded video needs of the presenter. The track may still be on its way. */
const presenterInFile = () =>
  presenter?.id()
    ? { id: presenter.id(), track: presenterParts.trackOf(film.shown.sound).catch(() => undefined), feel: video.feel, still: calm.matches }
    : undefined

// download hook: a video file, made in this browser. Not in the picture on the home page or inside the harness app.
let showDownload
if (!hero && !filmed && !host)
  import('./download.js').then(({ setupDownload }) => {
    showDownload = setupDownload({
      title: $('title'),
      current: () =>
        video && film?.shown && { board: film.shown.board, symbols: film.shown.symbols, sound: film.shown.sound, feel: calm.matches ? undefined : video.feel, scenes: video.scenes, length: video.length, turn: video.turn, second: study?.second(), signal: run.signal, presenter: presenterInFile() },
      stageScript,
      loadFont,
      turn: TURN,
    })
    // onefile hook: the finished film as one .html file that plays offline.
    import('./onefile.js').then(({ setupOneFile }) => {
      const showVideo = showDownload
      const showOneFile = setupOneFile({
        box: $('download'),
        current: () =>
          video && film?.shown && { board: film.shown.board, symbols: film.shown.symbols, sound: film.shown.sound, scenes: video.scenes, length: video.length, second: study?.second(), signal: run.signal, presenter: presenter?.id() },
        trackOf: (sound) => presenterParts.trackOf(sound),
        languages: () => (film ? film.offered.filter((code) => !needsMaking(code)) : []),
        // Read without mounting, so no frames are added and nothing on the screen changes.
        versionIn: async (code) => {
          const mine = film,
            voice = voiceIn(mine, code)
          const version = mine.versions.get(keyOf(code, voice)) ?? (await bundled(mine, code, voice, run.signal))
          return { ...version, scenes: version.scenes.map((scene) => ({ ...scene, code: wear({ ...scene }).code })) }
        },
        stageScript,
        loadFont,
        lines,
      })
      showDownload = () => {
        showVideo()
        showOneFile()
      }
      saveLink()
    })
  })

// study hook: captions in a second language, words that can be pressed, and a comic page. Not in the demo, hero, film or harness.
let study, comic
function tellStudy() {
  study?.update()
  comic?.update()
}
if (!demoMode && !hero && !filmed && !host)
  Promise.all([import('./study.js'), import('./comic.js')]).then(async ([{ setupStudy }, { setupComic }]) => {
    study = setupStudy({
      current: () => (video && film?.shown ? { film, shown: film.shown, scenes: video.scenes } : undefined),
      sampleJson: (name) => sampleJson(name, run.signal),
      go(index, t) {
        poster = undefined
        turning = undefined
        seek(video.scenes[index].start + t + 0.01)
        draw()
        play()
      },
      redraw: draw,
      changed: () => comic?.update(),
    })
    comic = setupComic({
      current: () => video && film?.shown && { board: film.shown.board, symbols: film.shown.symbols, scenes: video.scenes, second: study.second(), signal: run.signal },
      stageScript,
      loadFont,
    })
    tellStudy()
    // A link such as ?sample=bees&lang=te&second=en&comic=1 opens the video with these.
    if (!params.get('sample') || !(params.get('second') || params.get('comic'))) return
    for (let n = 0; n < 100 && !(video && film?.shown); n++) await new Promise((resolve) => setTimeout(resolve, 100))
    if (params.get('second')) await study.choose(params.get('second'))
    if (params.get('comic') === '1') {
      $('comic').scrollIntoView({ block: 'center' })
      comic.open()
    }
  })

// Teach it back: compare a learner's explanation with the finished script. Not in the demo, hero, film or harness.
let teach
if (!demoMode && !hero && !filmed && !host)
  import('./teach.js').then(({ setupTeach }) => {
    const scriptTicketOf = (version) => {
      for (const ticket of [version?.ticket, version?.board?.ticket]) {
        if (typeof ticket !== 'string' || !ticket) continue
        try {
          const part = ticket.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
          const bytes = Uint8Array.from(atob(part + '='.repeat((4 - (part.length % 4)) % 4)), (c) => c.charCodeAt(0))
          if (typeof JSON.parse(new TextDecoder().decode(bytes))?.script === 'string') return ticket
        } catch {}
      }
    }
    teach = setupTeach({
      current: () => {
        if (!video || !film?.shown) return
        const shown = film.shown
        const base = film.versions.get(keyOf(shown.board.language, film.voice))
        const ticket = scriptTicketOf(shown) ?? (base !== shown ? scriptTicketOf(base) : undefined)
        const { title, language, scenes } = shown.board
        return {
          ...(ticket ? { ticket } : {}),
          board: { title, language, scenes: scenes.map(({ narration }) => ({ narration })) },
        }
      },
      pause,
      watch: (index) => {
        const scene = video?.scenes[index]
        if (!scene) return
        pause()
        poster = undefined
        seek(scene.start + 0.01)
        draw()
        play()
        $('screen').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'nearest' })
      },
    })
    if (film) teach.update()
  })

// lesson hook: a lesson plan, a quiz and homework from the finished video's script. Not in the demo, hero, film or harness.
let lesson
if (!demoMode && !hero && !filmed && !host)
  import('./lesson.js').then(({ setupLesson }) => {
    // A ticket names a script when its payload carries `script`; a ticket for the expressive voice only names its moods.
    const scriptTicketOf = (version) => {
      for (const ticket of [version?.ticket, version?.board?.ticket]) {
        if (typeof ticket !== 'string' || !ticket) continue
        try {
          const part = ticket.split('.')[0].replace(/-/g, '+').replace(/_/g, '/')
          const bytes = Uint8Array.from(atob(part + '='.repeat((4 - (part.length % 4)) % 4)), (c) => c.charCodeAt(0))
          if (typeof JSON.parse(new TextDecoder().decode(bytes))?.script === 'string') return ticket
        } catch {}
      }
    }
    lesson = setupLesson({
      current: () => {
        if (!video || !film?.shown) return
        const shown = film.shown
        // An expressive version has the same words as the one the film was made in, whose ticket names its script.
        const base = film.versions.get(keyOf(shown.board.language, film.voice))
        const ticket = scriptTicketOf(shown) ?? (base !== shown ? scriptTicketOf(base) : undefined)
        const { title, language, scenes } = shown.board
        return {
          ...(typeof ticket === 'string' && ticket ? { ticket } : {}),
          ...(film.sample && film.lessons.includes(LANGUAGES[language].lang) ? { ready: `samples/${film.sample}.lesson.json` } : {}),
          board: { title, language, scenes: scenes.map(({ narration }) => ({ narration })) },
        }
      },
    })
    if (film) lesson.update()
    // A link such as ?sample=bees&lesson=1 opens that sample with its pack, waiting to be played.
    const sample = params.get('sample')
    if (params.get('lesson') === '1' && sample && /^[a-z0-9-]+$/.test(sample) && !film)
      playSample(sample, params.get('lang'), params.get('voice')).then(() => {
        if (film?.sample !== sample) return
        pause()
        return lesson.open()
      })
  })

$('form').addEventListener('submit', async (event) => {
  event.preventDefault()
  if (demoMode) return
  const choice = new FormData(event.target)
  const ref = voiceInput?.currentVoice() // inputs hook: read once, so every scene has the same voice
  const expressive = choice.get('voice') === 'expressive'
  const signal = begin('Writing the script'),
    started = performance.now()
  $('create').disabled = true
  // Leaving now would lose the video and the day's turn it used. Each run has its own, so an older one cannot remove it.
  const warn = (event) => event.preventDefault()
  addEventListener('beforeunload', warn)
  try {
    const board = await post(
      'plan',
      { topic: $('topic').value.trim(), language: choice.get('language'), style: choice.get('style') || undefined, voice: expressive && !ref ? 'expressive' : undefined },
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
    const { symbols } = await art
    openFilm({ board, symbols, scenes, ref, own: !!ref, art: await art, sound: async () => sound })
    await present(film.original)
    signal.throwIfAborted()
    const instead = !expressive ? '' : ref ? ' It has your own voice, not the expressive one.' : voiceOf(film.original) === 'natural' ? ' The expressive voice is not available right now, so it has the natural one.' : ''
    status(`Ready in ${Math.round((performance.now() - started) / 1000)} seconds.${instead}`)
    dispatchEvent(new CustomEvent('code2video:ready', { detail: { board, symbols, scenes, sound, ...voiceDetail({ board, scenes }) } }))
  } catch (error) {
    failed(error, signal)
  } finally {
    removeEventListener('beforeunload', warn)
    if (run.signal === signal || run.signal.aborted) $('create').disabled = false
  }
})

// The home page sends a topic here, with a language and a look. Only the viewer starts a video, because it uses up one of the day's.
if (!demoMode && !host && params.get('topic')) {
  $('topic').value = params.get('topic').slice(0, 1500)
  for (const name of ['language', 'style'])
    for (const radio of $('form').elements[name]) if (radio.value && radio.value === params.get(name)) radio.checked = true
  $('topic').focus({ preventScroll: true })
}

// ---------- Samples: finished videos that need no credits ----------

const sampleFile = async (name, signal) => {
  const response = await fetch(`samples/${name}`, { signal })
  if (!response.ok) throw new Error('This sample could not be opened. Try another one.')
  return response
}
const sampleJson = async (name, signal) => (await sampleFile(`${name}.json`, signal)).json()
/** The voice of a sample, fetched when it is first needed. */
function sampleSound(name) {
  let blob
  return () =>
    (blob ??= sampleFile(`${name}.mp3`)
      .then((r) => r.blob())
      .catch((error) => {
        blob = undefined
        throw error
      }))
}
let list
const samples = () => (list ??= fetch('samples/index.json').then((r) => {
  if (!r.ok) throw new Error('The sample list could not be loaded.')
  return r.json()
}).catch(() => {
  list = undefined
  return []
}))

/** `short` is a language such as hi. A sample that does not have it plays in its own, and without the expressive voice in the natural one. */
async function playSample(id, short, voice) {
  const signal = begin('Opening the sample')
  $('create').disabled = false
  try {
    const { languages: listed = [], expressive = [], lessons = [] } = (await samples()).find((sample) => sample.id === id) ?? {}
    const original = { ...(await sampleJson(id, signal)), sound: sampleSound(id) }
    for (const scene of original.scenes) scene.pictureLength ??= scene.length
    signal.throwIfAborted()
    openFilm(original, { sample: id, listed, expressive, lessons })
    const own = original.board.language
    const wanted = listed.includes(short) ? codeOf(short) : own
    const tries = [[wanted, film.voice]]
    if (voice && voice !== film.voice && exists(film, wanted, voice)) tries.unshift([wanted, voice])
    if (wanted !== own) tries.push([own, film.voice])
    for (const [i, [language, voice]] of tries.entries())
      try {
        film.wanted = keyOf(language, voice)
        const version = await versionIn(film, language, voice, signal)
        signal.throwIfAborted()
        await present(version)
        break
      } catch (error) {
        if (signal.aborted || i === tries.length - 1) throw error
      }
    tellVoice()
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
  if (sample && /^[a-z0-9-]+$/.test(sample)) queueMicrotask(() => (hero ? playHero(sample) : filmed ? playFilm(sample) : playDemo(sample)))
} else if (!host) {
  const sample = params.get('sample')
  const openingSample = !!sample && /^[a-z0-9-]+$/.test(sample)
  if (openingSample) $('samples').hidden = true
  if (openingSample && params.get('lesson') !== '1')
    queueMicrotask(() => playSample(sample, params.get('lang'), params.get('voice')))
  samples()
    .then((list) => {
      $('samples').hidden = openingSample || !list.length
      $('sample-list').append(
        ...list.map(({ id, title, detail, look }) => {
          const picture = element('img', { src: `samples/thumbs/${id}.jpg`, alt: '', width: 640, height: 360, loading: 'lazy' })
          picture.style.background = look.bg
          return element(
            'button',
            { type: 'button', onclick: () => playSample(id) },
            picture,
            element('strong', { textContent: title }),
            element('span', { textContent: detail }),
          )
        }),
      )
    })
    .catch(() => {})
}

/** Tells the demos page which language and voice play, because a version may be missing. Says nothing while another one is on its way. */
function tellVoice() {
  if (!demoMode || hero || filmed || !film?.shown || parent === window) return
  const { language } = film.shown.board
  if (film.wanted !== keyOf(language, voiceOf(film.shown))) return
  parent.postMessage({ code2video: 'voice', sample: film.sample, lang: LANGUAGES[language].lang, voice: voiceOf(film.shown) }, location.origin)
}
/** The demos page switches the language, voice and presenter without loading the player again, so the video goes on. */
function playDemo(sample) {
  const opened = playSample(sample, params.get('lang'), params.get('voice'))
  window.addEventListener('message', async ({ source, origin, data }) => {
    if (source !== parent || parent === window || origin !== location.origin || data?.code2video !== 'watch') return
    // A presenter comes on its own and only changes the drawing, so the voice is left alone.
    if (data.presenter !== undefined) {
      wantedPresenter = data.presenter === 'none' ? '' : data.presenter
      presenter?.choose(wantedPresenter)
      return
    }
    await opened
    if (!film?.shown) return
    const code = codeOf(data.lang)
    if (!code || !['natural', 'expressive'].includes(data.voice)) return tellVoice()
    // The page asks for natural when it offers no choice, but a film made expressive, such as the seed story, has only that voice.
    const voice = exists(film, code, data.voice) ? data.voice : film.voice
    if (exists(film, code, voice)) watchIn(code, voice)
    else tellVoice()
  })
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

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * The time comes from the narration. The silent picture on the home page has its own clock instead,
 * because some browsers do not let even a muted sound start by itself.
 */
const silent = { on: hero, going: false, at: 0, since: 0 }
const now = () => (silent.on ? silent.at + (silent.going ? (performance.now() - silent.since) / 1000 : 0) : $('sound').currentTime)
const playing = () => (silent.on ? silent.going : !$('sound').paused)
function seek(t) {
  if (silent.on) Object.assign(silent, { at: t, since: performance.now() })
  else $('sound').currentTime = t
}
/** A moment shown while the video waits to be played, because a scene starts out nearly empty. */
let poster
/** Where the voice waits meanwhile. Any other place was chosen by the viewer. */
let posterFor = 0
/** The last picture of the language before, while the new one comes in over it: { frame, t, from }. */
let turning

function sceneAt(at) {
  const t = Math.min(at, video.length - 0.01)
  const scene = video.scenes.findLast((s) => s.start <= t) ?? video.scenes[0]
  return { t, scene, local: t - scene.start }
}

function draw() {
  if (!video) return
  const { t, scene, local } = sceneAt(poster ?? now())
  const turned = turning ? (performance.now() - turning.from) / 1000 : local
  if (turning && turned >= TURN) turning = undefined
  // The new scene comes in over the last picture of the one before it.
  const last = poster === undefined && local < TURN ? video.scenes[video.scenes.indexOf(scene) - 1] : undefined
  const before = turning ?? (last && { frame: last.frame, t: last.pictureLength })
  for (const frame of $('frames').children) {
    frame.classList.toggle('on', frame === scene.frame || frame === before?.frame)
    frame.style.zIndex = frame === scene.frame ? 1 : 0
    frame.style.clipPath = frame.style.opacity = ''
  }
  for (const s of video.scenes) s.clip.firstChild.style.transform = `scaleX(${Math.min(1, Math.max(0, (t - s.start) / s.length))})`
  if (before) {
    ask(before.frame, { type: 'seek', t: before.t })
    const p = Math.min(1, (turning ? turned : local) / TURN)
    Object.assign(scene.frame.style, video.turn(1 - (1 - p) ** 3))
  }
  pose(t)
  // The code may have been written for a voice of another length. Captions follow the voice.
  ask(scene.frame, { type: 'seek', t: pictureTime(scene, local) })
  const line = scene.lines.findLast((l) => l[0].start <= local + 0.05) ?? scene.lines[0]
  const under = study?.caption(video.scenes.indexOf(scene), scene, local)
  study?.follow(scene, local)
  const key = line ? `${scene.start}|${line[0].start}|${line.filter((w) => w.start <= local).length}|${under?.text ?? ''}` : ''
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
            ...(under ? [element('small', { lang: under.lang }, element('span', { textContent: under.text }))] : []),
          ]
        : []),
    )
  }
  $('time').value = `${clock(t)} / ${clock(video.length)}`
  presenter?.draw() // presenter hook
}

function pause() {
  if (silent.on) Object.assign(silent, { at: now(), going: false })
  else $('sound').pause()
}
async function play() {
  if (!video) return
  poster = undefined
  if (silent.on) {
    Object.assign(silent, { at: silent.at, going: true, since: performance.now() })
    return go()
  }
  try {
    await $('sound').play()
  } catch (error) {
    // Another language took over before the sound began.
    if (error.name === 'AbortError') return
    if (hero) hush()
    else if (filmed) report('blocked')
    else status('Your browser blocked the sound. Tap play again.', true)
  }
}
const toggle = () => (playing() ? pause() : play())
/** Gives the player another narration, at `t`. */
async function listen(url, t) {
  const sound = $('sound')
  if (sound.src !== url) {
    sound.src = url
    const known = new Promise((resolve) => {
      sound.addEventListener('loadedmetadata', () => resolve(true), { once: true })
      sound.addEventListener('error', () => resolve(false), { once: true })
    })
    // Some phones load no sound before the first tap. The page does not wait for that, and the sound starts at `t` then.
    if (!(await Promise.race([known, new Promise((resolve) => setTimeout(resolve, 1500))]))) {
      const waiting = poster
      known.then((loaded) => {
        if (loaded && sound.src === url && (sound.currentTime < 0.1 || poster === waiting)) sound.currentTime = t
      })
      return
    }
  }
  if (sound.src === url) sound.currentTime = t
}
let ticking = false
function tick() {
  ticking = !!video && (playing() || !!turning)
  if (!ticking) return
  if (silent.on && silent.going && now() >= video.length) seek(0)
  if (filmed) atStop()
  draw()
  if (performance.now() - told > 200) tell()
  if (filmed) report('time')
  requestAnimationFrame(tick)
}
function go() {
  if (!ticking) tick()
}

// ---------- The picture on the home page ----------

let told = 0
/** Tells the page around the picture what is playing. */
function tell() {
  if (!hero || !film?.shown || parent === window) return
  told = performance.now()
  const { scene, local } = sceneAt(poster ?? now())
  parent.postMessage(
    { code2video: 'state', added: scene.added ?? [], code: scene.code.animation, scene: video.scenes.indexOf(scene), at: pictureTime(scene, local), lang: LANGUAGES[film.shown.board.language].lang, time: poster ?? now(), length: video.length, sound: !silent.on, mood: video.feel && moodAt(video.feel, poster ?? now()) },
    location.origin,
  )
}
/** Goes on without sound. */
function hush() {
  const at = now()
  $('sound').pause()
  Object.assign(silent, { on: true, at, going: false })
  if (!calm.matches && !document.hidden) play()
}
async function setSound(on) {
  if (film?.shown && on && silent.on) {
    const version = film.shown
    try {
      version.url ??= URL.createObjectURL(await version.sound())
      await listen(version.url, now())
      // The language changed while the sound was on its way.
      if (film.shown !== version) return setSound(on)
      const at = now()
      silent.going = silent.on = false
      $('sound').currentTime = at
      if (!document.hidden) await play()
    } catch {
      // The sound did not arrive, so the silent picture goes on.
    }
  } else if (film?.shown && !on && !silent.on) hush()
  tell()
}
/** Changes one number in the code of a scene, for as long as this version stays loaded, and shows that moment again. */
async function turnKnob({ scene: index, changes, from }) {
  const version = film?.shown
  const scene = version && video.scenes[index]
  if (!scene || !Array.isArray(changes) || !changes.length || changes.length > 40) return
  // The places are counted, and a number stays a number, so the order of the changes does not matter.
  const animation = changes.reduce((code, change) => code && turn(code, change?.[0], change?.[1]), scene.code.animation)
  if (!animation) return
  // Shared with changeFilm: two scenes that load at once would undo each other.
  const mine = ++asked
  const { board, symbols } = version
  const code = { ...scene.code, animation }
  const { frame, problems } = await load(code, board.look, { scene: board.scenes[index], said: saidIn(board), language: board.language, symbols, length: scene.pictureLength, index }, run.signal, true)
  if (mine !== asked || film?.shown !== version || problems.length) return frame.remove()
  scene.frame.remove()
  // A number stays changed when the film is remixed afterwards.
  const own = changes.reduce((text, change) => turn(text, change?.[0], change?.[1]) ?? text, (scene.plain ?? scene.code).animation)
  const plain = { ...(scene.plain ?? scene.code), animation: own }
  Object.assign(scene, { frame, code, plain })
  Object.assign(version.scenes[index], { frame, code, plain })
  const local = Math.max(0, Number(from) - 0.3 || 0) * (scene.length / scene.pictureLength)
  poster = undefined
  turning = undefined
  seek(scene.start + Math.min(scene.length - 0.5, Math.max(0.02, local)))
  draw()
  tell()
}
async function playHero(sample) {
  /** Whether the picture should move when the page can be seen. */
  let moves = !calm.matches
  /** The page around it says when the picture is out of sight. */
  let resting = false
  // A shared link opens the film as somebody changed it.
  const shared = fromCode(params.get('remix'))
  if (shared?.film === sample) {
    remix = shared.remix
    remixed = true
  }
  const opened = playSample(sample, params.get('lang')).then(() => {
    if (moves && !document.hidden && !resting) return play()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // A resting picture is paused already, which says nothing about what it should do later.
      if (video && !resting) moves = playing()
      pause()
    } else if (moves && !resting) play()
  })
  calm.addEventListener('change', () => (calm.matches ? pause() : play()))
  let sounds = opened
  window.addEventListener('message', async ({ source, origin, data }) => {
    // Scenes send messages here as well.
    if (source !== parent || parent === window || origin !== location.origin) return
    await opened
    if (!film) return
    if (data?.code2video === 'lang') {
      const code = codeOf(data.lang)
      if (film.offered.includes(code)) watchIn(code)
      else tell()
    }
    if (data?.code2video === 'rest' && resting !== (data.on === true)) {
      resting = data.on === true
      if (document.hidden) return
      if (resting) {
        moves = playing()
        pause()
      } else if (moves) play()
    }
    // The page covers the left of the picture with its code, so the caption moves into what is left.
    if (data?.code2video === 'cut') {
      const at = Math.min(55, Math.max(0, Number(data.at) || 0))
      document.documentElement.style.setProperty('--cut', `${at}%`)
      document.documentElement.style.setProperty('--squeeze', String(at / 55))
    }
    if (data?.code2video === 'knob') turnKnob(data)
    if (data?.code2video === 'remix') changeFilm(data.remix)
    if (data?.code2video === 'sound') sounds = sounds.then(() => setSound(data.on === true))
  })
}

// ---------- A film that stops (see play.js) ----------

/** Moments, in seconds, at which the film pauses by itself. `passed` is the last moment that was played or chosen. */
let stops = [],
  passed = 0
const report = (is, more) => parent.postMessage({ code2video: 'film', is, t: poster === undefined ? now() : posterFor, playing: playing(), ...more }, location.origin)
function atStop() {
  const t = now(),
    stop = stops.find((s) => s > passed && s <= t)
  // A sound may start again a little before the place where it was put.
  passed = Math.max(passed, t)
  if (stop === undefined) return
  pause()
  passed = stop
  seek(stop)
  report('stop', { t: stop })
}
async function playFilm(sample) {
  window.addEventListener('message', ({ source, origin, data }) => {
    // Scenes send messages here as well.
    if (source !== parent || parent === window || origin !== location.origin || data?.code2video !== 'film') return
    if (data.do === 'stops') stops = data.stops
    if (!film?.shown) return
    if (data.do === 'play') play()
    if (data.do === 'pause') pause()
    if (data.do === 'seek') {
      poster = undefined
      passed = Math.min(Math.max(0, data.t), video.length - 0.05)
      seek(passed)
    }
  })
  for (const event of ['play', 'pause', 'seeked', 'ended']) $('sound').addEventListener(event, () => video && report(event === 'ended' ? 'ended' : 'time'))
  await playSample(sample, params.get('lang'), params.get('voice'))
  if (!film?.shown) return report('failed')
  const { board } = film.shown
  report('ready', { language: board.language, length: video.length, scenes: video.scenes.map(({ start, length }) => ({ start, length })) })
}

document.body.append(element('audio', { id: 'sound', preload: 'auto' }))
$('sound').addEventListener('play', () => {
  $('big-play').hidden = true
  $('strip').classList.add('playing')
  $('play').ariaLabel = 'Pause'
  go()
})
$('sound').addEventListener('pause', () => {
  $('strip').classList.remove('playing')
  $('play').ariaLabel = 'Play'
})
$('sound').addEventListener('seeked', () => {
  if (Math.abs($('sound').currentTime - posterFor) > 0.1) poster = undefined
  draw()
})
$('sound').addEventListener('ended', () => {
  if (hero) {
    seek(0)
    return play()
  }
  // The page around a film says what comes next.
  $('big-play').hidden = filmed
})
$('play').onclick = $('big-play').onclick = toggle

/** Slower speech, for people who are learning the language. */
const SPEEDS = [
  { rate: 1, text: '1×', label: 'Speed: normal' },
  { rate: 0.75, text: '0.75×', label: 'Speed: slower' },
  { rate: 0.5, text: '0.5×', label: 'Speed: half' },
]
let speed = 0
$('speed')?.addEventListener('click', () => {
  const { rate, text, label } = SPEEDS[(speed = (speed + 1) % SPEEDS.length)]
  const sound = $('sound')
  // A new source starts at the default rate, so both are set and the speed stays with another language.
  sound.defaultPlaybackRate = sound.playbackRate = rate
  sound.preservesPitch = true
  $('speed').textContent = text
  $('speed').ariaLabel = label
})

let size = 1
function fit() {
  // With a presenter the picture has a smaller box than the screen.
  size = ($('picture') ?? $('screen')).clientWidth / 1280
  if (video) pose(sceneAt(poster ?? now()).t)
  else $('frames').style.transform = `scale(${size})`
}
/** Moves, dims and colours the picture with the voice. It stays still for viewers who asked for less motion. */
function pose(t) {
  const { style } = $('frames')
  const at = video.feel && !calm.matches ? poseAt(video.feel, t) : undefined
  style.transform = `scale(${size})${at ? ` ${transformOf(at)}` : ''}`
  style.filter = at ? filterOf(at) : ''
  $('caption').style.transform = at ? `scale(${at.caption})` : ''
}
function resized() {
  fit()
  presenter?.draw()
}
new ResizeObserver(resized).observe($('screen'))
// A window moved to a screen with other pixels keeps its size in CSS.
addEventListener('resize', resized)
