import { sceneDocument } from './scene.js'
import { LANGUAGES } from './languages.js'
import { fileName, studioLook } from './frame.js'

/**
 * Saves the finished film as one .html file that plays without a network, because the film is code and not pictures.
 * The stage script and the fonts are big, so the file holds each of them once. Every scene document has a short
 * slot where they belong, and the player (onefile-player.js) fills it in when it opens the scene.
 */

export const STAGE_SLOT = '/*c2v-stage-7f3a*/',
  FONTS_SLOT = '/*c2v-fonts-7f3a*/'
/** The saved page can ask the network for nothing. Scene frames inherit this and add their own, stricter rules. */
export const POLICY = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; media-src blob: data:`
const SITE = 'code2video-inky.vercel.app'

/**
 * The player's script, with the helpers it shares with the site. It relies on frame.js (momentAt, captionAt, TURN, TURNS),
 * words.js (secondLine) and versions.js (pictureTime) importing nothing, so their text can stand in the page without
 * `export`. Each has a function of its own, because two of them name a constant `escape`. avatar.js, which imports
 * nothing either, goes in only when the film has a presenter.
 */
export function assemble(player, { frame, words, versions, avatar }) {
  const module = (source, names) => `const { ${names} } = (() => {\n${source.replace(/^export /gm, '')}\nreturn { ${names} }\n})()\n`
  return `;(() => {\n'use strict'\n${module(frame, 'momentAt, captionAt, TURN, TURNS')}${module(words, 'secondLine')}${module(versions, 'pictureTime')}${avatar ? module(avatar, 'STUDIO, poseOf, drawAvatar, drawStudio') : ''}${player}\n})()`
}

const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

const ICON = (paths) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`
const BODY = `<main>
<div id="screen">
<div id="frames" aria-hidden="true"></div>
<div id="caption"></div>
<button id="big" type="button" aria-label="Play video" hidden>${ICON('<path d="M7 4.5v15l12.5-7.5z"/>')}</button>
<p id="wait" role="status">Opening the film</p>
</div>
<div id="strip">
<button id="play" type="button" aria-label="Play" disabled>${ICON('<path class="i-play" d="M7 4.5v15l12.5-7.5z"/><path class="i-pause" d="M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z"/>')}</button>
<div id="clips"></div>
<output id="time">0:00</output>
<button id="full" type="button" aria-label="Full screen" hidden>${ICON('<path d="M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z"/>')}</button>
</div>
<h1 id="title"></h1>
<div id="languages" role="group" aria-label="Language" hidden></div>
<p id="second" hidden><label for="pick">Captions in a second language</label> <select id="pick"></select></p>
<p id="about">Made with Code2Video. Written by AI, so check facts before you rely on them. <a href="https://${SITE}" target="_blank" rel="noopener noreferrer">${SITE}</a></p>
<noscript><p>This film needs JavaScript to play.</p></noscript>
</main>`

/**
 * The text of the file. `versions` are the languages, the first one opens:
 * [{ language, title, style, type (of the sound), audio (base64), docs (scene documents), scenes: [{ length, pictureLength, narration, lines }] }].
 * `fonts` is { file name: base64 }, `player` the assembled script and `css` the page's style. With a `presenter` id,
 * each version also has `look` (the studio's colours) and `mouth` (see avatar.js). The moods of the sentences are left
 * out: a saved film has no camera that follows the voice, and its presenter does without them too.
 */
export function packFilm(versions, { stageScript, fonts, player, css, presenter }) {
  const data = {
    presenter,
    // The same change sceneDocument makes, so that the script cannot end its own tag in a scene.
    stage: stageScript.replace(/<\/(?=script)/gi, '<\\/'),
    slots: { stage: STAGE_SLOT, fonts: FONTS_SLOT },
    fonts,
    versions: versions.map((version) => {
      const { lang, own, fonts: needs } = LANGUAGES[version.language]
      return { ...version, lang, own, fonts: needs.filter(([file]) => fonts[file]) }
    }),
  }
  // With no "<" left in it, nothing in a title or a narration can end the data early.
  const json = JSON.stringify(data).replaceAll('<', '\\u003c')
  const [first] = data.versions
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(first.title)}</title>
<style>${css}</style>
</head>
<body>
${BODY}
<script type="application/json" id="data">${json}</script>
<script>${player.replace(/<\/(?=script)/gi, '<\\/')}</script>
</body>
</html>
`
}

// ---------- In the page ----------

function base64(buffer) {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

async function text(name) {
  const response = await fetch(new URL(name, import.meta.url))
  if (!response.ok) throw new Error('The file could not be made. Check your connection and try again.')
  return response.text()
}

/** What the file keeps of one version. The frames' documents are made here, as app.js makes them. */
function prepare({ board, symbols, scenes }, lines, presenter) {
  const said = board.scenes.map(({ narration }) => narration).join(' ')
  return {
    language: board.language,
    title: board.title,
    style: board.look.style,
    ...(presenter ? { look: studioLook(board.look) } : {}),
    docs: scenes.map(({ code, length, pictureLength = length }, index) =>
      sceneDocument(code, board.look, STAGE_SLOT, { scene: board.scenes[index], language: board.language, symbols, fonts: FONTS_SLOT, length: pictureLength, index, said }),
    ),
    scenes: scenes.map((scene, i) => ({
      length: scene.length,
      pictureLength: scene.pictureLength ?? scene.length,
      narration: board.scenes[i].narration,
      lines: scene.lines ?? lines(scene.words),
    })),
  }
}

/**
 * Adds the button to `box`, the box of the download button.
 * `current` answers { board, symbols, scenes, length, sound, second, signal } of the version on the screen, or undefined.
 * `languages` answers the codes of the languages that are here without asking Sarvam, and `versionIn` one of their versions,
 * without changing what is on the screen. `trackOf` measures the mouth of a recording for a presenter. Answers what the player calls when another video or language is on the screen.
 */
export function setupOneFile({ box, current, languages, versionIn, stageScript, loadFont, lines, trackOf }) {
  const element = (tag, props) => Object.assign(document.createElement(tag), props)
  const start = element('button', { type: 'button', id: 'onefile-start', textContent: 'Save as one file' }),
    all = element('input', { type: 'checkbox', id: 'onefile-all' }),
    count = element('span', {}),
    label = element('label', {}),
    note = element('p', { id: 'onefile-status', role: 'status' })
  label.style.cssText = 'display:inline-flex;align-items:center;gap:8px;min-height:44px'
  note.style.cssText = 'flex-basis:100%;margin:0;font-size:15px;overflow-wrap:anywhere'
  label.append(all, count)
  box.append(start, label, note)

  let busy = false
  const update = () => {
    const ready = current() ? languages().length : 0
    start.hidden = !current()
    label.hidden = ready < 2
    count.textContent = ready === 2 ? 'with both languages' : `with all ${ready} languages`
    if (!busy) note.textContent = ''
  }

  start.onclick = async () => {
    const now = current()
    if (!now || busy) return
    const { signal, board } = now,
      own = board.language
    const second = now.second?.language
    const { presenter } = now
    const others = all.checked && !label.hidden ? languages() : second ? [second] : []
    // Captions in a second language need that language in the file, so it goes in with its voice too.
    const codes = [own, ...others.filter((code) => code !== own)]
    // A copy, because the player may go on to another language or scene while the file is being made.
    const shown = { board, symbols: now.symbols, sound: now.sound, scenes: now.scenes.map(({ code, words, lines, length, pictureLength }) => ({ code, words, lines, length, pictureLength })) }
    busy = start.disabled = true
    const step = async (promise) => {
      const value = await promise
      signal.throwIfAborted()
      return value
    }
    try {
      note.textContent = `Packing ${LANGUAGES[own].name}, 1 of ${codes.length}`
      // All read now, so that another voice or an edit cannot slip in halfway.
      const more = await step(Promise.all(codes.slice(1).map(versionIn)))
      const [stage, player, css, frame, words, versions, avatar] = await step(
        Promise.all([
          typeof stageScript === 'function' ? stageScript() : stageScript,
          ...['onefile-player.js', 'onefile-player.css', 'frame.js', 'words.js', 'versions.js', ...(presenter ? ['avatar.js'] : [])].map(text),
        ]),
      )
      const packed = []
      for (const [i, code] of codes.entries()) {
        note.textContent = `Packing ${LANGUAGES[code].name}, ${i + 1} of ${codes.length}`
        const version = i ? more[i - 1] : shown
        // MP3 for a sample, WAV for a film made or translated here (see sound.js).
        const sound = await step(version.sound())
        const audio = base64(await step(sound.arrayBuffer()))
        // A recording that cannot be measured leaves the mouth closed.
        const mouth = presenter ? await step(trackOf(version.sound).catch(() => undefined)) : undefined
        packed.push({ ...prepare(version, lines, presenter), mouth, audio, type: sound.type || 'audio/mpeg', second: LANGUAGES[second]?.lang })
      }
      const fonts = {}
      await step(
        Promise.all(
          [...new Set(codes.flatMap((code) => LANGUAGES[code].fonts.map(([file]) => file)))].map(async (file) => {
            // A font that fails to load leaves the device's own.
            try {
              fonts[file] = base64(await (await loadFont(file)).arrayBuffer())
            } catch {}
          }),
        ),
      )
      const html = packFilm(packed, { stageScript: stage, fonts, player: assemble(player, { frame, words, versions, avatar }), css, presenter })
      const blob = new Blob([html], { type: 'text/html' })
      const name = fileName(board.title, codes.length > 2 ? `${codes.length} languages` : codes.map((code) => LANGUAGES[code].name).join(' and '), 'html')
      const link = element('a', { href: URL.createObjectURL(blob), download: name })
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      note.textContent = `Saved ${name}, ${(blob.size / 1e6).toFixed(1)} MB. Open it in a browser. It needs no internet.`
    } catch (error) {
      if (signal.aborted) note.textContent = ''
      else {
        console.error(error)
        note.textContent = error.message
      }
    } finally {
      busy = start.disabled = false
    }
  }
  update()
  return update
}
