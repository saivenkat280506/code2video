import type { Language, Voiceover, Word } from './types.ts'
function durationOf(bytes: Uint8Array): number {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (
    bytes.length < 12 ||
    String.fromCharCode(...bytes.slice(0, 4)) !== 'RIFF' ||
    String.fromCharCode(...bytes.slice(8, 12)) !== 'WAVE'
  )
    throw new Error('Sarvam returned an invalid WAV file.')
  let offset = 12,
    byteRate = 0,
    dataSize = 0
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.slice(offset, offset + 4))
    const size = v.getUint32(offset + 4, true)
    const start = offset + 8
    if (id === 'fmt ' && size >= 12 && start + 12 <= bytes.length) byteRate = v.getUint32(start + 8, true)
    if (id === 'data') {
      dataSize = size === 0 || size === 0xffffffff ? bytes.length - start : Math.min(size, bytes.length - start)
    }
    const next = start + size + (size % 2)
    if (size === 0xffffffff || next <= offset) break
    offset = next
  }
  if (!byteRate || dataSize < 0) throw new Error('Sarvam returned an invalid WAV file.')
  return dataSize / byteRate
}
function splitWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean)
}
function spread(words: string[], duration: number): Word[] {
  const total = words.reduce((n, w) => n + Math.max(1, w.length), 0)
  let cursor = 0
  return words.map((text) => {
    const start = cursor
    cursor += (duration * Math.max(1, text.length)) / total
    return { text, start, end: cursor }
  })
}
function mapWords(script: string, recognized: Word[], duration: number): Word[] {
  const own = splitWords(script)
  if (!own.length) return []
  if (!recognized.length) return spread(own, duration)
  const lo = Math.max(0, Math.min(...recognized.map((w) => Number(w.start) || 0))),
    hi = Math.min(duration, Math.max(...recognized.map((w) => Number(w.end) || 0)))
  if (own.length === recognized.length)
    return own.map((text, i) => ({
      text,
      start: Math.max(0, Math.min(duration, recognized[i].start)),
      end: Math.max(0, Math.min(duration, recognized[i].end)),
    }))
  return spread(own, Math.max(0, hi - lo)).map((w) => ({ ...w, start: w.start + lo, end: w.end + lo }))
}
export async function voiceover(
  input: { text: string; language: Language },
  sarvam: { speak: (x: any) => Promise<{ audios: string[] }>; words: (x: any) => Promise<Word[]> },
): Promise<Voiceover> {
  const result = await sarvam.speak(input)
  const audio = result.audios?.[0]
  if (!audio) throw new Error('Sarvam returned no audio.')
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0))
  } catch {
    throw new Error('Sarvam returned invalid audio.')
  }
  const duration = durationOf(bytes)
  let recognized: Word[] = []
  try {
    recognized = await sarvam.words({ wav: new Blob([bytes], { type: 'audio/wav' }), language: input.language })
  } catch {
    recognized = []
  }
  const words = mapWords(input.text, Array.isArray(recognized) ? recognized : [], duration)
  let previous = 0
  for (const w of words) {
    w.start = Math.max(previous, Math.min(duration, Number(w.start) || 0))
    w.end = Math.max(w.start, Math.min(duration, Number(w.end) || 0))
    previous = w.end
  }
  return { audio, duration, words }
}
export { durationOf as wavDuration, mapWords as mapCaptionWords }
