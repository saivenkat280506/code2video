import { setWorld } from '/world.js'
import { isPresenter, presenterButtons } from '/presenter.js'
import { isExpressiveIn, languageButtons, languagesOf, short } from '/langs.js'

const $ = (id) => document.getElementById(id)
const player = $('demo-player')
const panel = $('player-panel')
const empty = $('empty-player')
let samples = []
/** The language chosen for the videos, as a short code. Empty means each video's own. */
let lang = ''
/** The voice asked for: 'expressive' or empty. Each video uses it where it can. */
let voice = ''
/** The character beside the picture. Empty means none. */
let presenter = ''

const languageFor = (sample) => (languagesOf(sample).includes(lang) ? lang : '')
const codeFor = (sample) => languageFor(sample) || short(sample.lang)
const voiceFor = (sample) => (voice && isExpressiveIn(sample, codeFor(sample)) ? voice : '')

function shareUrl(sample) {
  const url = new URL('/demo', location.origin)
  url.searchParams.set('video', sample.id)
  if (languageFor(sample)) url.searchParams.set('lang', lang)
  if (voiceFor(sample)) url.searchParams.set('voice', voice)
  // Always written, because a link without it may get the presenter of the first view.
  url.searchParams.set('presenter', presenter || 'none')
  return url
}

function choose(sample, { writeHistory = true, scroll = false } = {}) {
  const url = shareUrl(sample)
  if (writeHistory) history.pushState({ video: sample.id }, '', `${url.pathname}${url.search}`)
  for (const card of document.querySelectorAll('.demo-card')) {
    const selected = card.dataset.video === sample.id
    card.setAttribute('aria-current', String(selected))
    if (selected) showCard(card)
  }
  const { style: pattern, bg, ink, soft: line } = sample.look ?? {}
  setWorld({ pattern, bg, ink, line }, document.querySelector('.demo-card[aria-current="true"] .card-play'))
  $('player-title').textContent = sample.title
  $('player-share').href = `${url.pathname}${url.search}`
  $('player-share').setAttribute('aria-label', `Share ${sample.title}`)
  panel.hidden = false
  empty.hidden = true
  player.title = `Playing ${sample.title}`
  const code = languageFor(sample)
  // replace() keeps the player out of the browser's history, so Back goes to the demo before this one.
  const address = `/video.html?demo=1&sample=${encodeURIComponent(sample.id)}${code ? `&lang=${code}` : ''}${voiceFor(sample) ? `&voice=${voice}` : ''}&presenter=${presenter || 'none'}`
  playing = sample
  listens = false
  if (player.contentWindow) player.contentWindow.location.replace(address)
  else player.src = address
  const codes = languagesOf(sample)
  const row = $('player-languages')
  row.hidden = codes.length < 2
  $('player-language').replaceChildren(...languageButtons(codes).map(({ textContent, lang, dataset }) => Object.assign(new Option(textContent, dataset.lang), { lang })))
  showLanguage()
  showVoice()
  showPresenter()
  updateLinks()
  if (scroll) panel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
}

function chooseLanguage(sample, code) {
  lang = code
  const url = shareUrl(sample)
  history.replaceState({ video: sample.id }, '', `${url.pathname}${url.search}`)
  if (listens) {
    showLanguage()
    showVoice()
    updateLinks()
    return tellPlayer()
  }
  choose(sample, { writeHistory: false })
}

function showLanguage() {
  $('player-language').value = codeFor(playing)
}

$('player-language').addEventListener('change', (event) => chooseLanguage(playing, event.target.value))

// The player is as tall as what is in it, so it never scrolls inside its panel. The page scrolls instead.
const sizer = new ResizeObserver(([{ target }]) => {
  player.style.height = `${Math.ceil(target.getBoundingClientRect().bottom)}px`
})
player.addEventListener('load', () => {
  sizer.disconnect()
  const inside = player.contentDocument
  const main = inside?.querySelector('main')
  if (!main) return
  main.style.paddingBottom = '20px'
  // Without this the body is at least as tall as the frame, which could then grow but never shrink.
  inside.body.style.minHeight = '0'
  sizer.observe(inside.body)
})

/** On a phone the list is one row that scrolls sideways, and the chosen card is brought into it. */
function showCard(card) {
  const list = $('demo-list')
  if (list.scrollWidth > list.clientWidth) list.scrollLeft += card.getBoundingClientRect().left - list.getBoundingClientRect().left
}

/** The player is told, not loaded again, so the video goes on from the same moment. */
const tellPlayer = () =>
  player.contentWindow.postMessage({ code2video: 'watch', lang: codeFor(playing), voice: voiceFor(playing) || 'natural' }, location.origin)

/** The video on the player. */
let playing
/** It listens once it has said what plays. Before that it is simply opened again. */
let listens = false

function showVoice() {
  $('player-voice').hidden = !isExpressiveIn(playing, codeFor(playing))
  for (const button of $('player-voice').children) button.setAttribute('aria-pressed', String(button.dataset.voice === (voiceFor(playing) || 'natural')))
  const { pathname, search } = shareUrl(playing)
  $('player-share').href = `${pathname}${search}`
}

for (const button of $('player-voice').children)
  button.addEventListener('click', () => {
    setVoice(button.dataset.voice)
    if (listens) tellPlayer()
    else choose(playing, { writeHistory: false })
  })

function setVoice(next) {
  voice = next === 'expressive' ? next : ''
  showVoice()
  updateLinks()
  const url = shareUrl(playing)
  history.replaceState({ video: playing.id }, '', `${url.pathname}${url.search}`)
}

function showPresenter() {
  for (const button of $('player-presenter').querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.id === presenter))
}

function choosePresenter(id) {
  if (id && !isPresenter(id)) return
  presenter = id
  showPresenter()
  // Also puts the new choice in the share link.
  showVoice()
  updateLinks()
  const url = shareUrl(playing)
  history.replaceState({ video: playing.id }, '', `${url.pathname}${url.search}`)
  if (listens) player.contentWindow.postMessage({ code2video: 'watch', presenter: presenter || 'none' }, location.origin)
  else choose(playing, { writeHistory: false })
}

$('player-presenter').querySelector('button').addEventListener('click', () => choosePresenter(''))
$('player-presenter').append(...presenterButtons(choosePresenter))

addEventListener('message', ({ origin, source, data }) => {
  if (origin !== location.origin || source !== player.contentWindow || data?.code2video !== 'voice' || data.sample !== playing?.id) return
  listens = true
  // A choice made while an older player was going away did not reach this one. The same choice again changes nothing.
  player.contentWindow.postMessage({ code2video: 'watch', presenter: presenter || 'none' }, location.origin)
  // The player could not open the language that was asked for.
  if (data.lang !== codeFor(playing) && languagesOf(playing).includes(data.lang)) {
    lang = data.lang
    showLanguage()
    setVoice(data.voice)
  }
  // A video with one voice says nothing about the voice for the others.
  if (!isExpressiveIn(playing, codeFor(playing))) return
  // The player could not open the voice that was asked for.
  if (data.voice !== (voiceFor(playing) || 'natural')) setVoice(data.voice)
})

function updateLinks() {
  for (const card of document.querySelectorAll('.demo-card')) {
    const url = shareUrl(samples.find((item) => item.id === card.dataset.video))
    card.querySelector('.card-actions a').href = `${url.pathname}${url.search}`
  }
}

const copyTimers = new WeakMap()
async function copyLink(sample, button) {
  clearTimeout(copyTimers.get(button))
  const url = shareUrl(sample).href
  const announce = (text) => {
    button.textContent = text
    button.setAttribute('aria-label', text)
    copyTimers.set(button, setTimeout(() => {
      button.textContent = 'Copy link'
      button.setAttribute('aria-label', `Copy share link for ${sample.title}`)
      delete button.dataset.copied
      copyTimers.delete(button)
    }, 1800))
  }
  try {
    await navigator.clipboard.writeText(url)
    button.dataset.copied = 'true'
    announce('Copied')
  } catch {
    delete button.dataset.copied
    announce('Copy unavailable')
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

  const play = document.createElement('button')
  play.className = 'card-play'
  play.type = 'button'
  play.setAttribute('aria-label', `Play ${sample.title}`)
  // A real frame of the video, the same one the maker shows.
  play.innerHTML = '<img alt="" width="640" height="360" loading="lazy"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11L13 8z"/></svg>'
  const picture = play.querySelector('img')
  picture.src = `/samples/thumbs/${encodeURIComponent(sample.id)}.jpg`
  picture.style.background = sample.look?.bg ?? ''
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
  voice = params.get('voice') === 'expressive' ? 'expressive' : ''
  const asked = params.get('presenter')
  // The first view shows what a presenter does. A link to another demo stays without one.
  presenter = isPresenter(asked) ? asked : asked !== 'none' && (sample ?? samples[0]) === samples[0] ? 'gajju' : ''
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
