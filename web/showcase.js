/** The 3D showcase page: chooses or describes the product and the motion, plays it, and saves it. */
import { languageButtons, languagesOf } from '/langs.js'
import { setWorld } from '/world.js'
import { LANGUAGES, codeOf } from '/languages.js'
import { ask, lookProblem } from '/showcase-build.js'
import { checkShowcase } from '/showcase-spec.js'
import { LENGTHS, adFilm, pose } from '/showcase-motion.js'
import { createSpeaker, soundtrack } from '/showcase-ad.js'
import { captionOf, timesOf } from '/showcase-ad-spec.js'
import { setupTalk } from '/showcase-talk.js'
import { buildProduct } from '/showcase-shapes.js'
import { createStage, isDark } from '/showcase-stage.js'
import { captionFits, draw, drawCaption, fontsFor } from '/showcase-draw.js'
import { NO_SOUND, SIZES, UNSUPPORTED, makeVideo, pickKind } from '/showcase-export.js'
import { loadModel } from '/showcase-model.js'

const READY = ['headphones', 'watch', 'bottle', 'kulhad', 'car']

const $ = (id) => document.getElementById(id)
const canvas = $('screen'), pen = canvas.getContext('2d', { alpha: false })
const still = matchMedia('(prefers-reduced-motion: reduce)')
const state = { motion: 'turntable', length: 10, shape: '16:9', title: '', line: '', labels: true, captions: true, music: false, from: '#f4f1ec', to: '#cfc8bd' }
/** The studio's colour behind each ready product. */
const ROOMS = {
  headphones: { bg: '#4a2f1d', line: '#b9814f' },
  watch: { bg: '#14284a', line: '#4f78b8' },
  bottle: { bg: '#0f4744', line: '#3f9a90' },
  kulhad: { bg: '#7a3418', line: '#d08147' },
  car: { bg: '#7c1f2b', line: '#d2606a' },
}
let stage, points = [], source = null, opened = ''
/** The showcase that was made from a sentence, while it is the one on the table. */
let made = null, about = '', language = 'en-IN', making = false, creating = false
let time = 0, drag = 0, playing = !still.matches, inSight = true, busy = null, lost = false, ticking = false, last = 0, request = 0

/** Which product is on the table, and the ad that was made for it: { key, lines, voice, language, sound, film, total }. */
let product = '', first = '', ad = null
const speaker = createSpeaker(() => {
  time = ad?.total ?? 0
  play(false)
})
/** Whether the film on the screen is the ad. */
const talking = () => state.motion === 'ad' && ad?.key === product
const seconds = () => (talking() ? ad.total : state.length)

const note = (words, bad = false) => {
  $('work').textContent = words
  $('work').classList.toggle('bad', bad)
}
const words = () => ({ title: state.title, line: state.line, labels: state.labels, points, dark: isDark(state) })

function picture(t) {
  const frame = talking() ? ad.film(t) : pose(state.motion, state.length, points, t)
  frame.turn += drag
  draw(pen, stage, frame, words())
  if (!talking() || !state.captions) return
  const lang = LANGUAGES[ad.language].lang
  pen.save()
  const caption = captionOf(ad.lines, t, captionFits(pen, lang))
  pen.restore()
  drawCaption(pen, caption, lang)
}
const letters = () => fontsFor([state.title, state.line, ...points.map((p) => p.label), ...(ad?.lines.map(({ text }) => text) ?? [])].join(' ') || 'a')

/** The preview is drawn at the size it is seen at, up to full size. */
function fit() {
  const [w, h] = SIZES[state.shape]
  const shown = canvas.clientWidth * Math.min(2, devicePixelRatio || 1)
  const width = Math.round(Math.min(w, Math.max(320, shown)) / 2) * 2
  const height = Math.round((width * h) / w / 2) * 2
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  stage.resize(width, height)
}

function show() {
  if (!stage || !source || busy || lost) return
  fit()
  picture(time)
}

function tick(now) {
  if (!playing || !inSight || document.hidden || busy || lost || !source) {
    ticking = false
    return
  }
  // The sound is the clock of an ad.
  if (!talking()) time = (time + Math.min(0.1, (now - last) / 1000)) % state.length
  else if (speaker.playing) time = Math.min(ad.total, speaker.time())
  last = now
  show()
  requestAnimationFrame(tick)
}
function run() {
  if (ticking || !playing) return
  ticking = true
  requestAnimationFrame((now) => {
    last = now
    tick(now)
  })
}
function play(on) {
  if (speaker.playing) time = talking() ? Math.min(ad.total, speaker.time()) : 0
  speaker.stop()
  playing = on
  if (on && talking()) {
    if (time > ad.total - 0.1) time = 0
    const mine = ad
    speaker.play(ad.sound, time).then((heard) => {
      if (heard || ad !== mine || !playing || !talking()) return
      // The browser wants a tap before it lets a page speak.
      play(false)
      $('hear').hidden = false
    })
  }
  $('hear').hidden = true
  $('play').textContent = on ? 'Pause' : 'Play'
  canvas.classList.toggle('turnable', !on)
  if (on) {
    drag = 0
    run()
  }
  show()
}

function press(id, value) {
  for (const button of $(id).querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.value === String(value)))
}

/** What depends on the product and the choices: which buttons work. */
function sync() {
  if (state.motion === 'ad' && !talking()) state.motion = 'turntable'
  press('products', opened)
  setWorld({ pattern: 'studio', ...ROOMS[opened] }, document.querySelector('#products [aria-pressed="true"]'))
  press('motions', state.motion)
  press('lengths', state.length)
  press('shapes', state.shape)
  $('motions').querySelector('[data-value="details"]').disabled = !points.length
  $('motions').querySelector('[data-value="ad"]').hidden = ad?.key !== product
  for (const button of $('lengths').children) button.disabled = talking()
  $('labels').disabled = state.motion !== 'details' && !talking()
  for (const id of ['title', 'line', 'from', 'to']) if ($(id).value !== state[id]) $(id).value = state[id]
  const [w, h] = SIZES[state.shape]
  $('tank').style.setProperty('--ratio', w / h)
  canvas.setAttribute('aria-label', `3D film of ${state.title || 'your product'}. ${talking() ? 'Talking ad' : `${state.motion} motion`}, ${Math.round(seconds())} seconds.`)
  talk.refresh()
}

async function refresh() {
  sync()
  stage?.setBackdrop(state)
  await letters()
  show()
}

/** Back from the ad to a film without sound, which plays again if it may. */
function silent(motion) {
  state.motion = motion
  play(!still.matches)
}

/** `key` says which product it is. An ad belongs to one product, and its film is made from that product's points. */
function place(object, spots, key) {
  points = stage.setProduct(object, spots)
  speaker.stop()
  product = key
  if (ad?.key === key) ad.film = adFilm(ad.lines, timesOf(ad.lines), points)
  if (state.motion === 'ad') silent('turntable')
  if (!points.length && state.motion === 'details') state.motion = 'turntable'
  time = 0
  drag = 0
}

async function open(id) {
  const mine = ++request
  note('')
  try {
    const response = await fetch(`/showcases/${id}.json`)
    if (!response.ok) throw new Error('That showcase could not be loaded. Check your connection and try again.')
    const { ok, spec, problems } = checkShowcase(await response.json())
    if (mine !== request) return
    if (!ok) throw new Error(problems.join(' '))
    if (problems.length) console.warn(problems)
    opened = id
    made = null
    about = ''
    await present(spec)
  } catch (error) {
    note(error.message, true)
  }
}

/** Puts a checked showcase on the table. */
async function present(spec) {
  $('change').hidden = !made
  source = { build: () => buildProduct(spec), spots: spec.points }
  Object.assign(state, { title: spec.title, line: spec.line, from: spec.backdrop.from, to: spec.backdrop.to })
  stage.setBackdrop(state)
  place(source.build(), source.spots, opened || `made ${request}`)
  first = talk.wordsOf(spec)
  await refresh()
  run()
}

// ---------- A product from a sentence ----------

/** Progress is said beside the box that was used. */
let status = 'asked'
const tell = (words, bad = false) => {
  $(status).textContent = words
  $(status).classList.toggle('bad', bad)
}
const idle = async () => {
  while (busy) await new Promise((resolve) => setTimeout(resolve, 300))
}
/** While Sarvam works, nothing else may take the table: the product was paid for. */
function lock(on) {
  making = on
  for (const control of document.querySelectorAll('#build, #rewrite, #products button, #file')) control.disabled = on
  if (!on) sync()
}

function checked(reply) {
  const { ok, spec } = checkShowcase(reply.spec)
  if (!ok) throw new Error('The showcase that came back could not be read. Try again.')
  return { spec, raw: reply.spec, ticket: reply.ticket }
}

async function create(topic, previous) {
  if (making || busy || lost || !stage) return
  creating = true
  lock(true)
  talk.refresh()
  for (const id of ['asked', 'changed']) $(id).textContent = ''
  status = previous ? 'changed' : 'asked'
  const body = { topic, language, ...(previous ? { previous } : {}) }
  tell(previous ? 'Sarvam is changing your product. This can take a minute.' : 'Sarvam is designing your product. This can take a minute.')
  const slow = setTimeout(() => tell('Still working: shaping the parts and details.'), 15_000)
  try {
    let result = checked(await ask(body))
    clearTimeout(slow)
    tell('Looking at it before you do.')
    const problem = lookProblem(result.spec)
    if (problem) {
      tell('The first try did not look right. Sarvam is fixing it.')
      result = checked(await ask({ topic, language, previous: result.raw, problems: [problem], ticket: result.ticket }))
      if (lookProblem(result.spec)) throw new Error('The design did not look right, so it is not shown. Say more about its shape, such as “a tall round bottle with a wide cap”.')
    }
    await idle()
    request++
    opened = ''
    made = result.raw
    if (!previous) about = topic
    note('')
    await present(result.spec)
    tell('Ready. Choose a motion, then save the film.')
    if (!previous) $('tank').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'nearest' })
  } catch (error) {
    tell(error.message, true)
  } finally {
    clearTimeout(slow)
    await idle()
    creating = false
    lock(false)
  }
}

$('ask').addEventListener('submit', (event) => {
  event.preventDefault()
  create($('topic').value.trim())
})
$('change').addEventListener('submit', (event) => {
  event.preventDefault()
  if (!made) return
  // The words and colours as the visitor has them now.
  create($('wish').value.trim(), { ...made, title: state.title, line: state.line, backdrop: { from: state.from, to: state.to } })
})
const codes = languagesOf({ languages: Object.values(LANGUAGES).map(({ lang }) => lang) })
$('ask-languages').replaceChildren(...languageButtons(codes, 'en', (lang) => {
  language = codeOf(lang)
  for (const button of $('ask-languages').children) button.setAttribute('aria-pressed', String(button.dataset.lang === lang))
}))

async function own(file) {
  const mine = ++request
  note('Opening your model…')
  try {
    const model = await loadModel(file)
    if (mine !== request) return
    place(model, [], `own ${mine}`)
    opened = about = ''
    made = null
    $('change').hidden = true
    // Kept to build the studio again if the graphics card is reset.
    source = { build: () => loadModel(file), spots: [] }
    Object.assign(state, { title: file.name.replace(/\.glb$/i, '').replace(/[_-]+/g, ' ').slice(0, 40), line: '' })
    note('Your model stays on this device.')
    await refresh()
    run()
  } catch (error) {
    note(error.message, true)
  }
}

function save(blob, type) {
  const name = (state.title || 'showcase').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'showcase'
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name}.${type}` })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  note(`Saved ${link.download}`)
}

/** Draws at full size for as long as `work` runs, then goes back to the preview. */
async function atFullSize(work) {
  if (talking() && playing) play(false)
  const job = (busy = new AbortController())
  const controls = [...document.querySelectorAll('.sc-desk :is(button, input), #products button, #build, #rewrite')].filter((c) => !c.disabled && c.id !== 'cancel')
  for (const control of controls) control.disabled = true
  try {
    await letters()
    const [width, height] = SIZES[state.shape]
    Object.assign(canvas, { width, height })
    stage.resize(width, height)
    await work(job.signal)
  } catch (error) {
    if (!job.signal.aborted || lost) {
      console.error(error)
      note(lost ? 'The graphics card was reset. Try again.' : error.message, true)
    } else note('Cancelled.')
  } finally {
    busy = null
    for (const control of controls) control.disabled = false
    sync()
    show()
    run()
  }
}

$('download').onclick = async () => {
  if (busy || !source) return
  const heard = talking() ? ad.sound.getChannelData(0) : undefined
  if (!(await pickKind(...SIZES[state.shape], !!heard))) return note(heard ? NO_SOUND : UNSUPPORTED, true)
  $('progress').hidden = false
  await atFullSize(async (signal) => {
    $('cancel').focus()
    note('Making the video…')
    const { blob, type } = await makeVideo({
      canvas, signal, seconds: seconds(), drawAt: picture, sound: heard,
      progress: (part) => {
        $('bar').value = part
        $('percent').textContent = `${Math.floor(part * 100)}%`
      },
    })
    save(blob, type)
  })
  $('progress').hidden = true
  $('download').focus({ preventScroll: true })
}
$('cancel').onclick = () => busy?.abort()
$('snap').onclick = () => {
  if (busy || !source) return
  atFullSize(async () => {
    picture(time)
    // Not toBlob: it can wait many seconds while the page draws nothing.
    const blob = await (await fetch(canvas.toDataURL('image/png'))).blob()
    save(blob, 'png')
  })
}

const pick = (id, apply) =>
  $(id).addEventListener('click', (event) => {
    const value = event.target.closest('button')?.dataset.value
    if (value === undefined || busy) return
    apply(value)
  })
pick('products', (value) => stage && open(value))
pick('motions', (value) => {
  if (value === 'ad') return void playAd()
  if (state.motion === 'ad') silent(value)
  state.motion = value
  time = drag = 0
  refresh()
  run()
})
pick('lengths', (value) => {
  if (!LENGTHS.includes(Number(value))) return
  time = (time / state.length) * Number(value)
  state.length = Number(value)
  refresh()
})
pick('shapes', (value) => {
  state.shape = value
  refresh()
})
for (const id of ['title', 'line', 'from', 'to']) {
  $(id).addEventListener('input', () => {
    state[id] = $(id).value
    // A paused film at a moment without its title would hide what is being typed.
    if (!playing && (id === 'title' || id === 'line')) time = talking() ? ad.total : 0
    refresh()
  })
}
$('labels').onchange = () => {
  state.labels = $('labels').checked
  show()
}
$('play').onclick = $('hear').onclick = () => play(!playing)

// ---------- The ad ----------

function playAd(now = true) {
  if (busy) return
  speaker.stop()
  state.motion = 'ad'
  time = drag = 0
  refresh()
  play(now)
  $('hear').hidden = now
}

const talk = setupTalk({
  subject: () => ({ id: opened, key: product, title: state.title, line: state.line, points, about, blocked: creating, first: opened ? first : undefined }),
  wake: () => speaker.wake(),
  lock,
  async put(next, now) {
    await idle()
    const times = timesOf(next.lines)
    ad = { ...next, sound: await soundtrack(next, state.music), film: adFilm(next.lines, times, points), total: times.total }
    playAd(now)
    if (now) $('tank').scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth', block: 'nearest' })
  },
})
$('captions').onchange = () => {
  state.captions = $('captions').checked
  show()
}
$('music').onchange = async () => {
  state.music = $('music').checked
  if (!ad) return
  const mine = ad, sound = await soundtrack(ad, state.music)
  if (ad !== mine || state.music !== $('music').checked) return
  ad.sound = sound
  if (talking() && playing) play(true)
}
$('file').onchange = () => {
  const file = $('file').files[0]
  $('file').value = ''
  if (file && stage) own(file)
}

// ---------- The language menus ----------

for (const menu of document.querySelectorAll('.sc-menu')) {
  const summary = menu.querySelector('summary'), list = menu.querySelector('.langs')
  const chosen = () => list.querySelector('[aria-pressed="true"]')
  const show = () => {
    const button = chosen(), says = summary.querySelector('b')
    if (!button) return
    says.textContent = button.textContent
    says.lang = button.lang
  }
  // The talking ad can change its own language, so the menu follows the buttons.
  new MutationObserver(show).observe(list, { childList: true, subtree: true, attributeFilter: ['aria-pressed'] })
  show()
  const close = () => {
    menu.open = false
    summary.focus({ preventScroll: true })
  }
  menu.addEventListener('toggle', () => menu.open && chosen()?.focus({ preventScroll: true }))
  list.addEventListener('click', (event) => event.target.closest('button') && close())
  menu.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.open) return
    event.preventDefault()
    close()
  })
  for (const type of ['pointerdown', 'focusin']) addEventListener(type, ({ target }) => !menu.contains(target) && (menu.open = false))
}

// Turning by hand, while paused.
let held = null
canvas.addEventListener('pointerdown', (event) => {
  if (playing || busy) return
  held = event.clientX
  canvas.setPointerCapture(event.pointerId)
})
canvas.addEventListener('pointermove', (event) => {
  if (held === null) return
  drag += ((event.clientX - held) / canvas.clientWidth) * Math.PI * 2
  held = event.clientX
  show()
})
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (held = null))
canvas.addEventListener('keydown', (event) => {
  if (busy) return
  if (event.key === ' ' || event.key === 'Enter') play(!playing)
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    if (playing) play(false)
    drag += event.key === 'ArrowLeft' ? -0.2 : 0.2
    show()
  } else return
  event.preventDefault()
})

new IntersectionObserver(([entry]) => {
  inSight = entry.isIntersecting
  if (inSight) run()
}).observe(canvas)
document.addEventListener('visibilitychange', () => {
  // An ad does not go on talking behind another tab.
  if (document.hidden && talking() && playing) play(false)
  else if (!document.hidden) run()
})
still.addEventListener('change', () => still.matches && play(false))
new ResizeObserver(() => show()).observe($('tank'))

function fail(message) {
  $('say').textContent = message
  $('say').hidden = false
}

function start() {
  try {
    stage = createStage()
  } catch (error) {
    console.error(error)
    fail('This page needs WebGL, which this browser or device has turned off.')
    for (const control of document.querySelectorAll('.sc-desk :is(button, input), #products button, #build')) control.disabled = true
    return false
  }
  stage.canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    lost = true
    busy?.abort()
    fail('The graphics card was reset. Bringing the studio back…')
    // A new studio is simpler and surer than refilling the old one.
    setTimeout(restart, 600)
  })
  return true
}

async function restart() {
  stage.dispose()
  if (!start()) return
  lost = false
  $('say').hidden = true
  if (source) {
    stage.setBackdrop(state)
    points = stage.setProduct(await source.build(), source.spots)
  }
  refresh()
  run()
}

if (start()) {
  play(playing)
  const link = new URLSearchParams(location.search), asked = link.get('open')
  open(READY.includes(asked) ? asked : READY[0]).then(() => link.get('ad') && talk.open(link.get('ad')))
}
