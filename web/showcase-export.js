/** Makes the video in the browser, one frame after another by its time, not by watching the screen. */
import { mp4, webm } from '/mux.js'

export const FPS = 30
const RATE = 48000
export const SIZES = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] }
export const NO_SOUND = 'This browser cannot put sound into a video file. Open this page in a recent Chrome or Edge to save the ad. It still plays here.'
export const UNSUPPORTED = 'This browser cannot make video files. Try a recent Chrome or Edge. "Save picture" still works.'

/** MP4 where the browser can make it, else WebM. The sound is silence, which the file format here expects. */
const KINDS = [
  { type: 'mp4', pack: mp4, video: ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'].map((codec) => ({ codec, avc: { format: 'avc' } })), audio: { codec: 'mp4a.40.2', bitrate: 64_000 }, delay: () => 2112 },
  { type: 'webm', pack: webm, video: [{ codec: 'vp09.00.40.08' }], audio: { codec: 'opus', bitrate: 32_000 }, delay: (head) => head[10] | (head[11] << 8) },
]

/** `heard`: the film has a voice, so its sound gets the bits that a voice needs. */
export async function pickKind(width, height, heard = false, seconds = 15) {
  // An ad is sent on WhatsApp, which takes files of up to 16 MB.
  const bits = heard ? (14e6 * 8) / seconds - 128_000 : 8_000_000
  if (!globalThis.VideoEncoder || !globalThis.AudioEncoder) return
  const works = async (encoder, config) => (await encoder.isConfigSupported(config).catch(() => undefined))?.supported
  for (const kind of KINDS) {
    const audio = { ...kind.audio, ...(heard ? { bitrate: kind.type === 'mp4' ? 128_000 : 96_000 } : {}), sampleRate: RATE, numberOfChannels: 1 }
    if (!(await works(AudioEncoder, audio))) continue
    for (const each of kind.video) {
      const video = { ...each, width, height, framerate: FPS, bitrate: Math.round(Math.min(8_000_000, bits)) }
      if (await works(VideoEncoder, video)) return { ...kind, video, audio }
    }
  }
}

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
      try {
        check()
        machine.encode(input, options)
      } finally {
        input.close()
      }
      while (machine.encodeQueueSize > 4 && !failure) await new Promise((resolve) => machine.addEventListener('dequeue', resolve, { once: true }))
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

/** Lets the page breathe. A timer would be slowed to once a second in a background tab. */
const breathe = () =>
  new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })

/**
 * `drawAt(t)` puts the picture of that moment on `canvas`. `sound` is one channel of samples at 48 kHz; without it the film is silent.
 * The sound and the pictures end together, on a whole picture.
 */
export async function makeVideo({ canvas, seconds, drawAt, signal, progress, sound }) {
  const { width, height } = canvas
  const kind = await pickKind(width, height, !!sound, seconds)
  if (!kind) throw new Error(sound ? NO_SOUND : UNSUPPORTED)
  const video = encoder(VideoEncoder, kind.video), audio = encoder(AudioEncoder, kind.audio)
  const total = Math.ceil(seconds * FPS - 1e-6)
  seconds = total / FPS
  try {
    for (let at = 0; at < seconds * RATE; at += RATE) {
      const data = new Float32Array(Math.min(RATE, Math.round(seconds * RATE) - at))
      if (sound) data.set(sound.subarray(at, at + data.length))
      await audio.add(new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfChannels: 1, numberOfFrames: data.length, timestamp: Math.round((at / RATE) * 1e6), data }))
    }
    for (let n = 0; n < total; n++) {
      signal.throwIfAborted()
      drawAt(n / FPS)
      const frame = new VideoFrame(canvas, { timestamp: Math.round((n / FPS) * 1e6), duration: Math.round(1e6 / FPS) })
      await video.add(frame, { keyFrame: n % (FPS * 2) === 0 })
      progress((n + 1) / total)
      // Lets the page show the progress and hear the Cancel button.
      await breathe()
    }
    const [seen, heard] = await Promise.all([video.finish(), audio.finish()])
    signal.throwIfAborted()
    const file = kind.pack({
      fps: FPS,
      video: { ...seen, width, height },
      audio: { ...heard, rate: RATE, channels: 1, delay: kind.delay(heard.description), seconds },
    })
    return { blob: new Blob([file], { type: `video/${kind.type}` }), type: kind.type }
  } finally {
    video.close()
    audio.close()
  }
}
