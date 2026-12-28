import { LANGUAGES, codeOf } from './languages.js'
import { secondLine, wordAt } from './words.js'

/**
 * For people who learn from a video: captions in a second language under the first, and a script in which every word
 * can be pressed to hear the film from there. Both use words and times that are here already, so nothing is asked of Sarvam.
 *
 * `current` answers { film, shown, scenes }, or undefined; `sampleJson` loads a file of the sample; `go` plays from a moment of a scene.
 */
export function setupStudy({ current, sampleJson, go, redraw, changed }) {
  const choice = document.getElementById('second'),
    pick = document.getElementById('second-language'),
    hint = document.getElementById('script-hint')
  /** The language the viewer wants. It stays when the video changes its own language. */
  let wanted = ''
  /** The narrations of the other language: { film, language, narrations }. */
  let ready

  /** Languages whose words are here: those of this video that were opened, and those that came with the sample. */
  function offers({ film }) {
    const here = new Set([...film.versions.values()].map(({ board }) => board.language))
    for (const short of film.listed) here.add(codeOf(short))
    return Object.keys(LANGUAGES).filter((code) => here.has(code))
  }
  async function fetchWords(now, language) {
    const version = [...now.film.versions.values()].find(({ board }) => board.language === language)
    const { board } = version ?? (await sampleJson(`${now.film.sample}.${LANGUAGES[language].lang}`))
    return board.scenes.map(({ narration }) => narration)
  }
  /** The second language, when it is loaded and is not the one that is spoken. */
  function second() {
    const now = current()
    return now && ready?.film === now.film && ready.language === wanted && now.shown.board.language !== wanted ? ready : undefined
  }
  async function choose(language) {
    wanted = language
    const now = current()
    if (now && language && !(ready?.film === now.film && ready.language === language)) {
      const words = await fetchWords(now, language).catch(() => undefined)
      if (current()?.film !== now.film || wanted !== language) return
      if (words?.length === now.shown.board.scenes.length) ready = { film: now.film, language, narrations: words }
      else wanted = pick.value = ''
    }
    redraw()
    changed()
  }
  pick.onchange = () => choose(pick.value)

  let last
  function update() {
    const now = current()
    const codes = now ? offers(now) : []
    choice.hidden = codes.length < 2
    hint.hidden = !now
    if (!now) return
    const key = `${codes} ${now.shown.board.language}`
    if (last !== key) {
      last = key
      pick.replaceChildren(
        Object.assign(document.createElement('option'), { value: '', textContent: 'None' }),
        ...codes.map((code) => Object.assign(document.createElement('option'), { value: code, textContent: LANGUAGES[code].own, lang: LANGUAGES[code].lang, disabled: code === now.shown.board.language })),
      )
    }
    if (wanted && !codes.includes(wanted)) wanted = ''
    pick.value = wanted
    if (wanted && ready?.film !== now.film) choose(wanted)
    script(now)
  }

  // ---------- The script ----------

  /** Puts each word of the script in an element of its own. `at` is the word that the arrow keys have reached. */
  function script({ scenes, shown }) {
    scenes.forEach(({ li, words }, index) => {
      const line = li.querySelector('p')
      const { narration } = shown.board.scenes[index]
      // A video from before word times, or words that were heard differently, keeps its plain text.
      if (line.dataset.words || words?.map(({ text }) => text).join(' ') !== narration.replace(/\s+/g, ' ').trim()) return
      line.dataset.words = 'yes'
      line.tabIndex = 0
      line.setAttribute('aria-describedby', 'script-hint')
      const parts = words.map(({ text }) => Object.assign(document.createElement('span'), { textContent: text }))
      line.replaceChildren(...parts.flatMap((part, i) => (i ? [' ', part] : [part])))
      const say = (i) => go(index, words[i].start)
      line.onclick = ({ target }) => {
        const i = parts.indexOf(target)
        // Somebody who marks text to copy it does not want the film to move.
        if (i >= 0 && getSelection().isCollapsed) say(i)
      }
      let at = 0
      const mark = (i) => {
        parts[at].classList.remove('at')
        parts[(at = i)].classList.add('at')
      }
      line.onfocus = () => mark(Math.max(0, parts.findIndex((part) => part.classList.contains('said'))))
      line.onblur = () => parts[at].classList.remove('at')
      line.onkeydown = (event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') mark(Math.min(parts.length - 1, Math.max(0, at + (event.key === 'ArrowRight' ? 1 : -1))))
        else if (event.key === 'Enter' || event.key === ' ') say(at)
        else return
        event.preventDefault()
      }
    })
  }
  let lit
  /** Lights up the word that is said. */
  function follow(scene, t) {
    const line = scene.li.querySelector('p')
    const word = line.dataset.words ? line.children[wordAt(scene.words, t)] : undefined
    if (word === lit) return
    lit?.classList.remove('said')
    lit = word
    lit?.classList.add('said')
  }

  return {
    update,
    follow,
    second,
    choose(short) {
      const code = codeOf(short)
      const now = current()
      if (now && code && offers(now).includes(code)) return choose(code).then(update)
    },
    /** The second caption at a moment of a scene: { text, lang }, or undefined. */
    caption(index, scene, t) {
      const other = second()
      if (!other) return
      return { text: secondLine(current().shown.board.scenes[index].narration, scene.words, other.narrations[index], t), lang: LANGUAGES[other.language].lang }
    },
  }
}
