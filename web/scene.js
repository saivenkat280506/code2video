import { BOXES, kit } from './kit.js'
import { LANGUAGES } from './languages.js'

/** Turns one scene's code into a document for a sandboxed frame, and offers a plain scene when the code cannot be used. */

const FONTS = `Anek, system-ui, -apple-system, 'Noto Sans Telugu', 'Kohinoor Telugu', 'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Nirmala UI', sans-serif`

// The frame has no same-origin access (see `sandbox` in app.js) and this policy blocks every request it could make.
const POLICY = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:`

const closeTag = (text, name) => text.replace(new RegExp(`</(?=${name})`, 'gi'), '<\\/')

/** Parsing first (scripts do not run here) means stray closing tags cannot end the stage early. */
const balanced = (html) => new DOMParser().parseFromString(html, 'text/html').body.innerHTML

const variables = (look) =>
  Object.entries(look)
    .filter(([name]) => name !== 'style')
    .map(([name, value]) => `--${name}:${value}`)
    .join(';')

const HEAD = `<!doctype html><html LANG><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}">`

/** `about` is what the page adds around the code: { scene, language, symbols, fonts, length, index, said }. `said` is the narration of the whole video. */
export function sceneDocument(code, look, stageScript, about = {}) {
  const base = `:root{${variables(look)}}*{box-sizing:border-box;margin:0}html,body{width:1280px;height:720px;overflow:hidden;background:var(--bg)}
#stage{position:relative;width:1280px;height:720px;overflow:hidden;background:var(--bg);color:var(--ink);font-family:${FONTS};line-height:1.3}`
  const script = (options) => `<script>scene(() => {\n${closeTag(code.animation, 'script')}\n}, ${options})</script></body></html>`
  // Videos made before there were art directions drew the whole stage themselves.
  if (!look.style)
    return `${HEAD.replace(' LANG', '')}<style>${base}</style><style>${closeTag(code.style, 'style')}</style><script>${closeTag(stageScript, 'script')}</script></head>
<body><div id="stage">${balanced(code.stage)}</div>${script('undefined')}`

  const { scene, language, symbols = '', fonts = '', length, index = 0, said } = about
  const { art, head, size, column } = BOXES[scene.layout]
  const { css, defs, back, frame } = kit(look, symbols)
  const box = ([x, y, w, h]) => `left:${x}px;top:${y}px;width:${w}px;height:${h}px`
  const words = scene.heading.split(/\s+/).map((word) => `<span>${escape(word)}</span>`)
  return `${HEAD.replace('LANG', `lang="${LANGUAGES[language].lang}"`)}<style>${fonts}${base}${css}</style><style>${closeTag(code.style, 'style')}</style><script>${closeTag(stageScript, 'script')}</script></head>
<body class="l-${scene.layout}">${defs}<div id="stage">${back}<div id="panel" style="${box(art)}"><div id="art" style="height:${art[3]}px">${balanced(code.stage)}</div></div>
<div id="head" style="${box(head)}"><h1>${words.join(' ')}</h1><i></i></div>${frame}</div>${script(JSON.stringify({ length, size, column: !!column, index, said: (said ?? scene.narration).replaceAll('<', ' ') }))}`
}

const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Used after the last failed attempt, so a viewer never sees a broken scene. `props` are the drawings that exist. */
export function plainScene(scene, duration, props = []) {
  const [, , w, h] = BOXES[scene.layout].art
  const shown = props.slice(0, w > 800 ? 3 : 2)
  const step = Math.min(1.4, Math.max(0.5, (duration - 2.2) / Math.max(1, scene.items.length)))
  const big = Math.min(h - 40, shown.length > 1 ? (w - 40) / shown.length : w - 60) * (shown.length > 1 ? 0.92 : 0.86)
  const at = (i) => ((i + 0.5) * w) / Math.max(1, shown.length)
  const items = scene.items.slice(0, 3)
  return {
    style: `.items{position:absolute;left:0;right:0;bottom:20px;display:flex;flex-wrap:wrap;gap:16px;justify-content:center}.items b{font-size:36px;font-weight:700;padding:5px 20px 3px;background:var(--ink);color:var(--bg)}`,
    stage: `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${
      shown.length ? '' : `<circle class="p0" cx="${w / 2}" cy="${h / 2 - 20}" r="${h * 0.36}" fill="url(#g-accent)"/>`
    }${shown
      .map(
        (id, i) =>
          `<ellipse cx="${at(i)}" cy="${h / 2 + big / 2 - 34}" rx="${big * 0.34}" ry="14" fill="var(--ink)" fill-opacity=".16"/><g class="p${i}"><use href="#${id}" x="${at(i) - big / 2}" y="${(h - big) / 2 - 36}" width="${big}" height="${big}"/></g>`,
      )
      .join('')}</svg><div class="items">${items.map((item, n) => `<b class="i${n}">${escape(item)}</b>`).join('')}</div>`,
    animation: [
      ...(shown.length ? shown : ['']).map(
        (_, i) =>
          `tl.from('.p${i}', { y: 90, scale: 0.7, opacity: 0, duration: 0.8, ease: 'back.out' }, ${(0.2 + i * 0.5).toFixed(2)})\ntl.sway('.p${i}', { y: 7, rotation: 1.5, period: 3.4 })`,
      ),
      ...items.map((_, n) => `tl.from('.i${n}', { y: 40, scale: 0.8, opacity: 0, duration: 0.5, ease: 'back.out' }, ${(1.2 + n * step).toFixed(2)})`),
    ].join('\n'),
  }
}
