import { languageButtons, languagesOf, short } from '/langs.js'

const $ = (id) => document.getElementById(id)
const player = $('hero-player')
const row = $('hero-languages')
let lang = 'en'
let sound = false
/** The player has told us about itself, so it can be steered without reloading. */
let heard = false

const tell = (message) => player.contentWindow?.postMessage(message, location.origin)

function show() {
  for (const button of row.children) button.setAttribute('aria-pressed', String(button.dataset.lang === lang))
  $('hero-sound').textContent = sound ? 'Turn sound off' : 'Turn sound on'
}

function choose(code) {
  lang = code
  if (heard) tell({ code2video: 'lang', lang })
  else player.src = `/video.html?demo=1&sample=save100&hero=1&lang=${lang}`
  show()
}

addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== player.contentWindow) return
  if (event.data?.code2video !== 'state') return
  heard = true
  $('hero-sound').disabled = false
  if (event.data.lang) lang = short(event.data.lang)
  sound = Boolean(event.data.sound)
  show()
})

$('hero-sound').addEventListener('click', () => tell({ code2video: 'sound', on: !sound }))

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

const FEATURED = ['save100', 'seed-story', 'bees', 'upi-hindi', 'rain-kannada', 'rocket-tamil']

fetch('/samples/index.json')
  .then((response) => {
    if (!response.ok) throw new Error('Sample list unavailable')
    return response.json()
  })
  .then((samples) => {
    const picked = FEATURED.map((id) => samples.find((s) => s.id === id)).filter(Boolean)
    $('cards').replaceChildren(...(picked.length >= 4 ? picked : samples.slice(0, 6)).map(card))
    const codes = languagesOf(samples.find((s) => s.id === 'save100'))
    if (codes.length < 2) return
    row.replaceChildren(...languageButtons(codes, lang, choose))
    row.hidden = false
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
