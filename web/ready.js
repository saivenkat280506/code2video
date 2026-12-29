import { guestHeaders } from '/guest.js'

/** Says before anyone types whether this copy of the site can make videos or chat, instead of refusing afterwards. */
const params = new URLSearchParams(location.search)
if (!globalThis.code2videoHost && params.get('demo') !== '1') {
  const { making, paused, chat, expressive, guest } = await fetch('/api/status', { headers: guestHeaders() })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
  // No answer changes nothing: the server still decides.
  for (const el of document.querySelectorAll('[data-when-open]')) el.hidden = making !== true || guest === true
  for (const el of document.querySelectorAll('[data-when-guest]')) el.hidden = guest !== true
  for (const el of document.querySelectorAll('[data-when-closed]')) {
    if (paused === 'credits' && el.dataset.credits) el.textContent = el.dataset.credits
    el.hidden = making !== false
  }
  if (expressive === true) {
    for (const el of document.querySelectorAll('[data-when-expressive]')) el.hidden = el.disabled = false
    document.documentElement.dataset.expressive = 'true'
    dispatchEvent(new CustomEvent('code2video:expressive'))
  }
  const form = document.getElementById('form')
  if (form && making === false) {
    // The recording buttons are added a moment later, so new parts are closed too.
    const close = () => {
      for (const el of form.children) el.inert = !el.matches('h1, .closed-note')
    }
    close()
    new MutationObserver(close).observe(form, { childList: true })
    form.classList.add('closed')
  }
  if (making === false) {
    document.documentElement.dataset.closed = 'true'
    // Nobody should explain a film for half a minute and only then be told that it cannot be marked.
    const teach = document.getElementById('teach-about')
    if (teach) {
      teach.textContent = 'Marking an explanation needs Sarvam, and is paused right now.'
      document.getElementById('teach-start').disabled = true
    }
    // The home page's topic box only opens the maker, so it closes with it. Its language is still used by the ready films.
    document.querySelector('.hero-words form.tray')?.classList.add('closed')
    // Words need Sarvam too. The ready changes under the film do not.
    const tell = document.getElementById('tell')
    if (tell) {
      tell.hidden = true
      const says = document.getElementById('tell-says')
      if (/^Ask in/.test(says.textContent)) says.textContent = 'Press a change. The new code lights up in pink.'
    }
    for (const el of document.querySelectorAll('.hero-words textarea, .hero-words .send, .ideas-row button, #ask :is(input, button, select)')) el.disabled = true
  }
  const composer = document.getElementById('composer')
  if (composer && chat === false) {
    for (const el of document.querySelectorAll('#composer button, #composer textarea, #starters button')) el.disabled = true
    document.getElementById('message').placeholder = 'Chat is not open on this site yet'
    document.getElementById('chat-status').textContent = 'Chat is not open on this site yet.'
  }
}
