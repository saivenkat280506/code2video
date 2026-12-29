/** The topic box of the home page and the maker: small menus for the language, look and voice, and topics to begin with. */
import { setWorld } from './world.js'

const topic = document.getElementById('topic')
for (const button of document.querySelectorAll('[data-topic]'))
  button.addEventListener('click', () => {
    // Only an empty box, or another card's topic, is filled. Typed words stay.
    if (!topic.value.trim() || [...document.querySelectorAll('[data-topic]')].some((other) => other.dataset.topic === topic.value)) {
      topic.value = button.dataset.topic
      topic.dispatchEvent(new Event('input', { bubbles: true }))
    }
    topic.focus()
  })

// Enter sends a topic from the home page, which only opens the maker. There, Enter is a new line, because a video uses up one of the day's.
if (topic.form.getAttribute('action') === '/video.html')
  topic.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
    event.preventDefault()
    topic.form.requestSubmit()
  })

// The maker puts on the look that is chosen for the video. Automatic is the poster of the first visit.
const paintLook = () => {
  const chosen = document.querySelector('.pick [name="style"]:checked')
  if (chosen) setWorld({ pattern: chosen.value || 'poster' }, chosen.closest('.pick'))
}
for (const look of document.querySelectorAll('.pick [name="style"]')) look.addEventListener('change', paintLook)
addEventListener('pageshow', paintLook)
paintLook()

const picks = [...document.querySelectorAll('.pick')]
for (const pick of picks) {
  const summary = pick.querySelector('summary')
  const show = () => {
    const chosen = pick.querySelector('input:checked + span')
    const says = summary.querySelector('b')
    says.textContent = chosen.textContent
    says.lang = chosen.lang
  }
  pick.addEventListener('change', show)
  // A browser may put back what was chosen before the page was reloaded.
  addEventListener('pageshow', show)
  show()
  pick.addEventListener('toggle', () => {
    if (!pick.open) return
    for (const other of picks) if (other !== pick) other.open = false
    pick.querySelector('input:checked').focus({ preventScroll: true })
  })
  // A press chooses and closes. The arrow keys only choose, so every choice can be looked at first.
  let pressed = false
  pick.addEventListener('pointerdown', () => (pressed = true))
  pick.addEventListener('keydown', (event) => {
    pressed = false
    if (!pick.open || (event.key !== 'Escape' && !(event.key === 'Enter' && event.target.matches('input')))) return
    event.preventDefault()
    pick.open = false
    summary.focus()
  })
  pick.addEventListener('click', (event) => {
    if (!pressed || !event.target.matches('input')) return
    pick.open = false
    summary.focus({ preventScroll: true })
  })
}
addEventListener('pointerdown', ({ target }) => {
  for (const pick of picks) if (!pick.contains(target)) pick.open = false
})
addEventListener('focusin', ({ target }) => {
  for (const pick of picks) if (!pick.contains(target)) pick.open = false
})
