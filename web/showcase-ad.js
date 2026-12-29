/** Makes an ad talk: asks for its words and voices, joins them into one sound, and opens the ads that are ready. */
import { guestHeaders } from '/guest.js'
import { LANGUAGES } from '/languages.js'
import { layOut, problemsInAd, timesOf, voiceStarts } from '/showcase-ad-spec.js'
import { join } from '/sound.js'

export const RATE = 48000
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function post(step, body) {
  let response
  try {
    response = await fetch(`/api/${step}`, { method: 'POST', headers: { 'content-type': 'application/json', ...guestHeaders() }, body: JSON.stringify(body) })
  } catch {
    throw new Error('The server could not be reached. Check your connection and try again.')
  }
  const reply = await response.json().catch(() => ({}))
  if (response.ok) return reply
  const error = reply.error ?? 'Something went wrong.'
  throw Object.assign(new Error(response.status >= 500 && !/try again|paused|not switched on/i.test(error) ? `${error} Wait a minute and try again.` : error), { status: response.status })
}

/** The words of an ad: { lines, ticket }. This is the step that counts as a video. */
export async function writeLines(showcase, language) {
  const { lines, ticket } = await post('showcase-ad', { showcase, language })
  if (!Array.isArray(lines) || !lines.length) throw new Error('The ad that came back could not be read. Try again.')
  return { lines, ticket }
}

/**
 * Speaks the lines, a few at a time. `voices` keeps what is done, so that a second try only asks for the rest.
 * `ticket` is missing on a copy of the site that runs on one's own computer.
 */
export async function speakLines({ lines, ticket, voices }, language, tell) {
  let next = 0, failed
  const report = () => tell(voices.filter(Boolean).length, lines.length)
  report()
  await Promise.all(Array.from({ length: 2 }, async () => {
    while (next < lines.length && !failed) {
      const i = next++
      if (voices[i]) continue
      for (let go = 0; !voices[i]; go++)
        try {
          const { audio, duration, words } = await post('voice', { text: lines[i].text, language, ...(ticket ? { ticket } : {}) })
          if (typeof audio !== 'string' || !(duration > 0) || !Array.isArray(words)) throw new Error('A line came back without its voice. Try again.')
          voices[i] = { audio, duration, words }
          report()
        } catch (error) {
          // A busy moment is waited out once, because the server gives that try back. Any other failure uses one of the two
          // tries that a line has, so the second is left for the button "Finish the voice".
          if (go || !(error.status >= 500 && /\((?:429|503)\)/.test(error.message))) {
            failed ??= error
            return
          }
          await sleep(2500)
        }
    }
  }))
  if (failed) throw failed
}

// ---------- Sound ----------

const decode = async (blob) => new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer())

/** Voices to one ad: { lines with their times, voice: samples at 48 kHz, exactly as long as the lines }. */
export async function assemble(lines, voices) {
  const laid = layOut(lines, voices), { starts, total } = timesOf(laid)
  const room = new OfflineAudioContext(1, Math.round(total * RATE), RATE)
  await Promise.all(voices.map(async ({ audio, duration }, i) => {
    // Rewritten first, because a streamed WAV file may not know its own length.
    const source = room.createBufferSource()
    source.buffer = await decode(join([{ audio, length: duration }]))
    source.connect(room.destination)
    source.start(starts[i] + voiceStarts(i))
  }))
  return { lines: laid, voice: (await room.startRendering()).getChannelData(0) }
}

/** Samples as a WAV file, 16 bits. */
export function wav(samples) {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const text = (at, s) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  out.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true)
  out.setUint16(22, 1, true)
  out.setUint32(24, RATE, true)
  out.setUint32(28, RATE * 2, true)
  out.setUint16(32, 2, true)
  out.setUint16(34, 16, true)
  text(36, 'data')
  out.setUint32(40, samples.length * 2, true)
  samples.forEach((v, i) => out.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true))
  return new Blob([out], { type: 'audio/wav' })
}

/** The voice, and under it, if asked for, a soft warm chord that steps back while somebody speaks. Made here, from plain waves. */
export async function soundtrack({ lines, voice }, music) {
  const buffer = new AudioBuffer({ length: voice.length, numberOfChannels: 1, sampleRate: RATE })
  if (!music) {
    buffer.copyToChannel(voice, 0)
    return buffer
  }
  const room = new OfflineAudioContext(1, voice.length, RATE), { said, total } = timesOf(lines)
  buffer.copyToChannel(voice, 0)
  const speaker = room.createBufferSource()
  speaker.buffer = buffer
  speaker.connect(room.destination)
  speaker.start()

  const level = room.createGain(), warm = room.createBiquadFilter()
  warm.type = 'lowpass'
  warm.frequency.value = 780
  warm.Q.value = 0.3
  warm.connect(level).connect(room.destination)
  const FULL = 0.16, UNDER = 0.05
  level.gain.setValueAtTime(0, 0)
  level.gain.linearRampToValueAtTime(FULL, Math.min(0.4, said[0].from * 0.8))
  let free = 0.4
  said.forEach(({ from, to }, i) => {
    const down = Math.max(free, from - 0.12)
    level.gain.setTargetAtTime(UNDER, down, 0.12)
    // Between two lines it barely rises, or it would pump.
    level.gain.setTargetAtTime(i === said.length - 1 ? FULL : UNDER * 1.5, Math.max(down, to + 0.05), 0.25)
    free = to + 0.05
  })
  const close = room.createGain()
  level.disconnect()
  level.connect(close).connect(room.destination)
  close.gain.setValueAtTime(1, Math.max(0, total - 0.8))
  close.gain.linearRampToValueAtTime(0, total)
  // D, B minor, G and A with an added ninth, four seconds each.
  const CHORDS = [[50, 57, 62, 66, 76], [47, 54, 62, 66, 73], [43, 55, 59, 62, 69], [45, 52, 61, 64, 71]]
  for (let bar = 0; bar * 4 < total; bar++)
    for (const [voiceOf, note] of CHORDS[bar % 4].entries())
      for (const off of [-4, 4]) {
        const wave = room.createOscillator(), swell = room.createGain(), from = bar * 4, to = from + 4
        wave.type = voiceOf ? 'triangle' : 'sine'
        wave.frequency.value = 440 * 2 ** ((note - 69) / 12)
        wave.detune.value = off
        swell.gain.setValueAtTime(0, from)
        swell.gain.linearRampToValueAtTime(voiceOf ? 0.12 : 0.22, from + (bar ? 1.2 : 0.3))
        swell.gain.setValueAtTime(voiceOf ? 0.12 : 0.22, to)
        swell.gain.linearRampToValueAtTime(0, to + 1.4)
        wave.connect(swell).connect(warm)
        wave.start(from)
        wave.stop(to + 1.5)
      }
  return room.startRendering()
}

/** Plays one sound, and is the clock of the film while it does. */
export function createSpeaker(ended) {
  let context, source, from = 0, began = 0, turn = 0
  return {
    /** Called inside a tap, before anything is waited for: later the browser would not allow it. */
    wake() {
      context ??= new AudioContext()
      if (context.state !== 'running') context.resume().catch(() => {})
    },
    get playing() {
      return !!source
    },
    /** Answers false where the browser still waits for a tap. */
    async play(buffer, at) {
      this.stop()
      this.wake()
      const mine = ++turn
      if (context.state !== 'running') await Promise.race([context.resume().catch(() => {}), sleep(400)])
      // Paused, or given something else to play, while it waited.
      if (mine !== turn) return true
      if (context.state !== 'running') return false
      const now = (source = context.createBufferSource())
      now.buffer = buffer
      now.connect(context.destination)
      now.onended = () => {
        if (source !== now) return
        source = undefined
        ended()
      }
      from = at
      began = context.currentTime + 0.03
      now.start(began, at)
      return true
    },
    stop() {
      turn++
      const old = source
      source = undefined
      old?.stop()
    },
    /** The moment of the sound that is heard now. Sound leaves the device a little after it is played. */
    time: () => from + Math.max(0, context.currentTime - began - (context.outputLatency || 0)),
  }
}

// ---------- Ready ads ----------

/** hi, hi-IN and, for Odia, od and or are all understood. Files are named with the short code of HTML, such as watch.hi.json. */
export const shortOf = (code) => LANGUAGES[code]?.lang
export const languageOf = (given) => Object.keys(LANGUAGES).find((code) => [code, code.split('-')[0], LANGUAGES[code].lang].includes(given))

let list
/** The list of ready ads: [{ id, showcase, languages }]. Without one the page only offers to make ads. */
export const readyAds = () => (list ??= fetch('/ads/index.json').then((r) => (r.ok ? r.json() : [])).then((all) => (Array.isArray(all) ? all : [])).catch(() => []))

export async function openReady(showcase, language, points) {
  const file = `/ads/${showcase}.${shortOf(language)}`
  const get = async (address) => {
    const response = await fetch(address).catch(() => undefined)
    if (!response?.ok) throw new Error('This ad could not be loaded. Check your connection and try again.')
    return response
  }
  const [ad, sound] = await Promise.all([get(`${file}.json`).then((r) => r.json()), get(`${file}.mp3`).then((r) => r.blob()).then(decode)])
  // MP3 comes in blocks, so a little silence may follow the end.
  const problems = problemsInAd(ad, { points })
  const total = problems.length ? 0 : timesOf(ad.lines).total
  if (!problems.length && Math.abs(sound.duration - total) > 0.12) problems.push(`the sound lasts ${sound.duration} s, not ${total} s`)
  if (problems.length) {
    console.error(file, problems)
    throw new Error('This ready ad is damaged. You can still write a new one.')
  }
  const voice = new Float32Array(Math.round(total * RATE))
  voice.set(sound.getChannelData(0).subarray(0, voice.length))
  return { lines: ad.lines, voice }
}
