import { sceneDocument } from './scene.js'
import { LANGUAGES, fontCss } from './languages.js'
import { pictureTime } from './versions.js'
import { PHONE, PHONE_PRESENTER, captionAt, cut, fileName, momentAt, phoneCaptions, phoneTitle, pictures, wrap } from './frame.js'
import { secondLine } from './words.js'
import { patience } from './patience.js'
import { filterOf, poseAt } from './feel.js'
import { mp4, webm } from './mux.js'
import { STUDIO } from './avatar.js'
import { backdrop, paintPresenter } from './presenter.js'

/**
 * Makes a video file in the viewer's own browser, one picture after another and not in real time. Scenes run in
 * sandboxed frames of their own, exactly as in the player, and each frame describes its picture as text (picture.js).
 */

/** The size a scene is drawn and moved in. The file may have another, see SHAPES. */
const WIDTH = 1280,
  HEIGHT = 720,
  FPS = 30,
  RATE = 48000
const UNSUPPORTED = 'Download works in Chrome and Edge for now.'

/** The first is what WhatsApp and phones play. The second is for browsers that may not make it. */
const KINDS = [
  {
    type: 'mp4',
    pack: mp4,
    encode: (codec) => ({ codec, avc: { format: 'avc' } }),
    audio: { codec: 'mp4a.40.2', bitrate: 128_000 },
    // Samples the encoder puts before the sound, measured in Chrome on a Mac. Another system may differ by a few hundredths of a second.
    delay: () => 2112,
  },
  {
    type: 'webm',
    pack: webm,
    encode: (codec) => ({ codec }),
    audio: { codec: 'opus', bitrate: 96_000 },
    // An OpusHead says it itself.
    delay: (head) => head[10] | (head[11] << 8),
  },
]

/** The files that can be made. `picture` is the place of the video in each. A tall file needs a higher H.264 level. */
const SHAPES = {
  wide: {
    width: WIDTH,
    height: HEIGHT,
    picture: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
    codecs: { mp4: ['avc1.64001f', 'avc1.4d001f', 'avc1.42001f'], webm: ['vp09.00.31.08'] },
    most: 3_500_000,
  },
  phone: {
    width: PHONE.width,
    height: PHONE.height,
    picture: PHONE.picture,
    codecs: { mp4: ['avc1.640028', 'avc1.4d0028', 'avc1.420028'], webm: ['vp09.00.40.08'] },
    most: 5_000_000,
  },
}

/** WhatsApp takes videos of up to 16 MB, so a long one gets fewer bits for each second. */
const bitrate = (seconds, most) => Math.round(Math.min(most, (14e6 * 8) / seconds - 128_000))

async function pickKind(seconds, shape) {
  // Other engines draw this kind of picture differently or not at all, so only the one this was tested on is let through.
  if (!navigator.userAgentData?.brands.some(({ brand }) => brand === 'Chromium') || !globalThis.VideoEncoder || !globalThis.AudioEncoder) return
  const works = async (encoder, config) => (await encoder.isConfigSupported(config).catch(() => undefined))?.supported
  for (const kind of KINDS) {
    const audio = { ...kind.audio, sampleRate: RATE, numberOfChannels: 1 }
    if (!(await works(AudioEncoder, audio))) continue
    for (const codec of shape.codecs[kind.type]) {
      const video = { ...kind.encode(codec), width: shape.width, height: shape.height, framerate: FPS, bitrate: bitrate(seconds, shape.most) }
      if (await works(VideoEncoder, video)) return { ...kind, video, audio }
    }
  }
}

// ---------- One scene's pictures ----------

function answer(frame, type, signal, id) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      rest()
      removeEventListener('message', hear)
      signal.removeEventListener('abort', abort)
    }
    const hear = ({ source, data }) => {
      if (source !== frame.contentWindow || !data?.code2video || data.type !== type || data.id !== id) return
      stop()
      resolve(data)
    }
    const abort = () => {
      stop()
      reject(signal.reason)
    }
    const rest = patience(20_000, () => {
      stop()
      reject(new Error('A scene did not answer. Please try again.'))
    })
    addEventListener('message', hear)
    signal.addEventListener('abort', abort)
  })
}

const TOO_BIG = 'A scene is too large to download.'

/** Opens a scene out of sight. Answers a function that draws any moment of it. */
export async function openScene(film, index, room, script, fonts, signal) {
  const { board, symbols } = film,
    { code, pictureLength } = film.scenes[index]
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.tabIndex = -1
  frame.srcdoc = sceneDocument(code, board.look, script, { scene: board.scenes[index], language: board.language, symbols, fonts, length: pictureLength, index })
  const ready = answer(frame, 'ready', signal)
  room.append(frame)
  await ready
  const ask = (message, type) => {
    const reply = answer(frame, type, signal, message.id)
    frame.contentWindow.postMessage(message, '*')
    return reply
  }
  const { styles, lang } = await ask({ type: 'styles', id: 0 }, 'styles')
  // The code in the frame was written by a model, so what it sends back has a size limit. The fonts are most of it.
  if (!Array.isArray(styles) || styles.length > 20 || styles.join('').length > 12e6) throw new Error(TOO_BIG)
  const address = pictures(styles.map(String), String(lang).slice(0, 20), WIDTH, HEIGHT)
  let count = 0
  return {
    async at(t) {
      frame.contentWindow.postMessage({ type: 'seek', t }, '*')
      const { body } = await ask({ type: 'picture', id: ++count }, 'picture')
      if (typeof body !== 'string' || body.length > 3e6) throw new Error(TOO_BIG)
      const image = new Image()
      let rest
      const stop = () => image.onerror()
      try {
        await new Promise((resolve, reject) => {
          image.onload = resolve
          image.onerror = () => reject(signal.aborted ? signal.reason : new Error('A scene could not be turned into a picture.'))
          rest = patience(15_000, stop)
          signal.addEventListener('abort', stop)
          image.src = address(body)
        })
      } finally {
        rest()
        signal.removeEventListener('abort', stop)
      }
      return image
    },
    close: () => frame.remove(),
  }
}

// ---------- Drawing ----------

/** Draws `image` over what is there, as far as the scene change has come. */
function comeIn(pen, image, style) {
  const { alpha = 1, points, circle } = cut(style, WIDTH, HEIGHT)
  pen.save()
  pen.globalAlpha = alpha
  if (points || circle) {
    pen.beginPath()
    if (circle) pen.arc(...circle, 0, 2 * Math.PI)
    else for (const point of points) pen.lineTo(...point)
    pen.clip()
  }
  pen.drawImage(image, 0, 0)
  pen.restore()
}

/** Moves, dims and colours the picture with the voice, as pose() does in app.js. */
function drawPicture(pen, picture, pose) {
  if (!pose) return pen.drawImage(picture, 0, 0, WIDTH, HEIGHT)
  pen.save()
  pen.filter = filterOf(pose)
  pen.translate(WIDTH / 2 + pose.x, HEIGHT / 2 + pose.y)
  pen.rotate((pose.tilt * Math.PI) / 180)
  pen.scale(1 + pose.zoom, 1 + pose.zoom)
  pen.drawImage(picture, -WIDTH / 2, -HEIGHT / 2, WIDTH, HEIGHT)
  pen.restore()
}

/** The letters of the page, in the language of the text, so that its marks are shaped right. */
function letters(pen, weight, size, lang) {
  pen.font = `${weight} ${size}px ${getComputedStyle(document.getElementById('caption')).fontFamily}`
  if ('lang' in pen) pen.lang = lang
}

/** The sizes of #caption in style.css, on a screen 1280 wide. */
const EM = WIDTH * 0.031
/** One caption in its dark box, standing on `bottom`. Answers the top of the box. */
function drawBox(pen, words, { em, weight, lang, colour, said }, bottom) {
  letters(pen, weight, em, lang)
  const line = em * 1.35
  const rows = wrap(words, WIDTH * 0.92 - em * 1.4, (text) => pen.measureText(text).width)
  const width = Math.max(...rows.map((row) => row.width)) + em * 1.4,
    height = rows.length * line + em * 0.5
  const top = bottom - height
  pen.fillStyle = 'rgb(8 16 30 / 0.86)'
  pen.beginPath()
  pen.roundRect((WIDTH - width) / 2, top, width, height, em * 0.4)
  pen.fill()
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText('x')
  rows.forEach((row, i) => {
    const y = top + em * 0.25 + i * line + (line - up - down) / 2 + up
    for (const { text, x, index } of row.words) {
      pen.fillStyle = index === said ? '#ffb000' : colour
      pen.fillText(text, (WIDTH - row.width) / 2 + x, y)
    }
  })
  return top
}

/** The captions of the wide picture, as #caption in style.css: a second language stands under the first. On the studio's desk they stand lower. */
function drawCaption(pen, caption, { lang, other }, size = 1, desk = false) {
  if (!caption) return
  pen.save()
  // From the middle of its lower edge, like transform-origin in style.css.
  const stand = HEIGHT * (1 - (desk ? 0.012 : 0.032))
  pen.translate(WIDTH / 2, stand)
  pen.scale(size, size)
  pen.translate(-WIDTH / 2, -stand)
  let bottom = stand
  if (other?.text) {
    const em = EM * 0.74
    bottom = drawBox(pen, other.text.split(/\s+/), { em, weight: 550, lang: other.lang, colour: '#ffe2b0' }, bottom) - em * 0.3
  }
  drawBox(pen, caption.words, { em: EM, weight: 650, lang, colour: '#fff', said: caption.said }, bottom)
  pen.restore()
}

// ---------- The picture for phones ----------

/** Draws the rows of a text in the middle of the width, or around `centre`. */
function drawRows(pen, { rows, size, line, top, centre = PHONE.width / 2 }) {
  rows.forEach((row, i) => {
    for (const { text, x } of row.words) pen.fillText(text, centre - row.width / 2 + x, top + i * line + (line - size) / 2 + size * 0.8)
  })
}

/** Everything around the video on a phone. Answers a function that draws it for one moment. */
function phonePage(pen, board, lang, beside) {
  const look = board.look.style ? board.look : { bg: '#101418', ink: '#fff' }
  const measure = (weight, of) => (text, size) => (letters(pen, weight, size, of), pen.measureText(text).width)
  const title = phoneTitle(board.title, measure(800, lang), beside)
  return (caption, other) => {
    pen.fillStyle = look.bg
    pen.fillRect(0, 0, PHONE.width, PHONE.height)
    pen.fillStyle = look.ink
    letters(pen, 800, title.size, lang)
    drawRows(pen, title)
    pen.save()
    pen.globalAlpha = 0.6
    letters(pen, 500, 34, 'en')
    pen.textAlign = 'center'
    pen.fillText('code2video-inky.vercel.app', PHONE.width / 2, PHONE.address)
    pen.restore()
    if (!caption) return
    const set = phoneCaptions(caption.words, other?.text, (text, size, which) => measure(which ? 550 : 750, which ? other.lang : lang)(text, size))
    drawSaid(pen, set.first, caption.said, look, lang)
    if (!set.second) return
    pen.save()
    pen.globalAlpha = 0.8
    pen.fillStyle = look.ink
    letters(pen, 550, set.second.size, other.lang)
    drawRows(pen, set.second)
    pen.restore()
  }
}

/** The first caption on a phone. The word being said is written in the background's colour on a box of ink. */
function drawSaid(pen, { rows, size, line, top }, said, look, lang) {
  letters(pen, 750, size, lang)
  const space = pen.measureText(' ').width
  rows.forEach((row, i) => {
    const y = top + i * line + (line - size) / 2 + size * 0.8,
      left = (PHONE.width - row.width) / 2
    const word = row.words.find(({ index }) => index === said)
    if (word) {
      // The box holds all of the word and its marks above and below, or they would be bg on bg.
      const own = pen.measureText(word.text),
        all = pen.measureText(row.words.map(({ text }) => text).join(' '))
      const side = space * 0.45,
        before = Math.max(side, own.actualBoundingBoxLeft + 2),
        after = Math.max(side, own.actualBoundingBoxRight - own.width + 2)
      const up = Math.max(size * 0.8, all.actualBoundingBoxAscent) + 6,
        down = Math.max(size * 0.22, all.actualBoundingBoxDescent) + 6
      pen.fillStyle = look.ink
      pen.beginPath()
      pen.roundRect(left + word.x - before, y - up, own.width + before + after, up + down, size * 0.18)
      pen.fill()
    }
    for (const { text, x, index } of row.words) {
      pen.fillStyle = index === said ? look.bg : look.ink
      pen.fillText(text, left + x, y)
    }
  })
}

// ---------- The file ----------

/** An encoder that keeps what it makes. Its errors come up at the next step. */
function encoder(Kind, config) {
  const made = { chunks: [] }
  let failure
  const machine = new Kind({
    output(chunk, about) {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      made.chunks.push({ data, key: chunk.type === 'key', time: chunk.timestamp / 1e6 })
      const { description, colorSpace } = about?.decoderConfig ?? {}
      if (description) made.description ??= new Uint8Array(description.buffer ?? description, description.byteOffset ?? 0, description.byteLength)
      if (colorSpace) made.colour ??= colorSpace
    },
    error(error) {
      failure = error
    },
  })
  machine.configure(config)
  const check = () => {
    if (failure) throw failure
  }
  return {
    async add(input, options) {
      check()
      try {
        machine.encode(input, options)
      } finally {
        input.close()
      }
      while (machine.encodeQueueSize > 6 && !failure) await new Promise((resolve) => machine.addEventListener('dequeue', resolve, { once: true }))
    },
    async finish() {
      check()
      await machine.flush()
      check()
      return made
    },
    close: () => machine.state !== 'closed' && machine.close(),
  }
}

/** The narration as one channel, exactly as long as the pictures. */
async function voice(film, seconds) {
  const context = new OfflineAudioContext(1, Math.round(seconds * RATE), RATE)
  const source = context.createBufferSource()
  source.buffer = await context.decodeAudioData(await (await film.sound()).arrayBuffer())
  source.connect(context.destination)
  source.start()
  return (await context.startRendering()).getChannelData(0)
}

async function make(film, kind, shape, { script, loadFont, turn }, signal, progress) {
  const total = Math.ceil(film.length * FPS)
  const samples = await voice(film, total / FPS)
  const fonts = film.board.look.style ? await fontCss(film.board.language, loadFont) : ''
  const { lang } = LANGUAGES[film.board.language]
  const canvas = Object.assign(document.createElement('canvas'), { width: shape.width, height: shape.height })
  const pen = canvas.getContext('2d', { alpha: false })
  const who = film.presenter
  const phone = shape === SHAPES.phone
  // Beside a presenter the wide picture is smaller, in the top right corner.
  const { x, y, width, height } = who && !phone ? STUDIO.picture : shape.picture
  const studio = who && !phone ? backdrop(film.board.look, shape.width, shape.height) : undefined
  // The picture is put together here first, so that a pose moves all of it at once.
  const whole = Object.assign(document.createElement('canvas'), { width, height })
  const brush = whole.getContext('2d', { alpha: false })
  // Scenes are drawn in their own units, straight at the size of the file, so they stay sharp.
  brush.scale(width / WIDTH, height / HEIGHT)
  const otherLang = film.second && LANGUAGES[film.second.language].lang
  const said = [film.board.title, ...film.scenes.flatMap(({ lines }) => lines.flat().map((word) => word.text)), ...(film.second?.narrations ?? [])].join(' ')
  const family = getComputedStyle(document.getElementById('caption')).fontFamily
  // The text of both languages, so that the letters of both are here before the first picture.
  await Promise.all([550, 650, 750, 800].map((weight) => document.fonts.load(`${weight} 40px ${family}`, said).catch(() => {})))
  const page = phone ? phonePage(pen, film.board, lang, who && PHONE_PRESENTER) : undefined

  const room = Object.assign(document.createElement('div'), { id: 'download-room', inert: true })
  document.body.append(room)
  const video = encoder(VideoEncoder, kind.video),
    audio = encoder(AudioEncoder, kind.audio)
  let shown, before
  try {
    for (let at = 0; at < samples.length; at += RATE) {
      const data = samples.slice(at, at + RATE)
      await audio.add(new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfChannels: 1, numberOfFrames: data.length, timestamp: Math.round((at / RATE) * 1e6), data }))
    }
    for (let n = 0; n < total; n++) {
      signal.throwIfAborted()
      const moment = momentAt(film.scenes, Math.min(n / FPS, film.length - 0.01), turn)
      const scene = film.scenes[moment.index]
      if (shown?.index !== moment.index) {
        // The last picture of a scene stays the same while the next one comes in over it.
        before = shown && (await shown.at(film.scenes[shown.index].pictureLength))
        shown?.close()
        shown = undefined
        shown = { index: moment.index, ...(await openScene(film, moment.index, room, script, fonts, signal)) }
      }
      const image = await shown.at(pictureTime(scene, moment.local))
      if (moment.before === undefined) brush.drawImage(image, 0, 0)
      else {
        brush.drawImage(before, 0, 0)
        comeIn(brush, image, film.turn(moment.part))
      }
      const pose = film.feel && poseAt(film.feel, scene.start + moment.local)
      const caption = captionAt(scene.lines, moment.local)
      const other = film.second && { lang: otherLang, text: secondLine(scene.narration, scene.words, film.second.narrations[moment.index], moment.local) }
      page?.(caption, other)
      pen.save()
      pen.beginPath()
      // A pose that zooms or tilts must not run over the captions of a phone.
      pen.rect(x, y, width, height)
      pen.clip()
      pen.translate(x, y)
      pen.scale(width / WIDTH, height / HEIGHT)
      drawPicture(pen, whole, pose)
      pen.restore()
      if (studio) pen.drawImage(studio, 0, 0)
      if (who) paintPresenter(pen, who, scene.start + moment.local, page ? PHONE_PRESENTER : STUDIO.avatar)
      if (!page) drawCaption(pen, caption, { lang, other }, pose?.caption, !!who)
      const picture = new VideoFrame(canvas, { timestamp: Math.round((n / FPS) * 1e6), duration: Math.round(1e6 / FPS) })
      await video.add(picture, { keyFrame: n % (FPS * 2) === 0 })
      progress((n + 1) / total)
    }
    const [seen, heard] = await Promise.all([video.finish(), audio.finish()])
    signal.throwIfAborted()
    const file = kind.pack({
      fps: FPS,
      video: { ...seen, width: shape.width, height: shape.height },
      audio: { ...heard, rate: RATE, channels: 1, delay: kind.delay(heard.description), seconds: total / FPS },
    })
    return new Blob([file], { type: `video/${kind.type}` })
  } finally {
    video.close()
    audio.close()
    room.remove()
  }
}

// ---------- The button ----------

/**
 * `current` answers the video on the screen, or undefined; `stageScript` and `loadFont` are the player's own.
 * Answers what the player calls when another video is on the screen.
 */
export function setupDownload({ title, current, stageScript, loadFont, turn }) {
  const element = (tag, props, ...children) => {
    const el = Object.assign(document.createElement(tag), props)
    el.append(...children)
    return el
  }
  document.head.append(element('link', { rel: 'stylesheet', href: new URL('download.css', import.meta.url).href }))
  const start = element('button', { type: 'button', id: 'download-start', textContent: 'Download video' }),
    share = element('span', { id: 'download-progress' }),
    phone = element('button', { type: 'button', id: 'download-phone', textContent: 'Video for phones' }),
    cancel = element('button', { type: 'button', id: 'download-cancel', textContent: 'Cancel' }),
    note = element('p', { id: 'download-status', role: 'status' })
  const box = element('div', { id: 'download', lang: 'en', hidden: true }, start, phone, share, cancel, note)
  title.after(box)

  let job
  const show = () => {
    box.hidden = !current() && !job
    start.hidden = phone.hidden = !!job
    share.hidden = cancel.hidden = !job
  }
  cancel.onclick = () => job?.abort()
  const save = async (button, shape) => {
    const now = current()
    if (!now || job) return
    // A copy, because the player may go on to another language or scene while the file is being made.
    const film = {
      ...now,
      scenes: now.scenes.map(({ code, start, length, pictureLength, lines, words }, i) => ({ code, start, length, pictureLength, lines, words, narration: now.board.scenes[i].narration })),
      second: now.second && { language: now.second.language, narrations: [...now.second.narrations] },
    }
    const phones = shape === SHAPES.phone
    const mine = (job = new AbortController()),
      { signal } = mine
    // Another video on the page ends this one. Not AbortSignal.any, which older browsers lack.
    film.signal.addEventListener('abort', () => mine.abort(), { signal })
    const { name } = LANGUAGES[film.board.language]
    const say = (part) => {
      share.textContent = `Making the ${name} video${phones ? ' for phones' : ''}: ${Math.floor(part * 100)}%`
    }
    note.textContent = ''
    say(0)
    show()
    cancel.focus()
    try {
      // The mouth may still be being measured.
      if (film.presenter) film.presenter = { ...film.presenter, track: await film.presenter.track }
      signal.throwIfAborted()
      const kind = await pickKind(film.length, shape)
      if (!kind) throw new Error(UNSUPPORTED)
      const playerScript = typeof stageScript === 'function' ? await stageScript() : await stageScript
      const script = `${playerScript}\n${await pictureScript()}`
      const blob = await make(film, kind, shape, { script, loadFont, turn }, signal, say)
      const link = element('a', { href: URL.createObjectURL(blob), download: fileName(film.board.title, phones ? `${name}, phone` : name, kind.type) })
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      note.textContent = `Saved ${link.download}`
    } catch (error) {
      if (!signal.aborted) {
        console.error(error)
        note.textContent = error.name === 'SecurityError' ? UNSUPPORTED : error.message
      }
    } finally {
      job = undefined
      show()
      // Cancel has just been hidden, and may still count as focused.
      if ([null, document.body, cancel].includes(document.activeElement)) button.focus({ preventScroll: true })
    }
  }
  start.onclick = () => save(start, SHAPES.wide)
  phone.onclick = () => save(phone, SHAPES.phone)
  show()
  return () => {
    if (!job) note.textContent = ''
    show()
  }
}

export async function pictureScript() {
  const response = await fetch(new URL('picture.js', import.meta.url))
  if (!response.ok) throw new Error('The download could not start. Check your connection and try again.')
  return response.text()
}
