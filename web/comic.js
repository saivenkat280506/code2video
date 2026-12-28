import { LANGUAGES, fontCss } from './languages.js'
import { fileName, wrap } from './frame.js'

/** One page of A4 with a picture of every scene and its words, made in the viewer's own browser, to print or to send. */

/** A4 at 300 dots an inch. */
const WIDTH = 2480,
  HEIGHT = 3508,
  EDGE = 130,
  TOP = 380,
  BOTTOM = 3340,
  GAP = 70
const UNSUPPORTED = 'The comic page works in Chrome and Edge for now.'

/** Where each picture goes and the place for its words, on the left and on the right in turn. */
export function panelRows(count) {
  const room = Math.floor((BOTTOM - TOP - GAP * (count - 1)) / count)
  const width = Math.min(1240, Math.floor((room * 16) / 9))
  const height = Math.round((width * 9) / 16)
  const beside = WIDTH - 2 * EDGE - width - GAP
  return Array.from({ length: count }, (_, i) => {
    const left = i % 2 === 0
    return {
      x: left ? EDGE : WIDTH - EDGE - width,
      y: TOP + i * (room + GAP) + Math.round((room - height) / 2),
      width,
      height,
      text: { x: left ? EDGE + width + GAP : EDGE, width: beside },
    }
  })
}

/** Rows of a text in one size: { rows, line, size, height }. */
function set(pen, { text, lang, family, weight }, size, room) {
  pen.font = `${weight} ${size}px ${family}`
  if ('lang' in pen) pen.lang = lang
  const rows = wrap(text.split(/\s+/), room, (word) => pen.measureText(word).width)
  return { rows, size, line: size * 1.42, height: rows.length * size * 1.42 }
}
function write(pen, { lang, family, weight, colour }, { rows, size, line }, x, y) {
  pen.font = `${weight} ${size}px ${family}`
  if ('lang' in pen) pen.lang = lang
  pen.fillStyle = colour
  rows.forEach((row, i) => {
    for (const word of row.words) pen.fillText(word.text, x + word.x, y + i * line + size * 1.05)
  })
}

/** Draws the page. `pictures` are images of the scenes; `second` has the words of another language, or is left out. */
async function drawPage({ board, second }, pictures) {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT })
  const pen = canvas.getContext('2d', { alpha: false })
  const family = getComputedStyle(document.getElementById('caption')).fontFamily
  const { lang } = LANGUAGES[board.language]
  const style = (language, weight, colour) => ({ lang: LANGUAGES[language].lang, family, weight, colour })
  const all = [board.title, ...board.scenes.map((s) => s.narration), ...(second?.narrations ?? [])].join(' ')
  await Promise.all([500, 700].map((weight) => document.fonts.load(`${weight} 60px ${family}`, all).catch(() => {})))
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, WIDTH, HEIGHT)

  // The largest size at which the title stays on two rows.
  const title = { text: board.title, ...style(board.language, 700, '#161616') }
  let size = 130
  let set1 = set(pen, title, size, WIDTH - 2 * EDGE)
  while (size > 60 && set1.rows.length > (size > 100 ? 1 : 2)) set1 = set(pen, title, (size -= 6), WIDTH - 2 * EDGE)
  write(pen, title, set1, EDGE, 110 + Math.max(0, (220 - set1.height) / 2))

  for (const [i, row] of panelRows(board.scenes.length).entries()) {
    pen.save()
    pen.beginPath()
    pen.roundRect(row.x, row.y, row.width, row.height, 36)
    pen.clip()
    pen.drawImage(pictures[i], row.x, row.y, row.width, row.height)
    pen.restore()
    // The number of the scene, on the corner of its picture.
    pen.fillStyle = '#161616'
    pen.beginPath()
    pen.arc(row.x + 12, row.y + 12, 48, 0, 2 * Math.PI)
    pen.fill()
    pen.fillStyle = '#fff'
    pen.font = `700 56px ${family}`
    pen.textAlign = 'center'
    pen.fillText(String(i + 1), row.x + 12, row.y + 32)
    pen.textAlign = 'left'

    const own = { text: board.scenes[i].narration, ...style(board.language, 500, '#161616') }
    const other = second && { text: second.narrations[i], ...style(second.language, 500, '#8a4a12') }
    let big = 72
    let a, b
    do {
      a = set(pen, own, big, row.text.width)
      b = other && set(pen, other, Math.round(big * 0.78), row.text.width)
      big -= 3
    } while (big > 30 && a.height + (b ? b.height + 36 : 0) > row.height)
    const y = row.y + Math.max(0, (row.height - a.height - (b ? b.height + 36 : 0)) / 2)
    write(pen, own, a, row.text.x, y)
    if (b) write(pen, other, b, row.text.x, y + a.height + 36)
  }
  const foot = { text: 'Made with Code2Video · code2video-inky.vercel.app · Written by AI, so check facts before you rely on them.', lang: 'en', family, weight: 500, colour: '#6b6b6b' }
  write(pen, foot, set(pen, foot, 38, WIDTH - 2 * EDGE), EDGE, 3390)
  return canvas
}

/**
 * `current` answers the video on the screen, as for the download, with `second` when there are second captions.
 * Answers { update, open }.
 */
export function setupComic({ current, stageScript, loadFont }) {
  const $ = (id) => document.getElementById(id)
  const box = $('comic'),
    make = $('comic-make'),
    say = $('comic-status'),
    done = $('comic-done'),
    picture = $('comic-picture'),
    paper = $('comic-print')
  let job, url, name
  const clear = () => {
    job?.abort()
    job = undefined
    if (url) URL.revokeObjectURL(url)
    url = undefined
    picture.removeAttribute('src')
    paper.removeAttribute('src')
    done.hidden = true
    make.disabled = false
    make.textContent = 'Make the comic page'
    say.textContent = ''
  }
  let shown
  /** The page belongs to one language of one video, with or without a second one. */
  const update = () => {
    const now = current()
    box.hidden = !now
    const key = now && [now.board, now.second?.language]
    if (shown?.[0] === key?.[0] && shown?.[1] === key?.[1]) return
    shown = key
    clear()
  }
  async function open() {
    const now = current()
    if (!now || job) return
    clear()
    const mine = (job = new AbortController()),
      { signal } = mine
    now.signal.addEventListener('abort', () => mine.abort(), { signal })
    make.disabled = true
    const { board } = now
    const room = Object.assign(document.createElement('div'), { id: 'download-room', inert: true })
    try {
      if (!navigator.userAgentData?.brands.some(({ brand }) => brand === 'Chromium')) throw new Error(UNSUPPORTED)
      const { openScene, pictureScript } = await import('./download.js')
      const script = `${await stageScript()}\n${await pictureScript()}`
      const fonts = board.look.style ? await fontCss(board.language, loadFont) : ''
      signal.throwIfAborted()
      document.body.append(room)
      const pictures = []
      for (const [i, scene] of now.scenes.entries()) {
        say.textContent = `Drawing picture ${i + 1} of ${now.scenes.length}`
        const open = await openScene(now, i, room, script, fonts, signal)
        // Late in the scene, when everything that belongs in the picture has arrived.
        pictures.push(await open.at(scene.pictureLength * 0.82))
        open.close()
      }
      const canvas = await drawPage(now, pictures)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
      signal.throwIfAborted()
      if (!blob) throw new Error('The page could not be drawn. Try again.')
      url = URL.createObjectURL(blob)
      name = fileName(board.title, `${LANGUAGES[board.language].name}${now.second ? ` and ${LANGUAGES[now.second.language].name}` : ''} comic`, 'jpg')
      picture.src = paper.src = url
      picture.lang = LANGUAGES[board.language].lang
      picture.alt = `${board.title}. ${board.scenes.map(({ narration }, i) => `${i + 1}. ${narration}`).join(' ')}`
      await picture.decode()
      signal.throwIfAborted()
      done.hidden = false
      make.textContent = 'Make it again'
      say.textContent = 'Ready.'
    } catch (error) {
      if (!signal.aborted) {
        console.error(error)
        say.textContent = error.name === 'SecurityError' ? UNSUPPORTED : error.message
      }
    } finally {
      room.remove()
      if (job === mine) {
        job = undefined
        make.disabled = false
      }
    }
  }
  make.onclick = open
  $('comic-save').onclick = () => {
    if (url) Object.assign(document.createElement('a'), { href: url, download: name }).click()
  }
  $('comic-page').onclick = () => {
    if (!url) return
    document.documentElement.dataset.print = 'comic'
    window.print()
  }
  addEventListener('afterprint', () => {
    if (document.documentElement.dataset.print === 'comic') delete document.documentElement.dataset.print
  })
  update()
  return { update, open }
}
