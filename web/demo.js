const $ = (id) => document.getElementById(id)
const player = $('demo-player')
const panel = $('player-panel')
const empty = $('empty-player')
let samples = []

function shareUrl(id) {
  const url = new URL('/demo', location.origin)
  url.searchParams.set('video', id)
  return url
}

function choose(sample, { writeHistory = true, scroll = false } = {}) {
  const url = shareUrl(sample.id)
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
  player.src = `/video.html?demo=1&sample=${encodeURIComponent(sample.id)}`
  if (scroll) panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

async function copyLink(id, button) {
  const url = shareUrl(id).href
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
  meta.textContent = `${language} · ${length}`
  if (sample.lang) title.lang = sample.lang
  main.append(title, meta)
  main.addEventListener('click', () => choose(sample, { scroll: true }))

  const actions = document.createElement('div')
  actions.className = 'card-actions'
  const link = document.createElement('a')
  const url = shareUrl(sample.id)
  link.href = `${url.pathname}${url.search}`
  link.textContent = 'Share'
  link.setAttribute('aria-label', `Open share link for ${sample.title}`)
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.className = 'copy-link'
  copy.textContent = 'Copy link'
  copy.setAttribute('aria-label', `Copy share link for ${sample.title}`)
  copy.addEventListener('click', () => copyLink(sample.id, copy))
  actions.append(link, copy)
  article.append(play, main, actions)
  return article
}

function showFromUrl() {
  const id = new URLSearchParams(location.search).get('video')
  const sample = samples.find((item) => item.id === id)
  if (sample) choose(sample, { writeHistory: false })
  else {
    panel.hidden = true
    empty.hidden = false
    for (const card of document.querySelectorAll('.demo-card')) card.setAttribute('aria-current', 'false')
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
