/**
 * What a talking ad is, and how its time is counted. No page and no three.js here, so the film, the captions,
 * the ready ads, scripts/save-ad.mjs and the tests all count the same way.
 *
 * A line is { text, point, words, duration }:
 *   point     the index of the product's point it is about, or null
 *   duration  its whole share of the sound in seconds: the quiet before the voice, the voice, and the quiet after it
 *   words     [{ text, start, end }] in seconds from the start of that share
 * The sound of an ad is its lines one after another with nothing between them. So a line starts at the sum of the
 * durations before it, the sum of all durations is the length of the sound and of the film, and it is a whole number of pictures.
 */

export const AD_FPS = 30
/** Quiet before the first word, between two lines, and after the last word, in seconds. */
export const QUIET = { before: 0.5, between: 0.38, after: 1.1 }
const whole = (seconds) => Math.ceil(seconds * AD_FPS - 1e-6) / AD_FPS
const round = (n) => Math.round(n * 1e4) / 1e4

/** Lines from what /api/voice answered: `voices` are { duration, words } in the order of `lines`. */
export function layOut(lines, voices) {
  return lines.map(({ text, point }, i) => {
    const before = i ? 0 : QUIET.before
    const { words, duration } = voices[i]
    return {
      text, point,
      words: words.map((word) => ({ text: word.text, start: round(before + word.start), end: round(before + word.end) })),
      // The voice itself starts `before` seconds into its line.
      duration: round(whole(before + duration + (i === lines.length - 1 ? QUIET.after : QUIET.between))),
    }
  })
}
export const voiceStarts = (index) => (index ? 0 : QUIET.before)

/** When each line starts, when its voice is heard, and the length of it all. */
export function timesOf(lines) {
  let at = 0
  const starts = lines.map(({ duration }) => {
    const start = at
    at += duration
    return start
  })
  const said = lines.map(({ words }, i) => ({ from: starts[i] + (words[0]?.start ?? 0), to: starts[i] + (words.at(-1)?.end ?? lines[i].duration) }))
  return { starts, said, total: Math.round(at * AD_FPS) / AD_FPS }
}

/** What is wrong with a finished ad, in words. `points` is how many points the product has; `sound` the length of its sound, if known. */
export function problemsInAd(ad, { points, sound } = {}) {
  const lines = ad?.lines
  if (typeof ad?.language !== 'string') return ['language is missing.']
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 6) return ['lines must be a list of 1 to 6.']
  const problems = [], number = (v) => typeof v === 'number' && Number.isFinite(v)
  lines.forEach((line, i) => {
    const name = `line ${i + 1}`
    if (typeof line?.text !== 'string' || !line.text.trim()) problems.push(`${name} has no text.`)
    if (!(line?.point === null || (Number.isInteger(line?.point) && line.point >= 0 && line.point < (points ?? 6)))) problems.push(`${name} names a point that the product does not have.`)
    if (!number(line?.duration) || line.duration <= 0 || line.duration > 40) return problems.push(`${name} has no duration.`)
    if (!Array.isArray(line.words) || !line.words.length) return problems.push(`${name} has no words.`)
    let last = 0
    for (const word of line.words) {
      if (typeof word?.text !== 'string' || !number(word.start) || !number(word.end) || word.start < last - 1e-3 || word.end < word.start || word.end > line.duration + 1e-3) {
        problems.push(`${name}: the times of its words are not in order.`)
        break
      }
      last = word.end
    }
    if (line.words.map(({ text }) => text).join(' ') !== String(line.text).trim().split(/\s+/).join(' ')) problems.push(`${name}: its words are not its text.`)
  })
  if (!problems.length && number(sound) && Math.abs(timesOf(lines).total - sound) > 0.05) problems.push(`The lines last ${timesOf(lines).total.toFixed(2)} s, but the sound lasts ${sound.toFixed(2)} s.`)
  return problems
}

const STOP = /[.!?।॥…]["'”’)]*$/u, PAUSE = /[,;:–—]["'”’)]*$/u
/**
 * Cuts a line into captions that fit: `fits(text)` says whether a text fits on one row. Answers [[index, ...], ...] of its words.
 * The captions of a sentence are about equally long, and a comma is a good place to cut.
 */
export function phrases(words, fits) {
  const n = words.length, best = Array(n + 1).fill(null)
  const text = (a, b) => words.slice(a, b).map((w) => w.text).join(' ')
  // The length each caption would have if they were all the same.
  let rows = 1
  for (let a = 0, b = 1; b <= n; b++) if (b > a + 1 && !fits(text(a, b))) [a, rows] = [b - 1, rows + 1]
  const even = text(0, n).length / rows
  best[n] = { cost: 0, next: n }
  for (let a = n - 1; a >= 0; a--) {
    for (let b = a + 1; b <= n; b++) {
      // A word too long for the row still has to be shown.
      if (b > a + 1 && !fits(text(a, b))) break
      const end = words[b - 1].text, long = text(a, b).length
      const cut = b === n || STOP.test(end) ? 0 : PAUSE.test(end) ? 6 : 18
      // Short ones flash by, so every caption costs something, and one or two short words cost more.
      const cost = 14 + cut + (long < 9 && !(a === 0 && b === n) ? 16 : 0) + (words.slice(a, b - 1).some((w) => STOP.test(w.text)) ? 14 : 0) + 14 * ((long - even) / even) ** 2 + best[b].cost
      if (!best[a] || cost < best[a].cost) best[a] = { cost, next: b }
    }
  }
  const out = []
  for (let a = 0; a < n; a = best[a].next) out.push(Array.from({ length: best[a].next - a }, (_, i) => a + i))
  return out
}

/** The caption at `t` seconds of the ad: { words, said (index of the word being spoken), show (0 to 1) }, or nothing. */
export function captionOf(lines, t, fits) {
  const { starts } = timesOf(lines)
  const index = Math.max(0, starts.findLastIndex((start) => start <= t))
  const { words } = lines[index], local = t - starts[index]
  const groups = phrases(words, fits)
  const at = groups.findLastIndex((group) => words[group[0]].start - 0.06 <= local)
  if (at < 0) return
  const group = groups[at], from = words[group[0]].start - 0.06
  // It stays until the next one, but not over a long pause.
  const to = Math.min(groups[at + 1] ? words[groups[at + 1][0]].start - 0.06 : Infinity, words[group.at(-1)].end + 0.55)
  if (local >= to) return
  const show = Math.min(1, (local - from) / 0.12 + 0.35, groups[at + 1] && words[groups[at + 1][0]].start - 0.06 <= to ? 1 : (to - local) / 0.18)
  return { words: group.map((i) => words[i].text), said: group.findLastIndex((i) => words[i].start <= local + 1e-6), show: Math.max(0, show) }
}
