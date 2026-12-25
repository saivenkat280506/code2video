import assert from 'node:assert/strict'
import test from 'node:test'
import { expressiveVoice } from '../src/expressive.ts'
import { feelOf, filterOf, measure, missed, poseAt, sentencesOf, transformOf } from '../web/feel.js'

const RATE = 24000
type Part = { seconds: number; hz: number; size: number }
/** A hum for each part. A pitch of 0 gives noise, as in a whisper. */
function hum(parts: Part[]) {
  let seed = 1
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  return Float32Array.from(parts.flatMap(({ seconds, hz, size }) =>
    Array.from({ length: seconds * RATE }, (_, i) => size * (hz ? Math.sin((2 * Math.PI * hz * i) / RATE) : noise()))))
}
function wav(samples: Float32Array) {
  const b = Buffer.alloc(44 + samples.length * 2)
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40)
  samples.forEach((s, i) => b.writeInt16LE(Math.round(s * 32767), 44 + i * 2))
  return b.toString('base64')
}
const words = [{ text: 'Sit', start: 0, end: 0.5 }, { text: 'down.', start: 0.5, end: 1 }, { text: 'Run', start: 1, end: 1.5 }, { text: 'now!', start: 1.5, end: 2 }]
const calm = { seconds: 1, hz: 200, size: 0.2 }
const flat = hum([calm, calm]),
  shouted = hum([calm, { seconds: 1, hz: 340, size: 0.6 }]),
  whispered = hum([calm, { seconds: 1, hz: 0, size: 0.05 }])
const shout = [{ mood: 'calm' as const }, { mood: 'shout' as const }],
  whisper = [{ mood: 'calm' as const }, { mood: 'whisper' as const }]

test('pitch and loudness are heard, and a whisper has no pitch', () => {
  const { pitch } = measure(shouted, RATE)
  assert.ok(Math.abs(pitch[10] - 200) < 10 && Math.abs(pitch[35] - 340) < 20)
  assert.ok(measure(whispered, RATE).pitch.slice(26, 48).filter(Boolean).length < 4)
})

test('moods belong to sentences, and nothing is guessed when the sentences do not match', () => {
  assert.deepEqual(sentencesOf(words, shout).map(({ start, end, mood }) => [start, end, mood]), [[0, 1, 'calm'], [1, 2, 'shout']])
  assert.deepEqual(sentencesOf(words, [{ mood: 'shout' }]), [])
})

test('only a shout or a whisper that does not sound like one is missed', () => {
  assert.equal(missed(flat, RATE, words, shout), 1)
  assert.equal(missed(shouted, RATE, words, shout), 0)
  assert.equal(missed(flat, RATE, words, whisper), 1)
  assert.equal(missed(whispered, RATE, words, whisper), 0)
  assert.equal(missed(flat, RATE, words, [{ mood: 'calm' }, { mood: 'happy' }]), 0)
})

test('the picture follows the mood, shows no edge, and is the same whenever a moment is asked for', () => {
  const feel = (samples: Float32Array, delivery: any) => feelOf(samples, RATE, [{ start: 0, words }], [delivery])
  const quiet = feel(whispered, whisper), loud = feel(shouted, shout)
  assert.equal(filterOf(poseAt(quiet, 0.6)), 'none')
  assert.ok(poseAt(quiet, 1.8).light < 0.7)
  assert.ok(poseAt(loud, 1.6).caption > 1.1)
  assert.deepEqual(poseAt(loud, 1.234), poseAt(loud, 1.234))
  for (const mood of ['happy', 'sad', 'angry', 'fear', 'confused', 'whisper', 'shout']) {
    const all = feel(shouted, [{ mood }, { mood }])
    for (let t = 0; t < 2; t += 0.03) {
      const { zoom, x, y, tilt } = poseAt(all, t), turn = (tilt * Math.PI) / 180
      // Each corner of the screen has to lie inside the picture.
      for (const [cx, cy] of [[-640, -360], [640, -360], [640, 360], [-640, 360]]) {
        const [dx, dy] = [cx - x, cy - y]
        assert.ok(Math.abs(dx * Math.cos(turn) + dy * Math.sin(turn)) <= 640 * (1 + zoom) + 1e-6, mood)
        assert.ok(Math.abs(dy * Math.cos(turn) - dx * Math.sin(turn)) <= 360 * (1 + zoom) + 1e-6, mood)
      }
    }
  }
  assert.match(transformOf(poseAt(loud, 1.5)), /^translate\([-\d.]+px,[-\d.]+px\) rotate\([-\d.]+deg\) scale\([\d.]+\) translate\(-640px,-360px\)$/)
  assert.equal(poseAt({ frames: [], sentences: [] }, 1).zoom, 0)
})

const line = { text: 'Sit down. Run now!', language: 'en-IN' as const, delivery: shout }
function studio(takes: (Float32Array | Error)[]) {
  const said: unknown[] = []
  return {
    said,
    async perform(x: unknown) {
      said.push(x)
      const take = takes.shift()!
      if (take instanceof Error) throw take
      return { audios: [wav(take)] }
    },
    async speak(): Promise<never> { throw new Error('The usual voice was not needed.') },
    words: async () => words.map((word) => ({ ...word })),
  }
}

test('a shout that is not a shout is recorded once more, and the better take stays', async () => {
  const better = studio([flat, shouted])
  const reply = await expressiveVoice(line, better)
  assert.deepEqual([better.said.length, reply.voice, reply.again, reply.audio === wav(shouted)], [2, 'expressive', true, true])
  const same = studio([flat, flat])
  const kept = await expressiveVoice(line, same)
  assert.deepEqual([same.said.length, kept.voice, 'again' in kept], [2, 'expressive', false])
  const good = studio([shouted])
  assert.equal('again' in (await expressiveVoice(line, good)), false)
  assert.equal(good.said.length, 1)
  const broken = studio([flat, new Error('busy')])
  assert.equal((await expressiveVoice(line, broken)).voice, 'expressive')
})
