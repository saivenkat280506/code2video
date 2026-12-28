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

/** The picture for a phone held upright: the title above the video, and large captions under it. */
export const PHONE = {
  width: 1080,
  height: 1920,
  margin: 70,
  title: { top: 150, bottom: 400 },
  // 16:9 from edge to edge. The height is rounded up to a whole pixel.
  picture: { x: 0, y: 450, width: 1080, height: 608 },
  caption: { top: 1120, bottom: 1660 },
  address: 1800,
}

/** On a phone the presenter stands on the top edge of the picture, at the right, beside the title. */
export const PHONE_PRESENTER = { x: PHONE.width - 30 - 300, y: PHONE.picture.y - 300, size: 300 }

/** The colours of the studio around a presenter. Old films have no art direction, so they get plain dark ones. */
export const studioLook = (look) => (look.style ? look : { bg: '#101418', ink: '#ffffff', accent: '#ffb000', soft: '#2b3440', pop: '#e4572e' })

/**
 * The largest size from `from` down to `least` at which the words stay within `count` rows and `height`, and no word
 * sticks out at the sides. `measure(text, size)` gives a width. Answers { size, line, rows }, and `least` if none fits.
 */
export function fit(words, { room, from, least, leading, count = Infinity, height = Infinity }, measure) {
  for (let size = from; ; size = Math.max(least, size - 2)) {
    const rows = wrap(words, room, (text) => measure(text, size))
    const line = size * leading
    if (size <= least || (rows.length <= count && rows.length * line <= height && rows.every((row) => row.width <= room))) return { size, line, rows }
  }
}

/**
 * Where the title goes on a phone: in the middle of its zone, on three rows at the most. `beside` is the presenter's
 * square: then the title has only the room left of it, may get smaller, and is centred there.
 */
export function phoneTitle(title, measure, beside) {
  const { width, margin, title: zone } = PHONE
  const height = zone.bottom - zone.top
  const room = beside ? beside.x - 20 - margin : width - 2 * margin
  const set = fit(title.split(/\s+/).filter(Boolean), { room, from: 104, least: beside ? 28 : 40, leading: 1.2, count: 3, height }, measure)
  return { ...set, top: zone.top + (height - set.rows.length * set.line) / 2, centre: margin + room / 2 }
}

/**
 * Where the captions of one moment go on a phone. The first stays large, and shrinks only for a word wider than the
 * picture. The second takes the room that is left under it. `measure(text, size, which)` is told which of the two it is.
 */
export function phoneCaptions(words, other, measure) {
  const { width, margin, caption } = PHONE
  const room = width - 2 * margin,
    leading = 1.3
  const first = { ...fit(words, { room, from: 76, least: 30, leading }, (text, size) => measure(text, size, 0)), top: caption.top }
  if (!other) return { first }
  const top = first.top + first.rows.length * first.line + 36
  // Under 30 only when a whole scene's text is shown and would otherwise run into the address.
  let second = fit(other.split(/\s+/), { room, from: 46, least: 30, leading, height: caption.bottom - top }, (text, size) => measure(text, size, 1))
  if (second.rows.length * second.line > caption.bottom - top)
    second = fit(other.split(/\s+/), { room, from: 28, least: 22, leading, height: PHONE.address - 50 - top }, (text, size) => measure(text, size, 1))
  return { first, second: { ...second, top } }
}

/** How long one scene takes to replace another, in seconds, and how it does so in each art direction. */
export const TURN = 0.5
const percent = (n) => `${(n * 100).toFixed(2)}%`
export const TURNS = {
  paper: (p) => ({ clipPath: `inset(${percent(1 - p)} 0 0 0)` }),
  poster: (p) => ({ clipPath: `polygon(0 0, ${percent(p * 1.3)} 0, ${percent(p * 1.3 - 0.3)} 100%, 0 100%)` }),
  blueprint: (p) => ({ clipPath: `inset(0 ${percent(1 - p)} 0 0)` }),
  glow: (p) => ({ opacity: p }),
  folk: (p) => ({ clipPath: `circle(${percent(p * 0.8)} at 50% 46%)` }),
  science: (p) => ({ opacity: p }),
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
