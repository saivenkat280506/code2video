/** The first screen speaks the visitor's language: the last line of the headline, and the ready films under the topic box. */
const PHRASES = {
  en: 'In your language.',
  hi: 'आपकी भाषा में।',
  te: 'మీ భాషలో.',
  ta: 'உங்கள் மொழியில்.',
  kn: 'ನಿಮ್ಮ ಭಾಷೆಯಲ್ಲಿ.',
  ml: 'നിങ്ങളുടെ ഭാഷയിൽ.',
  mr: 'तुमच्या भाषेत.',
  gu: 'તમારી ભાષામાં.',
  bn: 'আপনার ভাষায়।',
  pa: 'ਤੁਹਾਡੀ ਭਾਸ਼ਾ ਵਿੱਚ।',
  or: 'ଆପଣଙ୍କ ଭାଷାରେ।',
}
const line = document.getElementById('own-line')
const menu = document.querySelector('form.tray [name="language"]')
const films = [...document.querySelectorAll('#ready-films a')]
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const codes = Object.keys(PHRASES)
const chosen = () => menu.selectedOptions[0].lang
let at = 0
let timer

/** Puts the phrase on, a little smaller when it is longer than the column. A screen reader keeps the English words beside it. */
function say(code) {
  const word = Object.assign(document.createElement('span'), { textContent: PHRASES[code], lang: code })
  line.replaceChildren(word)
  const room = line.clientWidth
  if (word.offsetWidth > room) word.style.fontSize = `${Math.floor((room / word.offsetWidth) * 100)}%`
}

function turn() {
  // Nothing moves while nobody can see it.
  if (document.hidden) return
  at = (at + 1) % codes.length
  say(codes[at])
}
function start() {
  clearInterval(timer)
  if (!calm.matches && chosen() === 'en') timer = setInterval(turn, 2200)
}

/** The films open in the language of the menu, and say their titles in it. */
let asked = 0
async function filmsIn(code) {
  const mine = ++asked
  for (const link of films) link.href = `/video.html?sample=${link.dataset.film}&lang=${code}`
  const titles = await Promise.all(
    films.map((link) =>
      fetch(`/samples/${link.dataset.film}${code === 'en' ? '' : `.${code}`}.json`)
        .then((response) => (response.ok ? response.json() : undefined))
        .then((film) => film?.board?.title)
        .catch(() => {}),
    ),
  )
  // Another language may have been chosen while these were on their way.
  if (mine !== asked) return
  films.forEach((link, i) => {
    if (titles[i]) Object.assign(link.querySelector('strong'), { textContent: titles[i], lang: code })
  })
}

menu.addEventListener('change', () => {
  const code = chosen()
  clearInterval(timer)
  at = codes.indexOf(code)
  say(code)
  start()
  filmsIn(code)
})
calm.addEventListener('change', start)
document.fonts.ready.then(() => {
  // A browser may bring back the language of the last visit.
  const code = chosen()
  at = codes.indexOf(code)
  say(code)
  start()
  if (code !== 'en') filmsIn(code)
})
addEventListener('resize', () => say(codes[at]))
