import { guestHeaders } from '/guest.js'

/** Says before anyone types whether this copy of the site can make videos or chat, instead of refusing afterwards. */
const params = new URLSearchParams(location.search)
if (!globalThis.code2videoHost && params.get('demo') !== '1') {
  const { making, chat, expressive, guest } = await fetch('/api/status', { headers: guestHeaders() })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
  // No answer changes nothing: the server still decides.
  for (const el of document.querySelectorAll('[data-when-open]')) el.hidden = making !== true || guest === true
  for (const el of document.querySelectorAll('[data-when-guest]')) el.hidden = guest !== true
  for (const el of document.querySelectorAll('[data-when-closed]')) el.hidden = making !== false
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
  // The home page's topic box only opens the maker, so it closes with it.
  if (making === false)
    for (const el of document.querySelectorAll('form.tray textarea, form.tray .send, .ideas-row button')) el.disabled = true
  const composer = document.getElementById('composer')
  if (composer && chat === false) {
    for (const el of document.querySelectorAll('#composer button, #composer textarea, #starters button')) el.disabled = true
    document.getElementById('message').placeholder = 'Chat is not open on this site yet'
    document.getElementById('chat-status').textContent = 'Chat is not open on this site yet.'
  }
}
