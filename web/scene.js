/** Turns one scene's code into a document for a sandboxed frame, and offers a plain scene when the code cannot be used. */

const FONTS = `system-ui, -apple-system, 'Noto Sans Telugu', 'Kohinoor Telugu', 'Noto Sans Devanagari', 'Kohinoor Devanagari', 'Nirmala UI', sans-serif`

// The frame has no same-origin access (see `sandbox` in app.js) and this policy blocks every request it could make.
const POLICY = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'`

const closeTag = (text, name) => text.replace(new RegExp(`</(?=${name})`, 'gi'), '<\\/')

/** Parsing first (scripts do not run here) means stray closing tags cannot end the stage early. */
const balanced = (html) => new DOMParser().parseFromString(html, 'text/html').body.innerHTML

export function sceneDocument(code, look, stageScript) {
  const vars = Object.entries(look)
    .map(([name, value]) => `--${name}:${value}`)
    .join(';')
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}">
<style>:root{${vars}}*{box-sizing:border-box;margin:0}html,body{width:1280px;height:720px;overflow:hidden;background:var(--bg)}
#stage{position:relative;width:1280px;height:720px;overflow:hidden;background:var(--bg);color:var(--ink);font-family:${FONTS};line-height:1.3}</style>
<style>${closeTag(code.style, 'style')}</style><script>${closeTag(stageScript, 'script')}</script></head>
<body><div id="stage">${balanced(code.stage)}</div><script>scene(() => {\n${closeTag(code.animation, 'script')}\n})</script></body></html>`
}

const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Used after two failed attempts, so a viewer never sees a broken scene. */
export function plainScene(scene, duration) {
  const items = scene.items.slice(0, 4)
  const step = Math.min(1.4, Math.max(0.5, (duration - 2.2) / Math.max(1, items.length)))
  return {
    style: `.plain{position:absolute;inset:0 0 96px;display:flex;flex-direction:column;justify-content:center;gap:36px;padding:0 96px}
.plain h1{font-size:${scene.heading.length > 24 ? 66 : 88}px;font-weight:800;line-height:1.2}
.plain i{display:block;width:180px;height:14px;background:var(--accent);transform-origin:left}
.plain div{display:flex;flex-wrap:wrap;gap:22px}.plain b{font-size:42px;font-weight:700;padding:14px 30px;background:var(--ink);color:var(--bg);border-radius:14px}`,
    stage: `<section class="plain"><h1>${escape(scene.heading)}</h1><i></i><div>${items.map((item, n) => `<b class="p${n}">${escape(item)}</b>`).join('')}</div></section>`,
    animation: `tl.from('.plain h1', { y: 60, opacity: 0, duration: 0.7, ease: 'power3.out' }, 0.1)
tl.from('.plain i', { scaleX: 0, duration: 0.8, ease: 'power3.inOut', transformOrigin: 'left' }, 0.5)
${items.map((_, n) => `tl.from('.p${n}', { y: 50, scale: 0.8, opacity: 0, duration: 0.6, ease: 'back.out' }, ${(1.2 + n * step).toFixed(2)})`).join('\n')}`,
  }
}
