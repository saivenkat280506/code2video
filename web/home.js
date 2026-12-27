import { languageButtons, languagesOf, short } from '/langs.js'
import { exaggerate, fit, knobsOf, stepOf } from '/knobs.js'

const $ = (id) => document.getElementById(id)
const player = $('hero-player')
const row = $('hero-languages')
let lang = 'en'
let sound = false
let film = 'heart-play'
/** The player has told us about itself, so it can be steered without reloading. */
let heard = false

const tell = (message) => player.contentWindow?.postMessage(message, location.origin)

function show() {
  for (const button of row.children) button.setAttribute('aria-pressed', String(button.dataset.lang === lang))
  $('hero-sound').textContent = sound ? 'Turn sound off' : 'Turn sound on'
}

function choose(code) {
  // The heart film is only in English, so another language opens the bees.
  if (film === 'heart-play' && code !== 'en') return open('bees', code)
  lang = code
  if (heard) tell({ code2video: 'lang', lang })
  else player.src = `/video.html?demo=1&sample=${film}&hero=1&lang=${lang}`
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
  document.body.dataset.world = film
  // The new player starts silent and tells us about itself again.
  heard = sound = false
  shownCode = undefined
  $('hero-sound').disabled = $('hero-more').disabled = true
  xray.style.backgroundImage = `url(/samples/thumbs/${film}.jpg)`
  player.src = `/video.html?demo=1&sample=${film}&hero=1&lang=${lang}`
  show()
}

// The code under the picture. Each line lights up while it moves something, and its numbers can be changed.
const xray = $('xray')
const cut = $('xray-cut')
const grip = $('xray-grip')
let shownCode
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
function showCode({ code, scene, at }) {
  // A number that is being changed stays under the finger, or keeps the keyboard.
  const busy = scene === shownScene && (holding || $('xray-code').contains(document.activeElement))
  if (code !== shownCode && !holding && !busy) {
    shownCode = code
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
    $('xray-code').querySelector('ol').replaceChildren(...steps.map(({ line }) => line))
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
for (const button of feelings)
  button.onclick = async () => {
    const again = button.ariaPressed === 'true'
    line.pause()
    if (again) return
    line.src = `/lab/hi-${button.dataset.clip}.mp3`
    await line.play().catch(() => {})
    quiet()
    button.ariaPressed = String(!line.paused)
  }

// The world ends where the first screen does.
new ResizeObserver(() => document.querySelector('main').style.setProperty('--world', `${document.querySelector('.first').offsetHeight}px`)).observe(document.querySelector('.first'))
