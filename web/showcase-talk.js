/** The block "Make it talk": writes and speaks an ad for the product on the table, or plays one that is ready. */
import { languageButtons, languagesOf } from '/langs.js'
import { LANGUAGES } from '/languages.js'
import { assemble, languageOf, openReady, readyAds, shortOf, speakLines, wav, writeLines } from '/showcase-ad.js'

const DONE = 'Your ad is ready. Save it with Download MP4 below.'
const $ = (id) => document.getElementById(id)

/**
 * `subject()` answers the product as the visitor has it now: { id (a ready product's, or ''), key (which product it is),
 * title, line, points: [{ label }], about, first (a ready product's own words), blocked (a product is being made) }. `put(ad, now)` gives the page an ad to show, and plays it if `now`.
 * `lock(on)` keeps the product on the table while an ad is being paid for; `wake()` lets sound start later.
 */
export function setupTalk({ subject, put, lock, wake }) {
  let language = 'en-IN', making = false, closed = false, ready = []
  /** The last ad, and one whose words are written but whose voice is not all there yet. */
  let ad = null, started = null
  const wordsOf = ({ title, line, points }) => JSON.stringify([title, line, points.map(({ label }) => label)])

  const tell = (words, bad = false) => {
    $('talk-say').textContent = words
    $('talk-say').classList.toggle('bad', bad)
  }
  const isReady = (id) => ready.some(({ showcase, languages }) => showcase === id && languages.some((code) => languageOf(code) === language))
  const fits = (it) => !!ad && ad.key === it.key

  function refresh() {
    const it = subject()
    const mine = isReady(it.id), again = started && started.key === it.key && started.words === wordsOf(it) && started.language === language
    $('talk-ready').hidden = !mine
    $('talk-ready').disabled = making || it.blocked
    $('talk-make').disabled = making || closed || it.blocked || !it.key
    $('talk-make').hidden = closed && mine
    $('talk-make').textContent = again ? 'Finish the voice' : 'Write and speak the ad'
    $('talk-make').classList.toggle('all', !mine)
    for (const button of $('talk-languages').children) {
      button.disabled = making
      button.setAttribute('aria-pressed', String(languageOf(button.dataset.lang) === language))
    }
    const others = ready.filter(({ showcase }) => showcase === it.id).flatMap(({ languages }) => languages.map(languageOf)).filter((code) => LANGUAGES[code] && code !== language)
    $('talk-others').textContent = !mine && others.length ? `Ready to play in ${others.map((code) => LANGUAGES[code].name).join(', ')}.` : ''
    const shown = fits(it)
    $('talk-made').hidden = !shown
    $('talk-old').hidden = !shown || ad.words === wordsOf(it)
    if (!$('talk-old').hidden && $('talk-say').textContent === DONE) tell('')
  }

  function give(next, now) {
    ad = next
    $('talk-lines').lang = shortOf(ad.language)
    $('talk-lines').replaceChildren(...ad.lines.map(({ text }) => Object.assign(document.createElement('li'), { textContent: text })))
    refresh()
    return put(ad, now)
  }

  async function make() {
    const it = subject()
    if (making || closed || it.blocked || !it.key) return
    if (!it.title.trim() || !it.line.trim()) {
      tell('Give your product a name and a tagline first. The ad is written from them.', true)
      $(it.title.trim() ? 'line' : 'title').focus()
      return
    }
    wake()
    making = true
    lock(true)
    refresh()
    const words = wordsOf(it), name = LANGUAGES[language].name
    try {
      if (!(started?.key === it.key && started.words === words && started.language === language)) {
        started = null
        tell(`Sarvam is writing the ad in ${name}.`)
        const { title, line, points, about } = it
        const written = await writeLines({ title, line, points: points.map(({ label }) => ({ label })), ...(about ? { about } : {}) }, language)
        started = { ...written, voices: [], key: it.key, words, language }
      }
      await speakLines(started, language, (done, all) => tell(`The words are written. A Sarvam voice is speaking them: ${done} of ${all} lines.`))
      tell('Putting the voice and the camera together.')
      const { lines, voice } = await assemble(started.lines, started.voices)
      started = null
      dispatchEvent(new CustomEvent('code2video:ad', { detail: { showcase: it.id, title: it.title, line: it.line, language, lines, audio: wav(voice) } }))
      await give({ lines, voice, key: it.key, words, language }, true)
      tell(DONE)
    } catch (error) {
      // An old or used-up ticket cannot be finished, so the next try writes again.
      if ([401, 403, 429].includes(error.status)) started = null
      tell(started ? `${error.message} The words are kept: “Finish the voice” does not cost another video.` : error.message, true)
    } finally {
      making = false
      lock(false)
      refresh()
    }
  }

  /** Plays a finished ad. `now` is false when nobody has tapped yet. */
  async function playReady(now = true) {
    const it = subject(), wanted = language
    if (now) wake()
    tell('Opening the ad.')
    try {
      const found = await openReady(it.id, wanted, it.points.length)
      if (subject().key !== it.key || wanted !== language || making) return tell('')
      await give({ ...found, key: it.key, words: it.first ?? wordsOf(it), language: wanted }, now)
      tell('')
    } catch (error) {
      tell(error.message, true)
    }
  }

  const codes = languagesOf({ languages: Object.values(LANGUAGES).map(({ lang }) => lang) })
  $('talk-languages').replaceChildren(...languageButtons(codes, 'en', (lang) => {
    language = languageOf(lang)
    refresh()
  }))
  $('talk-make').onclick = make
  $('talk-ready').onclick = () => playReady()

  // ready.js shows this note once it knows that nobody can make an ad here.
  const note = $('talk-closed')
  const look = () => {
    closed = !note.hidden
    refresh()
  }
  new MutationObserver(look).observe(note, { attributes: true, attributeFilter: ['hidden'] })
  const known = readyAds().then((list) => {
    ready = list.filter((each) => each && typeof each.showcase === 'string' && Array.isArray(each.languages))
    if (ready.length) note.textContent = 'Writing a new ad opens here soon. The ready ones play now.'
    refresh()
  })
  look()

  return {
    refresh,
    wordsOf,
    /** Opens the ad of the product on the table from a link such as ?open=watch&ad=hi. It waits for a tap. */
    async open(lang) {
      const code = languageOf(lang)
      if (!code) return
      language = code
      await known
      refresh()
      if (isReady(subject().id)) await playReady(false)
    },
  }
}
