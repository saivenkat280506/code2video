/**
 * How the picture follows the voice. It measures the recording itself, so each language and each take moves the picture in its own way.
 * No page here: the player, the download, the server and the tests all use it.
 */

/** Seconds between two measurements. */
const HOP = 0.04
const WIDTH = 1280,
  HEIGHT = 720
const clamp = (n, low, high) => Math.min(high, Math.max(low, n))
const median = (list) => (list.length ? [...list].sort((a, b) => a - b)[list.length >> 1] : undefined)

/** Loudness in decibels and pitch in hertz (0 where no voice is heard, as in a whisper) for every HOP of mono samples. */
export function measure(samples, rate) {
  const step = Math.max(1, Math.round(rate / 8000))
  const low = new Float32Array(Math.floor(samples.length / step))
  for (let i = 0; i < low.length; i++) {
    let sum = 0
    for (let n = 0; n < step; n++) sum += samples[i * step + n]
    low[i] = sum / step
  }
  const speed = rate / step
  const size = Math.round(speed * HOP),
    shortest = Math.floor(speed / 560),
    longest = Math.ceil(speed / 75)
  const loud = [],
    pitch = []
  for (let from = 0; from + size <= low.length; from += size) {
    let power = 0
    for (let i = from; i < from + size; i++) power += low[i] ** 2
    const db = 10 * Math.log10(power / size + 1e-10)
    loud.push(db)
    if (db < -50 || from + size + longest > low.length) {
      pitch.push(0)
      continue
    }
    const match = []
    for (let lag = shortest; lag <= longest; lag++) {
      let same = 0,
        other = 0
      for (let i = from; i < from + size; i++) {
        same += low[i] * low[i + lag]
        other += low[i + lag] ** 2
      }
      match.push(same / Math.sqrt(power * other + 1e-12))
    }
    const best = Math.max(...match)
    // The first peak that is nearly the best one: a longer lag would be an octave too low.
    const at = match.findIndex((m, i) => m >= best * 0.92 && m >= (match[i - 1] ?? -1) && m >= (match[i + 1] ?? -1))
    pitch.push(best > 0.6 && at > 0 ? speed / (shortest + at) : 0)
  }
  return { loud, pitch }
}

/** The sentences of a scene with their moods and times. Empty when the words do not show where the sentences end. */
export function sentencesOf(words, delivery = []) {
  const out = []
  let start
  for (const word of words) {
    start ??= word.start
    if (!/[.!?।॥…]["'”’)»]*$/.test(word.text)) continue
    out.push({ start, end: word.end, mood: delivery[out.length]?.mood })
    start = undefined
  }
  return out.length === delivery.length ? out : []
}

const semitones = (a, b) => 12 * Math.log2(a / b)
const part = (list, { start, end }) => list.slice(Math.floor(start / HOP), Math.ceil(end / HOP))

/**
 * How many sentences do not sound the way they were meant to. Only a whisper and a shout are clear enough to judge:
 * a whisper has little voiced sound, and a shout stands above the other sentences of the same recording.
 */
export function missed(samples, rate, words, delivery) {
  const said = sentencesOf(words, delivery)
  if (!said.some(({ mood }) => mood === 'whisper' || mood === 'shout')) return 0
  const { loud, pitch } = measure(samples, rate)
  const rest = said.filter(({ mood }) => mood !== 'shout' && mood !== 'whisper')
  const voiced = (sentences) => sentences.flatMap((s) => part(pitch, s)).filter(Boolean)
  const level = (sentences) => median(sentences.flatMap((s) => part(loud, s)).filter((db) => db > -45))
  const usual = { pitch: median(voiced(rest)), loud: level(rest) }
  return said.filter((sentence) => {
    const sounding = part(loud, sentence).filter((db) => db > -45).length
    if (sounding < 5) return false
    if (sentence.mood === 'whisper') return voiced([sentence]).length / sounding > 0.66
    if (sentence.mood !== 'shout' || !usual.pitch) return false
    return semitones(median(voiced([sentence])) ?? usual.pitch, usual.pitch) < 3 && level([sentence]) - usual.loud < 3
  }).length
}

const STILL = { zoom: 0, x: 0, y: 0, tilt: 0, light: 1, colour: 1, caption: 1 }
/** What each mood does. `power` is how loud the voice is (0 to 1), `high` how far it is above or below its usual pitch (-1 to 1). */
const MOODS = {
  happy: ({ power, t }) => ({ zoom: 0.014 * power, y: -6 * power * Math.abs(Math.sin(t * 5)), colour: 1.12 }),
  sad: () => ({ zoom: 0.02, light: 0.86, colour: 0.5 }),
  angry: ({ power, shake }) => ({ zoom: 0.03, x: 3.5 * power * shake, light: 0.94, colour: 1.18, caption: 1 + 0.1 * power }),
  fear: ({ t }) => ({ zoom: 0.04, x: 1.6 * Math.sin(t * 23), light: 0.76, colour: 0.8 }),
  confused: ({ high, t }) => ({ tilt: 0.7 * high + 0.35 * Math.sin(t * 2.2) }),
  whisper: () => ({ zoom: 0.045, light: 0.66, colour: 0.75, caption: 0.88 }),
  shout: ({ power, shake }) => ({ zoom: 0.012 + 0.03 * power, x: 8 * power * shake, y: 3 * power * -shake, colour: 1.15, caption: 1 + 0.2 * power }),
}

/** Measures a finished narration once. `scenes` have { start, words }, `delivery` is one list of moods for each scene. */
export function feelOf(samples, rate, scenes, delivery) {
  const { loud, pitch } = measure(samples, rate)
  const sentences = scenes.flatMap(({ start, words }, i) =>
    sentencesOf(words, delivery[i]).map((s) => ({ ...s, start: s.start + start, end: s.end + start })),
  )
  const level = median(loud.filter((db) => db > -45)) ?? -20
  const usual = median(pitch.filter(Boolean)) ?? 200
  let power = 0,
    high = 0
  const frames = loud.map((db, i) => {
    // Quick to rise and slower to fall, so the picture does not flicker with every syllable.
    const now = db > -45 ? clamp(0.5 + (db - level) / 14, 0, 1) : 0
    power += (now - power) * (now > power ? 0.6 : 0.2)
    high += ((pitch[i] ? clamp(semitones(pitch[i], usual) / 9, -1, 1) : 0) - high) * 0.25
    return { power, high }
  })
  return { frames, sentences }
}

/** The feeling that is being acted at a moment. */
export const moodAt = ({ sentences }, t) => sentences.findLast((s) => s.start <= t)?.mood

/** Seconds one mood takes to turn into the next. */
const TURN = 0.45

/** The pose of the picture at a moment of the voice. The same moment always gives the same pose, so seeking and the download agree. */
export function poseAt({ frames, sentences }, t) {
  if (!frames.length) return STILL
  const at = clamp(t / HOP, 0, frames.length - 1),
    a = frames[Math.floor(at)],
    b = frames[Math.ceil(at)],
    k = at % 1
  const sound = {
    t,
    power: a.power + (b.power - a.power) * k,
    high: a.high + (b.high - a.high) * k,
    shake: (Math.sin(t * 47) + Math.sin(t * 71 + 1)) / 2,
  }
  const mood = (i) => ({ ...STILL, ...MOODS[sentences[i]?.mood]?.(sound) })
  const i = sentences.findLastIndex((s) => s.start <= t)
  const now = mood(i),
    before = mood(i - 1)
  const p = i < 0 ? 1 : clamp((t - sentences[i].start) / TURN, 0, 1),
    ease = p * p * (3 - 2 * p)
  const pose = Object.fromEntries(Object.keys(STILL).map((key) => [key, before[key] + (now[key] - before[key]) * ease]))
  // Never so far that an edge of the picture shows.
  const turn = Math.abs((pose.tilt * Math.PI) / 180)
  pose.zoom = Math.max(
    pose.zoom,
    Math.cos(turn) + (WIDTH / HEIGHT) * Math.sin(turn) - 1 + (2 * Math.abs(pose.x)) / WIDTH + (2 * Math.abs(pose.y)) / HEIGHT,
  )
  return pose
}

const round = (n) => Number(n.toFixed(4))
/** A pose as CSS for the box of 1280 by 720 that holds the picture. A canvas takes the same filter. */
export const transformOf = ({ x, y, tilt, zoom }) =>
  `translate(${round(WIDTH / 2 + x)}px,${round(HEIGHT / 2 + y)}px) rotate(${round(tilt)}deg) scale(${round(1 + zoom)}) translate(${-WIDTH / 2}px,${-HEIGHT / 2}px)`
export const filterOf = ({ light, colour }) =>
  Math.abs(light - 1) < 0.004 && Math.abs(colour - 1) < 0.004 ? 'none' : `brightness(${round(light)}) saturate(${round(colour)})`
