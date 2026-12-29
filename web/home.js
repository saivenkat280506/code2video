import { languageButtons, languagesOf, short } from '/langs.js'
import { exaggerate, fit, knobsOf, stepOf } from '/knobs.js'
import { addChanges, cleanRemix, describe, FILMS, fromCode, isEmpty, toCode, understand } from '/remix.js'
import { guestHeaders } from '/guest.js'

const $ = (id) => document.getElementById(id)
const player = $('hero-player')
const row = $('hero-languages')
let lang = 'en'
let sound = false
let film = 'heart-play'
/** What the visitor changed in the film. A shared link brings what somebody else changed. */
let remix = { parts: {} }
const shared = fromCode(new URLSearchParams(location.search).get('remix'))
const address = () => `/video.html?demo=1&sample=${film}&hero=1&lang=${lang}${isEmpty(remix) ? '' : `&remix=${encodeURIComponent(toCode(film, remix))}`}`
/** The player has told us about itself, so it can be steered without reloading. */
let heard = false

const tell = (message) => player.contentWindow?.postMessage(message, location.origin)

/** One voice at a time: whoever begins to speak says so, and the others stop. The presenters in update.js listen too. */
const speaks = (who) => document.dispatchEvent(new CustomEvent('voice', { detail: who }))
document.addEventListener('voice', ({ detail: who }) => {
  if (who !== 'film') tell({ code2video: 'sound', on: false })
  if (who !== 'acting') acting.contentWindow?.postMessage({ code2video: 'sound', on: false }, location.origin)
  if (who !== 'line') line.pause()
  // "Hear it" belongs to making.js, so its own button stops it.
  const hear = $('making-stage').querySelector('.sound')
  if (who !== 'making' && hear?.textContent === 'Stop') hear.click()
})
$('making-stage').addEventListener('click', ({ target }) => target.closest('.sound')?.textContent === 'Hear it' && speaks('making'))

function show() {
  for (const button of row.children) button.setAttribute('aria-pressed', String(button.dataset.lang === lang))
  $('hero-sound').textContent = sound ? 'Turn sound off' : 'Turn sound on'
}

function choose(code) {
  // The heart film is only in English, so another language opens the bees.
  if (film === 'heart-play' && code !== 'en') return open('bees', code)
  lang = code
  if (heard) tell({ code2video: 'lang', lang })
  else player.src = address()
  show()
}

addEventListener('message', (event) => {
  if (event.origin === location.origin && event.source === acting.contentWindow) return showActing(event.data)
  if (event.origin !== location.origin || event.source !== player.contentWindow) return
  if (event.data?.code2video !== 'state') return
  if (!heard) tell({ code2video: 'cut', at: Number(cut.value) })
  heard = true
  $('hero-sound').disabled = false
  if (event.data.lang) lang = short(event.data.lang)
  // Only the moment it is turned on counts, as this report comes a few times a second.
  if (event.data.sound && !sound) speaks('film')
  sound = Boolean(event.data.sound)
  show()
  if (event.data.code) showCode(event.data)
})

$('hero-sound').addEventListener('click', () => tell({ code2video: 'sound', on: !sound }))

// The page takes the colours of the film that plays: its world opens from the button that was pressed.
const films = [...document.querySelectorAll('[data-film]')]
for (const button of films) button.addEventListener('click', () => button.dataset.film !== film && open(button.dataset.film, lang))
const nameLanguages = () => ($('hero-languages-label').textContent = film === 'heart-play' ? 'The other two films play in 11 languages' : 'Change the language while it plays')
nameLanguages()
function open(name, code) {
  const button = films.find((b) => b.dataset.film === name)
  film = name
  remix = { parts: {} }
  lang = film === 'heart-play' ? 'en' : code
  nameLanguages()
  for (const other of films) other.setAttribute('aria-pressed', String(other === button))
  const world = document.createElement('i')
  world.dataset.look = film
  const area = $('worlds').getBoundingClientRect()
  const from = button.getBoundingClientRect()
  world.style.setProperty('--from', `${from.x + from.width / 2 - area.x}px ${from.y + from.height / 2 - area.y}px`)
  world.addEventListener('animationend', () => { while (world.previousSibling) world.previousSibling.remove() })
  $('worlds').append(world)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) while (world.previousSibling) world.previousSibling.remove()
  document.body.dataset.world = film
  // The new player starts silent and tells us about itself again.
  heard = sound = false
  shownCode = undefined
  $('hero-sound').disabled = $('hero-more').disabled = true
  xray.style.backgroundImage = `url(/samples/thumbs/${film}.jpg)`
  player.src = address()
  say(hint())
  offer()
  show()
}

// The code under the picture. Each line lights up while it moves something, and its numbers can be changed.
const xray = $('xray')
const cut = $('xray-cut')
const grip = $('xray-grip')
let shownCode
let shownAdded = ''
let shownScene
let steps = []
let holding = false
function pull(value) {
  cut.value = value
  cut.setAttribute('aria-valuetext', `${cut.value}% code`)
  xray.style.setProperty('--cut', `${cut.value}%`)
  $('xray-code').inert = cut.value < 12
  tell({ code2video: 'cut', at: Number(cut.value) })
}
function knob(index, { name, value }, start) {
  const el = document.createElement('span')
  el.className = 'knob'
  el.tabIndex = 0
  el.role = 'spinbutton'
  el.ariaLabel = name
  const step = stepOf({ name, value })
  let now = value
  const set = (next) => {
    now = fit(name, next)
    el.textContent = el.ariaValueNow = String(now)
  }
  let waiting
  const send = () => {
    clearTimeout(waiting)
    waiting = setTimeout(() => tell({ code2video: 'knob', scene: shownScene, changes: [[index, now]], from: start }), 90)
  }
  set(value)
  el.addEventListener('keydown', (event) => {
    const way = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
    if (!way) return
    event.preventDefault()
    set(now + way * step)
    send()
  })
  el.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    el.setPointerCapture(event.pointerId)
    el.focus({ preventScroll: true })
    holding = true
    const x = event.clientX
    const first = now
    const move = (e) => {
      const next = first + Math.round((e.clientX - x) / 5) * step
      if (fit(name, next) === now) return
      set(next)
      send()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('lostpointercapture', () => {
      el.removeEventListener('pointermove', move)
      holding = false
    }, { once: true })
  })
  return el
}
function showCode({ code, scene, at, added = [] }) {
  // A number that is being changed stays under the finger, or keeps the keyboard.
  const busy = scene === shownScene && (holding || $('xray-code').contains(document.activeElement))
  if ((code !== shownCode || String(added) !== shownAdded) && !holding && !busy) {
    shownCode = code
    shownAdded = String(added)
    shownScene = scene
    const knobs = knobsOf(code)
    let place = 0
    steps = code.split(/(?<=\));\s*(?=tl\.)|\n/).filter((text) => text.trim()).map((text) => {
      const line = document.createElement('li')
      const begins = code.indexOf(text, place)
      place = begins + text.length
      const start = Number(text.match(/,\s*([\d.]+)\);?\s*$/)?.[1] ?? NaN)
      const length = Number(text.match(/duration:\s*([\d.]+)/)?.[1] ?? 0)
      const apart = Number(text.match(/stagger:\s*([\d.]+)/)?.[1] ?? 0)
      let done = begins
      knobs.forEach((k, i) => {
        if (k.from < begins || k.to > place) return
        line.append(code.slice(done, k.from), knob(i, k, start || 0))
        done = k.to
      })
      line.append(code.slice(done, place))
      // The report comes a few times a second, so a very short step still shows.
      return { line, start, end: start + Math.max(0.35, length + apart * 3) }
    })
    // What the visitor asked for comes first, so that it is in sight.
    const mine = added.map((text) => {
      const line = document.createElement('li')
      line.className = 'added'
      line.textContent = text
      return line
    })
    $('xray-code').querySelector('ol').replaceChildren(...mine, ...steps.filter(({ line }) => !added.includes(line.textContent)).map(({ line }) => line))
  }
  showMore()
  if (scene === shownScene) for (const { line, start, end } of steps) line.classList.toggle('on', at >= start && at < end)
  if (!cut.hidden) return
  for (const part of [$('xray-code'), cut, grip]) part.hidden = false
  // The picture is whole first, and then opens by itself.
  requestAnimationFrame(() => requestAnimationFrame(() => pull(44)))
}
// One press makes every movement of the scene much larger, and the next puts it back.
const more = $('hero-more')
/** What was changed in each scene, with the numbers from before. */
const changed = new Map()
const valuesAt = (changes) => {
  const knobs = knobsOf(shownCode)
  return changes.map(([i]) => [i, knobs[i]?.value])
}
/** The change that is on the screen now. A language that loads again has its own numbers back. */
const changeNow = () => {
  const change = changed.get(`${film} ${shownScene}`)
  return change && String(valuesAt(change.big)) === String(change.big) ? change : undefined
}
function showMore() {
  more.disabled = !exaggerate(shownCode).length
  more.textContent = changeNow() ? 'Put it back' : 'Exaggerate it'
}
more.addEventListener('click', () => {
  const change = changeNow()
  const big = exaggerate(shownCode)
  if (!change) changed.set(`${film} ${shownScene}`, { big, before: valuesAt(big) })
  tell({ code2video: 'knob', scene: shownScene, changes: change ? change.before : big, from: change ? 0.3 : 1.2 })
})
cut.addEventListener('input', () => pull(cut.value))
grip.addEventListener('pointerdown', (event) => {
  event.preventDefault()
  grip.setPointerCapture(event.pointerId)
  xray.classList.add('held')
  const move = (e) => {
    const { x, width } = xray.getBoundingClientRect()
    pull(((e.clientX - x) / width) * 100)
  }
  grip.addEventListener('pointermove', move)
  grip.addEventListener('lostpointercapture', () => {
    grip.removeEventListener('pointermove', move)
    xray.classList.remove('held')
  }, { once: true })
})

// The story whose picture follows the voice. It is loaded when it is nearly in sight.
const acting = $('acting-player')
const FEELINGS = { fear: 'afraid', whisper: 'whispering', shout: 'shouting' }
let actingSound = false
function showActing(data) {
  if (data?.code2video !== 'state') return
  if (data.sound && !actingSound) speaks('acting')
  actingSound = Boolean(data.sound)
  $('acting-sound').disabled = false
  $('acting-sound').textContent = actingSound ? 'Turn sound off' : 'Turn sound on'
  const { mood = 'calm' } = data
  if ($('acting-mood').dataset.mood === mood) return
  $('acting-mood').dataset.mood = mood
  $('acting-mood').textContent = FEELINGS[mood] ?? mood
}
$('acting-sound').addEventListener('click', () => acting.contentWindow?.postMessage({ code2video: 'sound', on: !actingSound }, location.origin))
new IntersectionObserver(([entry], watcher) => {
  if (!entry.isIntersecting) return
  watcher.disconnect()
  acting.src = '/video.html?demo=1&sample=seed-story&hero=1&lang=en'
}, { rootMargin: '400px' }).observe(acting)

// Only a player in sight moves, so two of them never work, or speak, at the same time.
const sight = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    target.dataset.away = String(!isIntersecting)
    target.contentWindow?.postMessage({ code2video: 'rest', on: !isIntersecting }, location.origin)
  }
}, { threshold: 0.2 })
for (const frame of [player, acting]) {
  sight.observe(frame)
  frame.addEventListener('load', () => frame.contentWindow?.postMessage({ code2video: 'rest', on: frame.dataset.away === 'true' }, location.origin))
}

function card(sample) {
  const item = document.createElement('li')
  const link = document.createElement('a')
  link.href = `/demo?video=${encodeURIComponent(sample.id)}`
  link.style.setProperty('--card-bg', sample.look?.bg ?? '')
  // A real frame of the video. The heading below says what it is, so the picture needs no words of its own.
  const picture = document.createElement('img')
  Object.assign(picture, { src: `/samples/thumbs/${encodeURIComponent(sample.id)}.jpg`, alt: '', width: 640, height: 360, loading: 'lazy' })
  const title = document.createElement('strong')
  title.textContent = sample.title
  if (sample.lang) title.lang = sample.lang
  const detail = document.createElement('small')
  const count = languagesOf(sample).length
  detail.textContent = count > 1 ? `${sample.detail} · ${count} languages` : sample.detail
  link.append(picture, title, detail)
  item.append(link)
  return item
}

const FEATURED = ['seed-story', 'bees', 'rocket-tamil', 'rain-kannada', 'upi-hindi', 'solar']

fetch('/samples/index.json')
  .then((response) => {
    if (!response.ok) throw new Error('Sample list unavailable')
    return response.json()
  })
  .then((samples) => {
    const picked = FEATURED.map((id) => samples.find((s) => s.id === id)).filter(Boolean)
    $('cards').replaceChildren(...(picked.length >= 4 ? picked : samples.slice(0, 6)).map(card))
    const codes = languagesOf(samples.find((s) => s.id === 'bees'))
    if (codes.length < 2) return
    row.replaceChildren(...languageButtons(codes, lang, choose))
    $('hero-language-box').hidden = false
  })
  .catch(() => {
    const note = document.createElement('li')
    note.textContent = 'The samples could not be loaded. Refresh to try again.'
    $('cards').replaceChildren(note)
  })

// One line in three feelings. A clip is only loaded when somebody wants to hear it.
const line = new Audio()
const feelings = [...document.querySelectorAll('[data-clip]')]
const quiet = () => feelings.forEach((button) => (button.ariaPressed = 'false'))
quiet()
line.onended = line.onpause = quiet
let clipTurn = 0
for (const button of feelings)
  button.onclick = async () => {
    const mine = ++clipTurn
    const again = button.ariaPressed === 'true'
    line.pause()
    if (again) return
    speaks('line')
    line.src = `/lab/hi-${button.dataset.clip}.mp3`
    await line.play().catch(() => {})
    if (mine !== clipTurn) return
    quiet()
    button.ariaPressed = String(!line.paused)
  }

// The world ends where the first screen does, and its rings leave from the middle of the film.
new ResizeObserver(() => {
  const { style } = document.querySelector('main')
  style.setProperty('--world', `${document.querySelector('.first').offsetHeight}px`)
  const area = $('worlds').getBoundingClientRect()
  const film = xray.getBoundingClientRect()
  style.setProperty('--film-x', `${film.x + film.width / 2 - area.x}px`)
  style.setProperty('--film-y', `${film.y + film.height / 2 - area.y}px`)
}).observe(document.querySelector('.first'))

// ---------- "Tell the film what to change" ----------

const IDEAS = {
  'heart-play': ['Blue dancing heart', 'Golden heart', 'Huge heart', 'Night'],
  'seed-story': ['Giant dancing worm', 'Pink seed', 'More worms', 'Underwater'],
  bees: ['Huge purple bee', 'More bees', 'Spinning flower', 'Sunset'],
}
const EXAMPLES = { 'heart-play': 'Make the heart blue', 'seed-story': 'Make the worm dance', bees: 'Make the bee bigger' }
const hint = () => (document.documentElement.dataset.closed ? 'Press a change. The new code lights up in pink.' : 'Ask in any of 11 languages. The new code lights up in pink.')
const say = (text) => ($('tell-says').textContent = text)
function offer() {
  $('tell-text').placeholder = EXAMPLES[film]
  $('tell-undo').hidden = $('tell-share').hidden = isEmpty(remix)
  // The same film keeps its buttons, so that the keyboard stays where it is.
  if ($('tell-ideas').dataset.film === film) return
  $('tell-ideas').dataset.film = film
  $('tell-ideas').replaceChildren(
    ...IDEAS[film].map((text) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = text
      button.addEventListener('click', () => change(understand(film, text)))
      return button
    }),
  )
}
function change(direction) {
  remix = addChanges(film, remix, direction)
  // A player that is still opening is opened again with the change in its address.
  if (heard) tell({ code2video: 'remix', remix })
  else player.src = address()
  say(isEmpty(remix) ? 'The film is as it was.' : describe(film, remix))
  offer()
}
const ask = async (path, body) => {
  const response = await fetch(`/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...guestHeaders() }, body: JSON.stringify(body) })
  const answer = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(answer.error ?? 'That did not work. Try again.')
  return answer
}
let thinking = false
async function direct(said) {
  if (thinking || said.length < 2) return
  const quick = understand(film, said)
  if (quick) return change(quick)
  thinking = $('tell-go').disabled = true
  const about = film
  say('Sarvam is reading that…')
  try {
    const answer = await ask('direct', { film, said })
    if (film !== about) return
    if (!answer.changes.length && !answer.undo.length && !answer.light) say(`Films cannot do that yet. Try a colour, a size or a dance for the ${Object.values(FILMS[film]).join(', the ')}, or say “night”.`)
    else change(answer)
  } catch (error) {
    if (film === about) say(error.message)
  } finally {
    thinking = $('tell-go').disabled = false
  }
}
$('tell').addEventListener('submit', (event) => {
  event.preventDefault()
  direct($('tell-text').value.trim())
})
$('tell-undo').addEventListener('click', () => {
  change({ undo: ['all'] })
  // This button goes away, and the keyboard goes on from the ready changes.
  $('tell-ideas').firstChild?.focus({ preventScroll: true })
})
$('tell-share').addEventListener('click', async () => {
  const url = `${location.origin}/?remix=${encodeURIComponent(toCode(film, remix))}`
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title: 'I changed this film by asking', url })
    await navigator.clipboard.writeText(url)
    say('Link copied. Whoever opens it sees your version.')
  } catch (error) {
    if (error.name !== 'AbortError') say(url)
  }
})
const mic = $('tell-mic')
let listening = false
mic.addEventListener('click', async () => {
  const { dictate, stopRecording } = await import('/inputs.js')
  // A second press ends the recording, and does nothing while the browser still asks for the microphone.
  if (stopRecording() || listening) return
  listening = true
  const label = mic.querySelector('span')
  // Everything is quiet while it listens.
  speaks('microphone')
  mic.classList.add('on')
  mic.setAttribute('aria-label', 'Stop recording')
  try {
    const { text } = await dictate(label, '', ask, () => {
      mic.classList.remove('on')
      mic.setAttribute('aria-label', 'Say the change')
      say('Sarvam is listening to that…')
    })
    $('tell-text').value = text.slice(0, 200)
    await direct($('tell-text').value.trim())
  } catch (error) {
    say(error.message)
  } finally {
    listening = false
    mic.classList.remove('on')
    mic.setAttribute('aria-label', 'Say the change')
    label.textContent = ''
  }
})
// Speaking needs the site's own key, as making videos does.
fetch('/api/status').then((r) => r.json()).then(({ making }) => (mic.hidden = !making || !navigator.mediaDevices || !globalThis.MediaRecorder)).catch(() => {})

if (shared && !isEmpty(shared.remix)) {
  open(shared.film, 'en')
  remix = cleanRemix(shared.film, shared.remix)
  player.src = address()
  say(`Somebody changed this film. ${describe(film, remix)} Now change it your way.`)
} else say(hint())
offer()
