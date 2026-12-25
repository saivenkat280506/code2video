/** Joins the scenes' WAV files into one, so a phone needs a single tap to play the whole video. */

function read(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
    view = new DataView(bytes.buffer)
  let format,
    at = 12
  while (at + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(at, at + 4)),
      size = view.getUint32(at + 4, true)
    if (id === 'fmt ')
      format = {
        channels: view.getUint16(at + 10, true),
        rate: view.getUint32(at + 12, true),
        bits: view.getUint16(at + 22, true),
      }
    // Streamed files leave the size empty; the sound then runs to the end of the file.
    if (id === 'data')
      return { ...format, pcm: bytes.subarray(at + 8, size === 0 || at + 8 + size > bytes.length ? bytes.length : at + 8 + size) }
    at += 8 + size + (size % 2)
  }
  throw new Error('The narration could not be read.')
}

/** Each part is padded to its scene's length, in seconds. */
export function join(parts) {
  const clips = parts.map((part) => ({ ...read(part.audio), length: part.length }))
  const { channels, rate, bits } = clips[0]
  if (clips.some((c) => c.rate !== rate || c.channels !== channels || c.bits !== bits))
    throw new Error('The narration clips do not match.')
  const frame = (channels * bits) / 8
  const sizes = clips.map((c) => Math.round(c.length * rate) * frame)
  const total = sizes.reduce((a, b) => a + b, 0)
  const out = new Uint8Array(44 + total),
    view = new DataView(out.buffer)
  const text = (at, s) =>
    [...s].forEach((c, i) => {
      out[at + i] = c.charCodeAt(0)
    })
  text(0, 'RIFF')
  view.setUint32(4, 36 + total, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * frame, true)
  view.setUint16(32, frame, true)
  view.setUint16(34, bits, true)
  text(36, 'data')
  view.setUint32(40, total, true)
  let at = 44
  clips.forEach((c, i) => {
    out.set(c.pcm.subarray(0, sizes[i]), at)
    at += sizes[i]
  })
  return new Blob([out], { type: 'audio/wav' })
}
