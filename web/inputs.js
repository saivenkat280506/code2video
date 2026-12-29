/** Speak your topic, start from a page, or narrate in your own voice. app.js loads this only on the real page. */

const PAGE_BYTES = 3 * 1024 * 1024
const TOPIC_MAX = 1500
const SENTENCE =
  'Every morning I like to learn one new thing. Today I am reading this sentence slowly and clearly, in my everyday voice, so that my videos can sound just like me when they explain an idea.'

/** The recording lives here, in this tab's memory, and nowhere else. */
let clip
let consent

export function currentVoice() {
  return clip && consent?.checked ? { audio: clip, mime: 'audio/wav', consent: true } : undefined
}

function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}

function base64(bytes) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/** Whatever the browser recorded, as mono 16-bit WAV of at most `seconds`. */
async function toWav(blob, rate, seconds) {
  const context = new AudioContext()
  let sound
  try {
    sound = await context.decodeAudioData(await blob.arrayBuffer())
  } finally {
    context.close()
  }
  const length = Math.min(Math.floor(sound.duration * rate), Math.floor((seconds - 0.05) * rate))
  const offline = new OfflineAudioContext(1, Math.max(1, length), rate)
  const source = offline.createBufferSource()
  source.buffer = sound
  source.connect(offline.destination)
  source.start()
  const samples = (await offline.startRendering()).getChannelData(0)
  const out = new Uint8Array(44 + samples.length * 2),
    view = new DataView(out.buffer)
  const text = (at, s) => [...s].forEach((c, i) => (out[at + i] = c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, out.length - 8, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  let peak = 0
  samples.forEach((s, i) => {
    peak = Math.max(peak, Math.abs(s))
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true)
  })
  return { audio: base64(out), seconds: samples.length / rate, silent: peak < 0.01 }
}

let recorder
/** Records until the button is pressed again or the time is up. One recording at a time. */
async function record(button, label, rate, seconds) {
  let stream
  // A second press while the browser is still asking must not start a second recording.
  button.disabled = true
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('unsupported')
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (error) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError')
      throw new Error('The microphone was not allowed. Allow it in your browser’s site settings and try again.')
    if (error.name === 'NotFoundError') throw new Error('No microphone was found.')
    throw new Error('This browser cannot record here.')
  }
  const chunks = []
  let timer, clock
  try {
    const own = (recorder = new MediaRecorder(stream))
    recorder.ondataavailable = (event) => chunks.push(event.data)
    const stopped = new Promise((resolve) => (recorder.onstop = resolve))
    const began = performance.now()
    const tick = () => (button.textContent = `Stop · ${Math.floor((performance.now() - began) / 1000)} of ${seconds} s`)
    own.start()
    button.disabled = false
    button.classList.add('recording')
    tick()
    clock = setInterval(tick, 250)
    timer = setTimeout(() => own.stop(), seconds * 1000)
    await stopped
  } finally {
    clearInterval(clock)
    clearTimeout(timer)
    stream.getTracks().forEach((track) => track.stop())
    recorder = undefined
    button.classList.remove('recording')
    button.textContent = label
  }
  const blob = new Blob(chunks, { type: chunks[0]?.type })
  if (!blob.size) throw new Error('Nothing was recorded. Try again.')
  return toWav(blob, rate, seconds)
}

/** Records a sentence and writes it down. `heard` is called between the two. */
export async function dictate(button, label, post, heard) {
  const sound = await record(button, label, 16000, 30)
  if (sound.silent || sound.seconds < 0.3) throw new Error('No speech was heard. Try again, closer to the microphone.')
  heard()
  const reply = await post('dictate', { audio: sound.audio, mime: 'audio/wav' }, new AbortController().signal)
  if (!reply.text) throw new Error('No speech was heard. Try again, closer to the microphone.')
  return reply
}
/** A second press on any record button ends the recording. Says whether there was one. */
export function stopRecording() {
  recorder?.stop()
  return !!recorder
}

/** Large photos are made smaller here; a PDF cannot be. */
async function pageFile(file) {
  if (!['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) throw new Error('Choose a JPG, PNG or PDF.')
  let blob = file
  if (file.type !== 'application/pdf') {
    const image = await createImageBitmap(file).catch(() => {
      throw new Error('This photo could not be opened.')
    })
    try {
      if (!image.width || !image.height) throw new Error('This photo could not be opened.')
      let side = 2400
      if (file.size > PAGE_BYTES || Math.max(image.width, image.height) > side)
        do {
          const scale = Math.min(1, side / Math.max(image.width, image.height))
          const canvas = element('canvas', { width: Math.round(image.width * scale), height: Math.round(image.height * scale) })
          const paint = canvas.getContext('2d')
          paint.fillStyle = '#fff'
          paint.fillRect(0, 0, canvas.width, canvas.height)
          paint.drawImage(image, 0, 0, canvas.width, canvas.height)
          blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
          if (!blob) throw new Error('This photo could not be opened.')
          side *= 0.75
        } while (blob.size > PAGE_BYTES)
    } finally {
      image.close()
    }
  }
  if (blob.size > PAGE_BYTES) throw new Error('This file is over 3 MB. Choose a smaller PDF, or a photo of the page.')
  return { file: base64(new Uint8Array(await blob.arrayBuffer())), mime: blob.type }
}

export function setupInputs({ form, topic, setLanguage, post }) {
  const sheet = element('link', { rel: 'stylesheet', href: new URL('inputs.css', import.meta.url).href })
  const button = (textContent, props = {}) => element('button', { type: 'button', textContent, ...props })
  const speak = button('Speak'),
    page = button('Use a page'),
    mine = button('My voice', { ariaExpanded: 'false' })
  const picker = element('input', { type: 'file', accept: 'image/jpeg,image/png,application/pdf', hidden: true })
  const note = element('p', { className: 'inputs-note', role: 'status' })
  const take = button('Record'),
    remove = button('Delete recording', { hidden: true })
  consent = element('input', { type: 'checkbox' })
  const heard = element('p', { className: 'inputs-note', role: 'status' })
  const panel = element(
    'div',
    { id: 'voice-panel', hidden: true },
    element('p', { textContent: 'Record 10 to 15 seconds. Read this aloud in a quiet room:' }),
    element('blockquote', { textContent: SENTENCE }),
    element('div', { className: 'inputs-row' }, take, remove),
    heard,
    element('label', {}, consent, element('span', { textContent: 'This is my own voice and I agree to use it for this video' })),
    element('p', {
      className: 'inputs-note',
      textContent:
        'The recording stays in this browser tab. It is sent to Sarvam with each scene to make the speech. No voice is created or saved on Sarvam or on our server.',
    }),
  )
  const box = element('div', { id: 'inputs' }, element('div', { className: 'inputs-row' }, speak, page, mine), picker, note, panel)
  // Added once styled, so nothing changes look in front of the viewer.
  sheet.onload = () => topic.after(box)
  document.head.append(sheet)

  const say = (where, text, bad = false) => {
    where.textContent = text
    where.classList.toggle('bad', bad)
  }
  const fill = (text) => {
    topic.value = text.slice(0, TOPIC_MAX)
    topic.dispatchEvent(new Event('input', { bubbles: true }))
    topic.focus()
  }
  const busy = (on, keep) => {
    for (const b of [speak, page, take]) b.disabled = on && b !== keep
  }

  speak.onclick = async () => {
    if (recorder) return recorder.stop()
    busy(true, speak)
    say(note, 'Say your topic, then press stop.')
    try {
      const reply = await dictate(speak, 'Speak', post, () => {
        speak.disabled = true
        say(note, 'Writing what you said')
      })
      fill(reply.text)
      if (reply.language) setLanguage(reply.language)
      say(note, 'Check the text, then create your video.')
    } catch (error) {
      say(note, error.message, true)
    } finally {
      busy(false)
    }
  }

  page.onclick = () => picker.click()
  picker.onchange = async () => {
    const chosen = picker.files[0]
    picker.value = ''
    if (!chosen) return
    busy(true)
    say(note, 'Reading the page with Sarvam Document AI, which keeps files for up to 8 days.')
    try {
      const signal = new AbortController().signal
      const language = new FormData(form).get('language')
      const { job } = await post('page', { ...(await pageFile(chosen)), language }, signal)
      for (let polls = 0; ; polls++) {
        if (polls === 50) throw new Error('The page took too long to read. Try again.')
        await new Promise((resolve) => setTimeout(resolve, 2500))
        const reply = await post('page', { job }, signal)
        if (reply.status !== 'done') continue
        fill(`Explain this page: ${reply.text}`)
        say(
          note,
          [
            reply.pages > 1 ? 'Only the first page was used.' : '',
            reply.trimmed ? 'The page is long, so the text was cut at the end of a sentence.' : '',
            'Check the text, then create your video.',
          ]
            .filter(Boolean)
            .join(' '),
        )
        break
      }
    } catch (error) {
      say(note, error.message, true)
    } finally {
      busy(false)
    }
  }

  const show = () => {
    const on = !!currentVoice()
    mine.textContent = on ? 'My voice: on' : 'My voice'
    mine.ariaPressed = String(on)
    remove.hidden = !clip
    if (clip) say(heard, on ? 'Your next video will use your voice.' : 'Recorded. Tick the box below to use it.')
    dispatchEvent(new CustomEvent('code2video:own-voice'))
  }
  mine.onclick = () => {
    panel.hidden = !panel.hidden
    mine.ariaExpanded = String(!panel.hidden)
  }
  consent.onchange = show
  // app.js listens first and has already taken the voice for this video.
  form.addEventListener('submit', () => {
    consent.checked = false
    show()
  })
  remove.onclick = () => {
    clip = undefined
    consent.checked = false
    take.textContent = 'Record'
    // The open video keeps the voice for its other languages, so it must forget it too.
    dispatchEvent(new CustomEvent('code2video:forget-voice'))
    say(heard, 'Recording deleted.')
    show()
  }
  take.onclick = async () => {
    if (recorder) return recorder.stop()
    busy(true, take)
    say(heard, '')
    try {
      const sound = await record(take, 'Record again', 24000, 15)
      if (sound.silent) throw new Error('We could not hear you. Check the microphone and record again.')
      if (sound.seconds < 10) throw new Error('That was under 10 seconds. Read the whole sentence slowly.')
      clip = sound.audio
      // Consent is for the recording and the video it was given for.
      consent.checked = false
      show()
    } catch (error) {
      say(heard, error.message, true)
      if (!clip) take.textContent = 'Record'
    } finally {
      busy(false)
    }
  }
}
