import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { AVATARS, drawAvatar, mouthTrack, poseOf } from '../web/avatar.js'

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

// ---------- The body ----------

const GESTURES = ['talk', 'beat', 'lead', 'show', 'finger', 'wide', 'wave', 'wag'] as const
const MOODS = [undefined, 'happy', 'sad', 'angry', 'fear', 'confused', 'whisper', 'shout']
type Pose = Record<string, any>

/** A canvas that only remembers where its lines go. Arms, hands and wings are lines, and everything else is a Path2D. */
function drawn(id: string, pose: Pose, size = 400) {
  const points: { x: number; y: number; reach: number }[] = []
  let line: [number, number][] = []
  let m = [1, 0, 0, 1, 0, 0]
  const kept: number[][] = []
  const by = ([g, h, i, j, k, l]: number[]) => {
    const [a, b, c, d, e, f] = m
    m = [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f]
  }
  const add = (x: number, y: number) => line.push([m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]])
  const known: Record<string, unknown> = {
    save: () => kept.push(m),
    restore: () => (m = kept.pop()!),
    transform: (...n: number[]) => by(n),
    translate: (x: number, y: number) => by([1, 0, 0, 1, x, y]),
    scale: (x: number, y: number) => by([x, 0, 0, y, 0, 0]),
    beginPath: () => (line = []),
    moveTo: add,
    lineTo: add,
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    stroke: (shape?: unknown) => !shape && points.push(...line.map(([x, y]) => ({ x, y, reach: (pen.lineWidth * m[0]) / 2 }))),
    globalAlpha: 1,
  }
  const pen: any = new Proxy(known, { get: (all, name: string) => all[name] ?? (() => {}) })
  drawAvatar(pen, id, pose, { x: 0, y: 0, size })
  return points
}
test.before(() => {
  ;(globalThis as any).Path2D = class {
    constructor() {
      return new Proxy(this, { get: () => () => {} })
    }
  }
})
test.after(() => {
  delete (globalThis as any).Path2D
})

test('no gesture leaves the square at its sides or its top, or covers the eyes and the mouth', () => {
  const gestures: Pose[] = [{}, { talk: 1, lead: 1 }, { wave: 1, wag: 1 }, { wave: 1, wag: -1 }]
  for (const big of ['none', 'show', 'finger', 'wide']) for (const lead of [-1, 1]) gestures.push({ talk: 1, beat: 1, lead, [big]: 1 })
  for (const { id } of AVATARS)
    for (const mood of MOODS)
      for (const gesture of gestures)
        for (const way of [-1, 1]) {
          const points = drawn(id, { open: 1, shape: 0, mood, sway: way, shift: way, breath: way, flick: way, ...gesture })
          const what = `${id} ${mood} ${JSON.stringify(gesture)}`
          assert.ok(points.length > 20, what)
          for (const { x, y, reach } of points) {
            assert.ok(Number.isFinite(x + y + reach), what)
            // Below the square is the desk: elbows may go there.
            if (y - reach < 400) assert.ok(x - reach >= -1 && x + reach <= 401 && y - reach >= 0, `${what} at ${x}, ${y}`)
            // The box around the eyes and the mouth.
            assert.ok(!(x + reach > 135 && x - reach < 280 && y - reach < 236), `${what} covers the face at ${x}, ${y}`)
          }
        }
})

test('the hands follow the voice, rest in silence and never jump', () => {
  const track = mouthTrack(syllables(0.2), RATE),
    long = { hop: track.hop, open: Array.from({ length: 20 }, () => track.open.slice(0, 80)).flat(), shape: [] }
  const poses: Pose[] = Array.from({ length: 60 * 45 }, (_, i) => poseOf(long, i / 60))
  for (const name of ['talk', 'beat', 'show', 'finger', 'wide']) assert.ok(poses.some((pose) => pose[name] > 0.5), name)
  for (const name of [...GESTURES, 'flick', 'shift', 'glance'])
    for (let i = 1; i < poses.length; i++) assert.ok(Math.abs(poses[i][name] - poses[i - 1][name]) < 0.35, `${name} at ${i / 60}`)
  // An open hand and a raised finger are not made at once.
  assert.ok(poses.every(({ show, finger, wide }) => [show, finger, wide].filter(Boolean).length <= 1))
  for (const pose of [poseOf(undefined, 2.2), poseOf(long, 60)] as Pose[]) for (const name of ['talk', 'beat', 'show', 'finger', 'wide', 'wave']) assert.equal(pose[name], 0)
})

test('a greeting waves for a little more than a second, and only when it is asked for', () => {
  const wave = (greet?: number, still = false) => (poseOf(undefined, 5, { greet, still }) as Pose).wave
  assert.equal(wave(), 0)
  assert.equal(wave(0), 0)
  assert.equal(wave(0.6), 1)
  assert.equal(wave(1.3), 0)
  assert.equal(wave(-1), 0)
  assert.ok(wave(1.28) < 0.05)
  assert.equal(wave(0.6, true), 0)
})

test('less motion has no gestures and no greeting', () => {
  const track = mouthTrack(syllables(0.2), RATE)
  for (let t = 0; t < 6; t += 0.05) {
    const pose: Pose = poseOf(track, t, { still: true, greet: t, mood: 'shout' })
    for (const name of [...GESTURES, 'flick', 'shift', 'sway']) assert.equal(pose[name], 0)
  }
  const arms = (t: number) => drawn('tara', { ...poseOf(track, t, { still: true }), blink: 0 })
  assert.deepEqual(arms(0.1), arms(1.3))
})

test('a feeling turns into the next one, and ends as the new one', () => {
  const at = (options: Pose) => drawn('kabir', poseOf(undefined, 0, options))
  const old = at({ mood: 'fear' }),
    next = at({ mood: 'sad' })
  assert.notDeepEqual(old, next)
  assert.deepEqual(at({ mood: 'sad', before: 'fear', since: 0 }), old)
  assert.deepEqual(at({ mood: 'sad', before: 'fear', since: 0.4 }), next)
  assert.deepEqual(at({ mood: 'sad', before: 'fear', since: 9 }), next)
  assert.deepEqual(at({ mood: 'sad', before: undefined, since: 0 }), at({}))
  // Halfway it is between them.
  const half = at({ mood: 'sad', before: 'fear', since: 0.2 })
  assert.ok(half.every(({ y }, i) => y >= Math.min(old[i].y, next[i].y) - 1e-6 && y <= Math.max(old[i].y, next[i].y) + 1e-6))
})

test('a call without the new options, and a pose made by hand, still give a whole presenter at rest', () => {
  for (const { id } of AVATARS) {
    const rest = drawn(id, { open: 0, shape: 0 })
    assert.ok(rest.length > 20)
    assert.deepEqual(rest, drawn(id, poseOf(undefined, 0, { still: true })))
  }
})

test('an unknown presenter name falls back to Tara instead of a property of Object', () => {
  for (const id of ['toString', 'constructor', '__proto__', 'hasOwnProperty', 'nobody']) {
    assert.deepEqual(drawn(id, { open: 0, shape: 0 }), drawn('tara', { open: 0, shape: 0 }), id)
  }
})
