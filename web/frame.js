/** What a moment of a video looks like, worked out without a page: which scene, how it comes in, which words. Keep in step with draw() in app.js. */

/** The scene at `t`, how far it is into it, and the scene it is still coming in over. */
export function momentAt(scenes, t, turn) {
  const index = Math.max(0, scenes.findLastIndex((scene) => scene.start <= t))
  const local = t - scenes[index].start
  return { index, local, before: index && local < turn ? index - 1 : undefined, part: 1 - (1 - Math.min(1, local / turn)) ** 3 }
}

/** The caption line at a moment of a scene, and which of its words is being said. */
export function captionAt(lines, local) {
  const line = lines.findLast((words) => words[0].start <= local + 0.05) ?? lines[0]
  return line && { words: line.map((word) => word.text), said: line.findLastIndex((word) => word.start <= local) }
}

/** Words onto lines no wider than `room`: [[{ text, x, index }]] and each line's width. */
export function wrap(words, room, measure) {
  const rows = []
  let from = 0
  const width = (a, b) => measure(words.slice(a, b).join(' '))
  for (let i = 1; i <= words.length; i++)
    if (i === words.length || width(from, i + 1) > room) {
      const start = from
      rows.push({
        width: width(start, i),
        words: words.slice(start, i).map((text, n) => ({ text, index: start + n, x: n ? measure(`${words.slice(start, start + n).join(' ')} `) : 0 })),
      })
      from = i
    }
  return rows
}

/** The CSS of a scene change as something a canvas can clip to: { alpha }, { points } or { circle: [x, y, radius] }. */
export function cut({ clipPath, opacity }, width, height) {
  if (!clipPath) return { alpha: Number(opacity ?? 1) }
  const n = clipPath.match(/-?[\d.]+/g).map((value) => Number(value) / 100)
  if (clipPath.startsWith('circle')) return { circle: [n[1] * width, n[2] * height, (n[0] * Math.hypot(width, height)) / Math.SQRT2] }
  if (clipPath.startsWith('inset')) {
    const [top, right, bottom, left] = [n[0] * height, width - n[1] * width, height - n[2] * height, n[3] * width]
    return { points: [[left, top], [right, top], [right, bottom], [left, bottom]] }
  }
  return { points: Array.from({ length: n.length / 2 }, (_, i) => [n[i * 2] * width, n[i * 2 + 1] * height]) }
}

/** A file name every system accepts, with the title's own letters. */
export function fileName(title, language, type) {
  const name = [...title.replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+/, '')].slice(0, 80).join('').replace(/[\s.]+$/, '')
  return `${name || 'Code2Video'} (${language}).${type}`
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * The page of a scene as a picture the browser can draw. Answers a function from its body to an address.
 * An SVG used as an image runs no scripts and loads nothing, so the scene's code still cannot reach out.
 * The outer elements are pinned, because a scene may style every svg it has.
 */
export function pictures(styles, lang, width, height) {
  const pin = `all:initial!important;display:block!important;width:${width}px!important;height:${height}px!important`
  const head = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" style="${pin}"><foreignObject style="${pin}"><html xmlns="http://www.w3.org/1999/xhtml" lang="${escape(lang)}">${styles.map((css) => `<style>${escape(css)}</style>`).join('')}`,
  )
  const tail = encodeURIComponent('</html></foreignObject></svg>')
  return (body) => `data:image/svg+xml;charset=utf-8,${head}${encodeURIComponent(body.toWellFormed())}${tail}`
}
