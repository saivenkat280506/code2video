import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { AVATARS, mouthTrack, poseOf } from '../web/avatar.js'

const RATE = 16000
type Track = { hop: number; open: number[]; shape: number[] }
/** Syllables of 160 ms with 90 ms between them, and one second of silence at the end. */
function syllables(size: number, rate = RATE, hz = 180) {
  const out = new Float32Array(3 * rate)
  for (let i = 0; i < 2 * rate; i++) {
    const at = (i / rate) % 0.25
    if (at >= 0.16) continue
    const t = i / rate
    // A voice has many tones above its lowest one.
    for (let n = 1; n <= 8; n++) out[i] += (size / n) * Math.sin(2 * Math.PI * hz * n * t) * Math.sin((Math.PI * at) / 0.16)
  }
  return out
}
const between = ({ hop, open }: Track, from: number, to: number) => open.slice(Math.round(from / hop), Math.round(to / hop))
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length

test('the file stands alone and knows no chance and no clock', () => {
  const source = readFileSync(new URL('../web/avatar.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /^\s*import\b|\bimport\s*\(|^export .* from /m)
  assert.doesNotMatch(source, /Math\.random|\bDate\b|\bperformance\b/)
  assert.deepEqual(AVATARS.map(({ id }) => id), ['tara', 'kabir', 'gajju', 'mithu', 'bittu'])
})

test('silence, room noise and very short sound give a shut mouth and only real numbers', () => {
  let seed = 1
  const noise = Float32Array.from({ length: RATE }, () => (((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1) * 0.00005)
  for (const samples of [new Float32Array(0), new Float32Array(3), new Float32Array(RATE), noise]) {
    const { open, shape } = mouthTrack(samples, RATE)
    assert.ok(open.every((n) => n === 0))
    assert.ok(shape.every((n) => n === 0))
  }
  assert.ok([...mouthTrack(Float32Array.of(0.5, -0.5, 0.5), RATE).open].every(Number.isFinite))
})

test('the mouth opens on each syllable, closes between them and rests in the pause', () => {
  for (const rate of [16000, 24000, 48000]) {
    const track = mouthTrack(syllables(0.2, rate), rate)
    for (let s = 0; s < 8; s++) {
      assert.ok(Math.max(...between(track, s * 0.25, s * 0.25 + 0.16)) > 0.7, `syllable ${s} at ${rate}`)
      assert.ok(Math.min(...between(track, s * 0.25 + 0.16, s * 0.25 + 0.25)) < 0.2, `gap ${s} at ${rate}`)
    }
    assert.ok(between(track, 2.2, 3).every((n) => n === 0))
    assert.ok([...track.open, ...track.shape].every((n) => Number.isFinite(n) && n === Number(n.toFixed(2))))
    assert.ok(track.open.every((n) => n >= 0 && n <= 1) && track.shape.every((n) => n >= -1 && n <= 1))
  }
})

test('a quiet voice moves the lips nearly as much as a loud one, also in the same film', () => {
  const loud = mouthTrack(syllables(0.2), RATE),
    quiet = mouthTrack(syllables(0.02), RATE)
  assert.ok(Math.abs(mean(loud.open) - mean(quiet.open)) < 0.03)
  const both = new Float32Array(6 * RATE)
  both.set(syllables(0.2))
  both.set(syllables(0.03), 3 * RATE)
  assert.ok(Math.max(...between(mouthTrack(both, RATE), 4, 5)) > 0.6)
})

test('a bright sound makes the mouth wide and a dark one makes it round', () => {
  const tone = (hz: number) => (_: unknown, i: number) => 0.2 * Math.sin((2 * Math.PI * hz * i) / RATE)
  const track = mouthTrack(Float32Array.from([...Array.from({ length: RATE }, tone(400)), ...Array.from({ length: RATE }, tone(2400))]), RATE)
  assert.ok(mean(between(track, 1.2, 1.9)) > 0.5)
  assert.ok(track.shape[60] > track.shape[20] + 0.5)
})

test('the same moment gives the same pose, with a track, without one and outside the sound', () => {
  const track = mouthTrack(syllables(0.2), RATE)
  const once = poseOf(track, 1.08, { mood: 'happy' })
  poseOf(track, 0.2)
  assert.deepEqual(poseOf(track, 1.08, { mood: 'happy' }), once)
  assert.deepEqual(poseOf(JSON.parse(JSON.stringify(track)), 1.08, { mood: 'happy' }), once)
  assert.ok(once.open > 0.5 && once.mood === 'happy')
  for (const pose of [poseOf(undefined, 2), poseOf(track, 99), poseOf(track, -1), poseOf({ hop: 0.025, open: [], shape: [] }, 1)]) {
    assert.equal(pose.open, 0)
    assert.ok(Object.values(pose).every((n) => n === undefined || Number.isFinite(n)))
  }
})

test('less motion keeps the mouth and the blinks but not the sway', () => {
  const track = mouthTrack(syllables(0.2), RATE),
    times = Array.from({ length: 600 }, (_, i) => i / 30)
  const still = times.map((t) => poseOf(track, t, { still: true })),
    lively = times.map((t) => poseOf(track, t))
  assert.ok(still.every(({ sway, nod, breath, glance }) => !sway && !nod && !breath && !glance))
  assert.ok(lively.some(({ sway }) => Math.abs(sway) > 0.2) && lively.some(({ glance }) => glance === 1))
  assert.deepEqual(still.map(({ open, blink }) => [open, blink]), lively.map(({ open, blink }) => [open, blink]))
  assert.ok(still.some(({ blink }) => blink > 0.9))
  assert.equal(still[0].blink, 0)
})
