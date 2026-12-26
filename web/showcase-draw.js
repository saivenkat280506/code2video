/** One picture of the film: the studio, then the words over it. Preview, saved picture and video all come from here. */

const SERIF = "'Newsreader Variable', Anek, Georgia, serif"
const SANS = "'Figtree Variable', Anek, system-ui, sans-serif"

export const fontsFor = (words) =>
  Promise.all([`500 40px ${SERIF}`, `500 40px ${SANS}`, `600 40px ${SANS}`].map((font) => document.fonts.load(font, words).catch(() => {})))

/** Lines of words that fit `width`. A very long line is made smaller instead of cut. */
function rows(pen, text, width) {
  const out = []
  for (const word of text.split(' ')) {
    const next = out.length ? `${out.at(-1)} ${word}` : word
    if (out.length && pen.measureText(next).width <= width) out[out.length - 1] = next
    else out.push(word)
  }
  return out
}

/** Sets the font, smaller if need be, and answers the lines. */
function fitted(pen, text, weight, size, family, width, most) {
  for (;;) {
    pen.font = `${weight} ${size}px ${family}`
    const lines = rows(pen, text, width)
    if ((lines.length <= most && lines.every((line) => pen.measureText(line).width <= width)) || size < 14) return { lines, size }
    size *= 0.92
  }
}

export function draw(pen, stage, frame, words) {
  const anchor = stage.render(frame)
  const { width, height } = pen.canvas
  pen.drawImage(stage.canvas, 0, 0, width, height)
  const unit = Math.min(width, height) / 100
  const ink = words.dark ? '#f8f5ef' : '#1a1714'
  pen.save()
  pen.fillStyle = pen.strokeStyle = ink
  pen.textAlign = 'center'
  pen.textBaseline = 'alphabetic'

  if (frame.title > 0.001) {
    pen.globalAlpha = frame.title
    let y = height * (height > width ? frame.top ?? 0.1 : 0.035) + (1 - frame.title) * unit
    if (words.title) {
      const { lines, size } = fitted(pen, words.title, 500, unit * 8.4, SERIF, width * 0.88, 2)
      for (const line of lines) pen.fillText(line, width / 2, (y += size * 1.12))
    }
    if (words.line) {
      pen.globalAlpha = frame.title * 0.78
      const { lines, size } = fitted(pen, words.line, 500, unit * 3.4, SANS, width * 0.84, 2)
      y += unit * 1.2
      for (const line of lines) pen.fillText(line, width / 2, (y += size * 1.45))
    }
  }

  const point = words.points[frame.shown]
  if (words.labels && anchor && point && frame.label > 0.001) {
    const show = frame.label
    // The words go to the side with more room, and up or down away from the middle.
    const side = frame.side ?? (anchor.x < width * 0.47 ? -1 : 1)
    const tall = height > width
    const endX = width / 2 + side * width * (tall ? 0.06 : 0.25)
    const endY = tall ? (frame.side ? Math.max(height * 0.17, Math.min(height * 0.27, anchor.y - height * 0.08)) : height * 0.27) : Math.max(height * 0.2, Math.min(height * 0.8, anchor.y - height * 0.2))
    const { lines, size } = fitted(pen, point.label, 600, unit * 3.8, SANS, width * (tall ? 0.38 : 0.21), 2)
    const long = Math.max(...lines.map((line) => pen.measureText(line).width))
    const elbow = endX - side * unit * 2
    // A wider line of the other shade lies under the fine one, so it shows on dark and light parts alike.
    const paper = words.dark ? '#0b0d10' : '#ffffff'
    const reach = Math.min(1, show * 1.4)
    const line = () => {
      pen.beginPath()
      pen.moveTo(anchor.x, anchor.y)
      pen.lineTo(anchor.x + (elbow - anchor.x) * reach, anchor.y + (endY - anchor.y) * reach)
      if (reach === 1) pen.lineTo(endX + side * long, endY)
      pen.stroke()
    }
    const ring = (radius) => {
      pen.beginPath()
      pen.arc(anchor.x, anchor.y, radius, 0, Math.PI * 2)
    }
    pen.globalAlpha = show * 0.85
    pen.strokeStyle = paper
    pen.lineWidth = unit * 0.55
    line()
    pen.globalAlpha = show
    pen.strokeStyle = ink
    pen.lineWidth = Math.max(1, unit * 0.16)
    line()
    ring(unit * 0.85)
    pen.fillStyle = paper
    pen.fill()
    pen.lineWidth = unit * 0.34
    pen.stroke()
    ring(unit * (1.5 + (1 - show) * 3))
    pen.strokeStyle = paper
    pen.stroke()
    pen.fillStyle = pen.strokeStyle = ink
    pen.textAlign = side > 0 ? 'left' : 'right'
    // A soft plate under the words, so they can be read over the product.
    const pad = unit * 1.3, high = lines.length * size * 1.25 + pad
    pen.globalAlpha = show * (words.dark ? 0.55 : 0.78)
    pen.fillStyle = words.dark ? '#0b0d10' : '#ffffff'
    pen.beginPath()
    pen.roundRect(side > 0 ? endX - pad : endX - long - pad, endY - high - unit * 0.3, long + pad * 2, high, unit)
    pen.fill()
    pen.globalAlpha = show
    pen.fillStyle = ink
    lines.forEach((line, i) => pen.fillText(line, endX, endY - unit * 1.4 - (lines.length - 1 - i) * size * 1.25))
  }
  pen.restore()
}

// ---------- Captions of an ad ----------

/** Where captions stand, as shares of the picture. In a tall one they stay above the buttons and words of a Reel. */
export const captionPlace = (width, height) => (height > width ? { size: 0.056, wide: 0.78, middle: 0.755 } : { size: 0.046, wide: height === width ? 0.84 : 0.62, middle: 0.895 })

/** Sets the caption's letters, and answers whether a text fits on one row. */
export function captionFits(pen, lang) {
  const { width, height } = pen.canvas, { size, wide } = captionPlace(width, height)
  pen.font = `600 ${size * Math.min(width, height)}px ${SANS}`
  if ('lang' in pen) pen.lang = lang
  return (text) => pen.measureText(text).width <= width * wide
}

/** One short line, with the word that is being spoken lit up. `caption` comes from captionOf in showcase-ad-spec.js. */
export function drawCaption(pen, caption, lang) {
  if (!caption || caption.show <= 0) return
  const { width, height } = pen.canvas, { size, wide, middle } = captionPlace(width, height)
  pen.save()
  captionFits(pen, lang)
  const em = size * Math.min(width, height), y = height * middle
  const long = pen.measureText(caption.words.join(' ')).width
  pen.globalAlpha = caption.show
  pen.translate(width / 2, y + (1 - caption.show) * em * 0.25)
  // Only a single very long word is wider than its row.
  const scale = Math.min(1, (width * wide) / long)
  pen.scale(scale, scale)
  pen.fillStyle = 'rgb(12 12 16 / 0.8)'
  pen.beginPath()
  pen.roundRect(-long / 2 - em * 0.6, -em * 0.9, long + em * 1.2, em * 1.8, em * 0.5)
  pen.fill()
  pen.textAlign = 'left'
  pen.textBaseline = 'alphabetic'
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText('x')
  caption.words.forEach((word, i) => {
    // Measured with the words before it, so that the row stays still while the light moves along it.
    const x = i ? pen.measureText(`${caption.words.slice(0, i).join(' ')} `).width : 0
    pen.fillStyle = i === caption.said ? '#ffb000' : i < caption.said ? '#ffffff' : 'rgb(255 255 255 / 0.72)'
    pen.fillText(word, x - long / 2, (up - down) / 2)
  })
  pen.restore()
}
