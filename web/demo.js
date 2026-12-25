import { languageButtons, languagesOf, short } from '/langs.js'

const $ = (id) => document.getElementById(id)
const player = $('demo-player')
const panel = $('player-panel')
const empty = $('empty-player')
let samples = []
/** The language chosen for the videos, as a short code. Empty means each video's own. */
let lang = ''

const languageFor = (sample) => (languagesOf(sample).includes(lang) ? lang : '')

function shareUrl(sample) {
  const url = new URL('/demo', location.origin)
  url.searchParams.set('video', sample.id)
  if (languageFor(sample)) url.searchParams.set('lang', lang)
  return url
}

function choose(sample, { writeHistory = true, scroll = false } = {}) {
  const url = shareUrl(sample)
  if (writeHistory) history.pushState({ video: sample.id }, '', `${url.pathname}${url.search}`)
  for (const card of document.querySelectorAll('.demo-card')) {
    const selected = card.dataset.video === sample.id
    card.setAttribute('aria-current', String(selected))
  }
  $('player-title').textContent = sample.title
  $('player-share').href = `${url.pathname}${url.search}`
  $('player-share').setAttribute('aria-label', `Share ${sample.title}`)
  panel.hidden = false
  empty.hidden = true
  player.title = `Playing ${sample.title}`
  const code = languageFor(sample)
  // replace() keeps the player out of the browser's history, so Back goes to the demo before this one.
  const address = `/video.html?demo=1&sample=${encodeURIComponent(sample.id)}${code ? `&lang=${code}` : ''}`
  if (player.contentWindow) player.contentWindow.location.replace(address)
  else player.src = address
  const codes = languagesOf(sample)
  const row = $('player-languages')
  row.hidden = codes.length < 2
  row.replaceChildren(...languageButtons(codes, code || short(sample.lang), (next) => chooseLanguage(sample, next)))
  updateLinks()
  if (scroll) panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
}

function chooseLanguage(sample, code) {
  lang = code
  const url = shareUrl(sample)
  history.replaceState({ video: sample.id }, '', `${url.pathname}${url.search}`)
  choose(sample, { writeHistory: false })
  $('player-languages').querySelector(`[data-lang="${code}"]`)?.focus()
}

function updateLinks() {
  for (const card of document.querySelectorAll('.demo-card')) {
    const url = shareUrl(samples.find((item) => item.id === card.dataset.video))
    card.querySelector('.card-actions a').href = `${url.pathname}${url.search}`
  }
}

async function copyLink(sample, button) {
  const url = shareUrl(sample).href
  try {
    await navigator.clipboard.writeText(url)
    button.textContent = 'Copied'
    button.dataset.copied = 'true'
    setTimeout(() => {
      button.textContent = 'Copy link'
      delete button.dataset.copied
    }, 1800)
  } catch {
    button.textContent = 'Copy unavailable'
    setTimeout(() => { button.textContent = 'Copy link' }, 1800)
  }
}

function card(sample) {
  const details = /^(.+?),\s*(.+)$/.exec(sample.detail ?? '')
  const language = details?.[1] ?? 'Language not listed'
  const length = details?.[2] ?? 'Length not listed'
  const article = document.createElement('article')
  article.className = 'demo-card'
  article.dataset.video = sample.id
  article.setAttribute('aria-current', 'false')
  if (sample.look?.style) {
    // The play button wears the colours of its video.
    article.dataset.colours = ''
    article.style.setProperty('--card-bg', sample.look.bg)
    article.style.setProperty('--card-accent', sample.look.accent)
  }

  const play = document.createElement('button')
  play.className = 'card-play'
  play.type = 'button'
  play.setAttribute('aria-label', `Play ${sample.title}`)
  play.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13 8z"/></svg>'
  play.addEventListener('click', () => choose(sample, { scroll: true }))

  const main = document.createElement('button')
  main.className = 'card-main'
  main.type = 'button'
  const title = document.createElement('strong')
  title.textContent = sample.title
  const meta = document.createElement('small')
  const count = languagesOf(sample).length
  meta.textContent = `${count > 1 ? `${count} languages` : language} · ${length}`
  if (sample.lang) title.lang = sample.lang
  main.append(title, meta)
  main.addEventListener('click', () => choose(sample, { scroll: true }))

  const actions = document.createElement('div')
  actions.className = 'card-actions'
  const link = document.createElement('a')
  const url = shareUrl(sample)
  link.href = `${url.pathname}${url.search}`
  link.textContent = 'Share'
  link.setAttribute('aria-label', `Open share link for ${sample.title}`)
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.className = 'copy-link'
  copy.textContent = 'Copy link'
  copy.setAttribute('aria-label', `Copy share link for ${sample.title}`)
  copy.addEventListener('click', () => copyLink(sample, copy))
  actions.append(link, copy)
  article.append(play, main, actions)
  return article
}

function showFromUrl() {
  const params = new URLSearchParams(location.search)
  const sample = samples.find((item) => item.id === params.get('video'))
  lang = short(params.get('lang'))
  if (sample) choose(sample, { writeHistory: false })
  // Nobody should land on an empty player.
  else if (samples.length) choose(samples[0], { writeHistory: false })
  else {
    panel.hidden = true
    empty.hidden = false
    for (const card of document.querySelectorAll('.demo-card')) card.setAttribute('aria-current', 'false')
    updateLinks()
  }
}

window.addEventListener('popstate', showFromUrl)

fetch('/samples/index.json')
  .then((response) => {
    if (!response.ok) throw new Error('Sample list unavailable')
    return response.json()
  })
  .then((list) => {
    samples = Array.isArray(list) ? list : []
    $('demo-count').textContent = `${samples.length} videos`
    $('demo-list').replaceChildren(...samples.map(card))
    showFromUrl()
  })
  .catch(() => { $('load-error').hidden = false })
