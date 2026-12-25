import { plainScene, sceneDocument } from './scene.js'
import { LANGUAGES, codeOf, fontCss } from './languages.js'
import { join } from './sound.js'
import { checkLine, pictureTime, relabel, reword, variantFile, variantOf } from './versions.js'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const demoMode = params.get('demo') === '1'
/** Only the picture, for a frame on the home page: silent until the page around it asks for sound. */
const hero = demoMode && params.get('hero') === '1'
const calm = matchMedia('(prefers-reduced-motion: reduce)')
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
/** What is on the screen now. */
let video
/** The finished video in every language opened so far: { original, shown, wanted, versions, offered, listed, sample, busy, opening }. */
let film

/** Sarvam's rate limit passes in seconds, so a step waits for it. Scenes count their own tries (see makeScene). */
async function post(path, body, signal) {
  for (let wait = 1; ; wait++)
    try {
      return await send(path, body, signal)
    } catch (error) {
      if (signal.aborted || path === 'scene' || path === 'edit' || wait > 3 || !error.message?.includes('(429)')) throw error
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
  const script = await stageScript
  signal.throwIfAborted()
  frame.srcdoc = sceneDocument(code, look, script, { ...about, fonts })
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
const serious = (problem) => /blank|failed|did not|could not|matches it|leaves the stage|overlap|hidden behind|behind the heading|points at nothing|that is hidden|sign twice/.test(problem)
const score = (problems) => problems.length + 10 * problems.filter(serious).length
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

// ---------- Making a video ----------

/** Clears the last video and starts a new run; anything still working for the old one is abandoned. */
function begin(message) {
  run?.abort()
  run = new AbortController()
  pause()
  for (const { url } of film?.versions.values() ?? []) if (url) URL.revokeObjectURL(url)
  video = film = turning = poster = undefined
  editor?.update() // edit hook
  $('languages').hidden = $('checks').hidden = true
  showDownload?.()
  sayLanguage('')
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
    const li = element('li', {}, element('p', { textContent: scene.narration }), note)
    $('scenes').append(li)
    $('clips').append(clip)
    return { li, note, clip }
  })
}

/** Loads the scenes of a version. Until it is shown, they wait behind the ones on the screen. */
async function mount({ board, symbols, scenes }, signal) {
  if (scenes[0].frame) return
  const loaded = await Promise.all(
    scenes.map((scene, i) =>
      load(scene.code, board.look, { scene: board.scenes[i], language: board.language, symbols, length: scene.pictureLength, index: i }, signal),
    ),
  )
  scenes.forEach((scene, i) => Object.assign(scene, loaded[i]))
}

/** Puts a version on the screen, at the scene that was there. Answers false when the viewer has chosen another one meanwhile. */
async function present(version) {
  const mine = film
  const url = silent.on ? undefined : (version.url ??= URL.createObjectURL(await version.sound()))
  if (film !== mine || mine.wanted !== version.board.language) return false
  const { board } = version
  const goes = playing()
  let place
  if (video) {
    const { scene, local } = sceneAt(poster ?? now())
    place = { index: video.scenes.indexOf(scene), part: local / scene.length }
    if (!calm.matches) turning = { frame: scene.frame, t: pictureTime(scene, local), from: performance.now() }
  }
  pause()
  const cards = layOut(board)
  let start = 0
  video = {
    turn: TURNS[board.look.style] ?? TURNS.glow,
    scenes: version.scenes.map((scene, i) => {
      const { li, note, clip } = cards[i]
      note.textContent = scene.note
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
      ...checks.map(({ name, ok, confidence }) =>
        element('li', { textContent: `${name}: ${ok ? 'fine' : ok === null ? 'not sure' : 'possible problem'}${confidence === undefined ? '' : ` (${Math.round(confidence * 100)}% confident)`}` }),
      ),
    )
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
  // The voice starts its scene again; without it the same picture stays and only the words change.
  const at = place ? scene.start + (silent.on ? place.part * scene.length : 0.01) : 0
  poster = goes ? at : scene.start + Math.min(2.5, scene.length - 0.2)
  posterFor = at
  $('making').textContent = ''
  $('play').disabled = false
  $('big-play').hidden = false
  showDownload?.()
  draw()
  if (turning) go()
  if (url) await listen(url, at)
  else seek(at)
  if (film !== mine || mine.shown !== version) return false
  showLanguages()
  if (goes) await play()
  tell()
  return true
}

// ---------- One video, many languages ----------

/** Whether this page can make a new language. An app around it says so when it can pass the translation on. */
const canTranslate = !demoMode && (!host || !!host.translates)

function openFilm(original, { sample, listed = [] } = {}) {
  const own = original.board.language
  // Videos from before there were art directions have their words drawn into the picture.
  const makes = canTranslate && !!original.board.look.style
  const short = (code) => LANGUAGES[code].lang
  film = {
    original,
    sample,
    listed,
    wanted: own,
    versions: new Map([[own, original]]),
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

const needsMaking = (code) => !film.versions.has(code) && !film.listed.includes(LANGUAGES[code].lang)

function showLanguages() {
  $('languages').hidden = film.offered.length < 2
  for (const button of $('language-list').children) {
    const { code } = button.dataset
    button.ariaPressed = String(film.shown?.board.language === code)
    button.ariaBusy = String(film.opening.has(code))
    // One new language at a time, because each one is recorded for the viewer. The finished ones can still be watched.
    button.ariaDisabled = String(!!film.busy && needsMaking(code))
  }
  editor?.update(film) // edit hook
}
function sayLanguage(text, bad = false) {
  $('language-status').textContent = text
  $('language-status').classList.toggle('bad', bad)
}

async function watchIn(language) {
  const mine = film,
    { signal } = run
  const making = needsMaking(language)
  if (making && mine.busy) return
  mine.wanted = language
  if (!mine.busy) sayLanguage('')
  if (language === mine.shown?.board.language) return
  if (making) mine.busy = language
  let made
  try {
    const version = versionIn(mine, language, signal)
    showLanguages()
    made = await version
    if (making) mine.busy = undefined
    if (film !== mine) return
    if (await present(made)) sayLanguage('')
    else if (film === mine && making) sayLanguage(`${LANGUAGES[language].name} is ready to watch.`)
  } catch (error) {
    if (film !== mine || signal.aborted) return
    if (mine.wanted === language) mine.wanted = mine.shown.board.language
    sayLanguage(error.message, true)
  } finally {
    if (making && mine.busy === language) mine.busy = undefined
    if (film === mine) showLanguages()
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
function versionIn(mine, language, signal) {
  if (!mine.opening.has(language))
    mine.opening.set(
      language,
      (async () => {
        let version = mine.versions.get(language)
        const isNew = !version && !mine.listed.includes(LANGUAGES[language].lang)
        version ??= isNew ? await translated(mine, language, signal) : await bundled(mine, language, signal)
        await mount(version, signal)
        mine.versions.set(language, version)
        if (isNew) {
          for (const scene of version.scenes) {
            const flaw = scene.problems.find(serious)
            scene.log = [`${LANGUAGES[language].name}, same code: ${scene.problems.join('; ') || 'no problems found'}`]
            scene.note = flaw ? `The same scene, with new words and a new voice. Self Review found a problem in it: ${flaw}.` : 'The same scene, with new words and a new voice.'
          }
          const { board, symbols, scenes } = version
          const detail = { board, symbols, scenes, sound: await version.sound(), translatedFrom: mine.original.board.language, file: variantFile(version) }
          dispatchEvent(new CustomEvent('code2video:ready', { detail }))
        }
        return version
      })().finally(() => mine.opening.delete(language)),
    )
  return mine.opening.get(language)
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
        scenes: board.scenes.map(({ narration, heading, items }) => ({ narration, heading, items })),
      },
      target: language,
    },
    signal,
  )
  const next = reword(board, words)
  let done = 0
  const progress = () => sayLanguage(`Recording the narration in ${name}: ${done} of ${next.scenes.length}`)
  progress()
  const scenes = await Promise.all(
    next.scenes.map(async (scene, i) => {
      const record = () => post('voice', { text: scene.narration, language, ticket, ref }, signal)
      const voice = await record().catch((error) => {
        if (signal.aborted) throw error
        return record()
      })
      done++
      progress()
      const { code, length } = original.scenes[i]
      // The code was written to last as long as the old voice; pictureLength keeps that for the player.
      return { ...voice, length: voice.duration + TAIL, pictureLength: length, code: relabel(code, board, next, i), log: [], note: '' }
    }),
  )
  const sound = join(scenes.map(({ audio, length }) => ({ audio, length })))
  return { board: next, symbols: original.symbols, scenes, sound: async () => sound }
}

async function bundled({ original, sample }, language, signal) {
  const name = `${sample}.${LANGUAGES[language].lang}`
  return { ...variantOf(original, await sampleJson(name, signal)), sound: sampleSound(name) }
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

// download hook: a video file, made in this browser. Not in the picture on the home page or inside the harness app.
let showDownload
if (!hero && !host)
  import('./download.js').then(({ setupDownload }) => {
    showDownload = setupDownload({
      title: $('title'),
      current: () =>
        video && film?.shown && { board: film.shown.board, symbols: film.shown.symbols, sound: film.shown.sound, scenes: video.scenes, length: video.length, turn: video.turn, signal: run.signal },
      stageScript,
      loadFont,
      turn: TURN,
    })
  })

$('form').addEventListener('submit', async (event) => {
  event.preventDefault()
  if (demoMode) return
  const choice = new FormData(event.target)
  const ref = voiceInput?.currentVoice() // inputs hook: read once, so every scene has the same voice
  const signal = begin('Writing the script'),
    started = performance.now()
  $('create').disabled = true
  try {
    const board = await post(
      'plan',
      { topic: $('topic').value.trim(), language: choice.get('language'), style: choice.get('style') || undefined },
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
    status(`Ready in ${Math.round((performance.now() - started) / 1000)} seconds.`)
    dispatchEvent(new CustomEvent('code2video:ready', { detail: { board, symbols, scenes, sound } }))
  } catch (error) {
    failed(error, signal)
  } finally {
    if (run.signal === signal || run.signal.aborted) $('create').disabled = false
  }
})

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
const samples = () => (list ??= fetch('samples/index.json').then((r) => (r.ok ? r.json() : [])).catch(() => []))

/** `short` is a language such as hi. A sample that does not have it plays in its own. */
async function playSample(id, short) {
  const signal = begin('Opening the sample')
  $('create').disabled = false
  try {
    const { languages: listed = [] } = (await samples()).find((sample) => sample.id === id) ?? {}
    const original = { ...(await sampleJson(id, signal)), sound: sampleSound(id) }
    for (const scene of original.scenes) scene.pictureLength ??= scene.length
    signal.throwIfAborted()
    openFilm(original, { sample: id, listed })
    const own = original.board.language
    const wanted = listed.includes(short) ? codeOf(short) : own
    const open = async (language) => {
      film.wanted = language
      const version = await versionIn(film, language, signal)
      signal.throwIfAborted()
      await present(version)
    }
    await open(wanted).catch((error) => {
      if (signal.aborted || wanted === own) throw error
      return open(own)
    })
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
  if (sample && /^[a-z0-9-]+$/.test(sample)) queueMicrotask(() => (hero ? playHero(sample) : playSample(sample, params.get('lang'))))
} else if (!host) {
  samples()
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
  // The code may have been written for a voice of another length. Captions follow the voice.
  ask(scene.frame, { type: 'seek', t: pictureTime(scene, local) })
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
  draw()
  if (performance.now() - told > 500) tell()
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
  parent.postMessage(
    { code2video: 'state', lang: LANGUAGES[film.shown.board.language].lang, time: poster ?? now(), length: video.length, sound: !silent.on },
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
async function playHero(sample) {
  /** Whether the picture should move when the page can be seen. */
  let moves = !calm.matches
  const opened = playSample(sample, params.get('lang')).then(() => {
    if (moves && !document.hidden) return play()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (video) moves = playing()
      pause()
    } else if (moves) play()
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
    if (data?.code2video === 'sound') sounds = sounds.then(() => setSound(data.on === true))
  })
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
  $('big-play').hidden = false
})
$('play').onclick = $('big-play').onclick = toggle

function fit() {
  $('frames').style.transform = `scale(${$('screen').clientWidth / 1280})`
}
new ResizeObserver(fit).observe($('screen'))
