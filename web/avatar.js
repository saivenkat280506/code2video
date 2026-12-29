/**
 * The presenters: characters drawn by code, whose mouths follow the sound of the voice. No page and no imports here:
 * the player, the download and a film saved as one file all draw with this file, and the same moment always gives the same picture.
 */

export const AVATARS = [
  { id: 'tara', name: 'Tara', about: 'A school student with two braids' },
  { id: 'kabir', name: 'Kabir', about: 'A school student with glasses' },
  { id: 'gajju', name: 'Gajju', about: 'A baby elephant' },
  { id: 'mithu', name: 'Mithu', about: 'A green parakeet' },
  { id: 'bittu', name: 'Bittu', about: 'A small robot' },
]

/** On the picture of 1280 by 720: where the film goes, where the presenter stands, and the top of the desk with the captions. */
export const STUDIO = { picture: { x: 256, y: 0, width: 1024, height: 576 }, avatar: { x: 4, y: 328, size: 248 }, desk: 576 }

const limit = (n, low, high) => Math.min(high, Math.max(low, n))
const mix = (a, b, k) => a + (b - a) * k

// ---------- The voice ----------

/** Seconds between two positions of the mouth. */
const HOP = 0.025
/** Two decimals keep a saved film small. The 0 turns -0 into 0. */
const short = (n) => Math.round(n * 100) / 100 + 0

/** What the mouth does, from mono samples: { hop (seconds), open: [0..1], shape: [-1 round .. 1 wide] }. Plain numbers, so it can be saved as JSON. */
export function mouthTrack(samples, rate) {
  const size = rate * HOP,
    count = Math.ceil(samples.length / size) || 0
  // Simple filters keep the band of speech, so a hum or a hiss does not move the lips. Two bands in it tell "oo" from "ee".
  const pole = (hz) => 1 - Math.exp((-2 * Math.PI * hz) / rate)
  const kRumble = pole(220),
    kLow = pole(900),
    kMid = pole(1500),
    kHiss = pole(3600)
  let rumble = 0,
    hiss = 0,
    soft = 0,
    low = 0,
    mid = 0
  const level = new Float64Array(count),
    bright = new Float64Array(count)
  for (let n = 0; n < count; n++) {
    const from = Math.round(n * size),
      to = Math.min(samples.length, Math.round((n + 1) * size))
    let all = 0,
      dark = 0,
      light = 0
    for (let i = from; i < to; i++) {
      const s = samples[i] || 0
      rumble += kRumble * (s - rumble)
      hiss += kHiss * (s - rumble - hiss)
      soft += kHiss * (hiss - soft)
      low += kLow * (soft - low)
      mid += kMid * (soft - mid)
      const high = soft - mid
      all += soft * soft
      dark += low * low
      light += high * high
    }
    level[n] = Math.sqrt(all / Math.max(1, to - from))
    bright[n] = Math.log((light + 1e-12) / (dark + 1e-12))
  }

  // The loudest usual level of the whole film, and the same of about three seconds around each moment: a whisper is measured against itself.
  const top = (list) => list.sort()[Math.floor((list.length - 1) * 0.92)] ?? 0
  const whole = top(level.slice())
  const open = [],
    shape = []
  if (whole < 1e-4) return { hop: HOP, open: Array(count).fill(0), shape: Array(count).fill(0) }
  const STEP = 8,
    near = []
  for (let n = 0; n < count + STEP; n += STEP) near.push(Math.max(whole * 0.09, top(level.slice(Math.max(0, n - 56), n + 57))))
  const voiced = bright.filter((_, n) => level[n] > whole * 0.2).sort()
  const usual = voiced[voiced.length >> 1] ?? 0

  let now = 0,
    form = 0
  for (let n = 0; n < count; n++) {
    const at = n / STEP,
      base = mix(near[Math.floor(at)], near[Math.floor(at) + 1], at % 1)
    // A little is taken away first, so the lips truly meet in a pause and between syllables.
    const want = limit((level[n] / base - 0.17) / 0.83, 0, 1) ** 0.85
    now += (want - now) * (want > now ? 0.8 : 0.6)
    if (now < 0.04) now = 0
    form += (limit((bright[n] - usual) / 2.2, -1, 1) - form) * 0.4
    if (!now) form *= 0.7
    open.push(short(now))
    shape.push(short(form))
  }
  return { hop: HOP, open, shape }
}

/** A number from 0 to 1 that looks like chance but is always the same for the same n. */
const chance = (n) => {
  const s = Math.sin(n * 127.1 + 11.7) * 43758.5453
  return s - Math.floor(s)
}
const ease = (k) => k * k * (3 - 2 * k)
/** Goes up, stays and comes down again. */
const visit = (t, up, stay, down) => (t < 0 ? 0 : t < up ? ease(t / up) : t < up + stay ? 1 : t < up + stay + down ? ease(1 - (t - up - stay) / down) : 0)

/** Closed eyelids, 0 to 1. One blink in each slot of three seconds, quick or slow, at an uneven time, and now and then two. */
function blinkAt(t) {
  const slot = Math.floor(t / 3.1),
    slow = 0.85 + 0.75 * chance(slot + 30) ** 2,
    since = (t - slot * 3.1 - 0.5 - 1.6 * chance(slot)) / slow
  return Math.max(visit(since, 0.07, 0.04, 0.13), chance(slot + 50) > 0.75 ? visit(since - 0.3, 0.07, 0.03, 0.12) : 0)
}

/** A short shake now and then, -1 to 1: an ear, a crest, an antenna. */
function flickAt(t) {
  const slot = Math.floor(t / 3.7),
    since = t - slot * 3.7 - 0.5 - 1.9 * chance(slot + 300)
  return visit(since, 0.1, 0.05, 0.7) * Math.sin(since * 19)
}

/** The large gesture of a moment: { show, finger, wide }, each 0 to 1. One in each slot, and it ends inside the slot. */
const TURNS_OF_HANDS = ['show', 'finger', 'wide', 'show', '', 'wide', 'finger']
function gestureAt(t) {
  const slot = Math.floor(t / 4.3),
    name = TURNS_OF_HANDS[((slot % 7) + 7) % 7],
    much = visit(t - slot * 4.3 - 0.35 - 0.7 * chance(slot + 400), 0.38, 1.1 + 0.8 * chance(slot + 410), 0.5)
  return { show: 0, finger: 0, wide: 0, ...(name && { [name]: much }) }
}

/** A look at the film on the right, 0 to 1. */
function glanceAt(t) {
  const slot = Math.floor(t / 4.7)
  return chance(slot + 200) > 0.4 ? visit(t - slot * 4.7 - 0.8 - 1.6 * chance(slot + 90), 0.16, 1, 0.22) : 0
}

/** One line of the track between two of its positions. Outside the sound it is 0. */
function read(track, name, t) {
  const list = track?.[name]
  if (!list?.length) return 0
  const at = t / track.hop - 0.5,
    i = Math.floor(at)
  return mix(list[i] ?? 0, list[i + 1] ?? 0, at - i)
}

/** The mean of a line of the track around a moment, with the most weight in the middle. */
function around(track, t, reach, steps) {
  let sum = 0
  for (let i = -steps; i <= steps; i++) sum += read(track, 'open', t + (i * reach) / (steps + 1)) * (steps + 1 - Math.abs(i))
  return sum / (steps + 1) ** 2
}

/** Seconds in which one feeling turns into the next, and seconds of a greeting. */
const TURN_OF_MOOD = 0.4,
  GREETING = 1.3

/**
 * The presenter at a moment. `track` may be undefined (the mouth is closed and the hands rest). `mood` is one of the voice's moods or undefined.
 * With `since` (seconds since the mood changed) the face turns over from the mood `before`, which may be undefined too.
 * `greet` is the seconds since a greeting began. `still` is for viewers who want less motion.
 */
export function poseOf(track, t, { mood, before, since, greet, still = false } = {}) {
  const pose = { open: read(track, 'open', t), shape: read(track, 'shape', t), mood, blink: blinkAt(t), glance: 0, sway: 0, nod: 0, breath: 0 }
  Object.assign(pose, { talk: 0, beat: 0, lead: 0, show: 0, finger: 0, wide: 0, wave: 0, wag: 0, flick: 0, shift: 0 })
  if (since !== undefined && since < TURN_OF_MOOD) Object.assign(pose, { before, turned: ease(limit(since / TURN_OF_MOOD, 0, 1)) })
  if (still) return pose
  // The head follows the phrase and not each syllable, or it would shake.
  const voice = around(track, t, 0.35, 6)
  pose.sway = Math.sin(t * 0.9) * 0.45 + Math.sin(t * 2.3 + 1) * 0.55 * Math.min(1, 0.15 + voice * 1.7)
  pose.nod = voice * (0.75 + 0.45 * Math.sin(t * 4.1))
  pose.breath = Math.sin(t * 1.7)
  pose.flick = flickAt(t)
  pose.shift = Math.sin(t * 0.53 + 2) * 0.7 + Math.sin(t * 0.31) * 0.3
  if (greet >= 0 && greet < GREETING) {
    pose.wave = visit(greet, 0.25, GREETING - 0.6, 0.35)
    pose.wag = Math.sin(greet * 15) * pose.wave
  }
  // The hands come apart with the first words and rest again in a long pause. A syllable that is louder than those around it moves them.
  const free = 1 - pose.wave
  pose.talk = ease(limit(around(track, t, 1, 9) * 3.4 - 0.08, 0, 1))
  pose.beat = ease(limit((around(track, t, 0.16, 4) - around(track, t, 0.6, 7) * 0.8) * 2.2, 0, 1)) * free
  pose.lead = Math.sin(t * 1.3 + 0.6)
  const big = gestureAt(t)
  for (const name in big) pose[name] = big[name] * pose.talk * free
  // The eyes go where the hand goes.
  pose.glance = Math.max(glanceAt(t) * (1 - Math.max(pose.finger, pose.wave)), pose.show)
  return pose
}

// ---------- Drawing ----------

/** Paths are read once and kept. They are made on first use, as Node has no Path2D. */
const paths = new Map()
const path = (d) => {
  // Some are new in every picture, so the store is emptied before it grows.
  if (paths.size > 600) paths.clear()
  if (!paths.has(d)) paths.set(d, new Path2D(d))
  return paths.get(d)
}
/** Fills a drawing given as SVG path data, and may draw its edge. */
function paint(pen, d, fill, edge, width = 4) {
  const shape = typeof d === 'string' ? path(d) : d
  if (fill) {
    pen.fillStyle = fill
    pen.fill(shape)
  }
  if (edge) {
    pen.strokeStyle = edge
    pen.lineWidth = width
    pen.stroke(shape)
  }
}
const oval = (x, y, w, h = w) => `M${x - w} ${y}a${w} ${h} 0 1 0 ${2 * w} 0a${w} ${h} 0 1 0 ${-2 * w} 0Z`
/** Colours from the top to the bottom, or along any line. */
function fade(pen, [x0, y0, x1, y1], ...colours) {
  const g = pen.createLinearGradient(x0, y0, x1, y1)
  colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c))
  return g
}
/** Colours from a point outwards. */
function glow(pen, x, y, r, ...colours) {
  const g = pen.createRadialGradient(x, y, 0, x, y, r)
  colours.forEach((c, i) => g.addColorStop(i / (colours.length - 1), c))
  return g
}
/** Draws only inside a shape. */
function within(pen, d, draw) {
  pen.save()
  pen.clip(typeof d === 'string' ? path(d) : d)
  draw()
  pen.restore()
}

/** A turn around a point and then a move, as the six numbers of a canvas transform. */
function turn(degrees, x, y, dx = 0, dy = 0) {
  const a = (degrees * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a)
  return [c, s, -s, c, x + dx - c * x + s * y, y + dy - s * x - c * y]
}
/** The second turn happens inside the first. */
const inside = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f]
function moved(pen, by, draw) {
  pen.save()
  pen.transform(...by)
  draw()
  pen.restore()
}

/** A bent line of one width with round ends: a finger, an arm. `points` is [x, y, x, y ...]. */
function rod(pen, points, width, colour, cap = 'round') {
  pen.beginPath()
  pen.moveTo(points[0], points[1])
  // A line without a length is not drawn at all, so a dot is a very short one.
  for (let i = 2; i < points.length; i += 2) pen.lineTo(points[i] + 0.01, points[i + 1])
  pen.strokeStyle = colour
  pen.lineWidth = width
  pen.lineCap = cap
  pen.stroke()
  pen.lineCap = 'round'
}

/** A light edge around the whole figure with a thin dark one outside it, so it stands out on dark blue and on cream. `rods` are the arms and hands. */
function rim(pen, parts, rods) {
  const all = new Path2D()
  for (const [d, [a, b, c, e, x, y]] of parts) all.addPath(typeof d === 'string' ? path(d) : d, { a, b, c, d: e, e: x, f: y })
  pen.lineJoin = 'round'
  paint(pen, all, undefined, 'rgb(206,198,196)', 17)
  for (const [points, width] of rods) rod(pen, points, width + 17, 'rgb(206,198,196)')
  paint(pen, all, '#fffaf0', '#fffaf0', 12)
  for (const [points, width] of rods) rod(pen, points, width + 12, '#fffaf0')
}

/**
 * The faces of the moods. smile: corners up (1) or down (-1). lid and low: how far the upper and lower eyelid cover the eye.
 * energy: how large the gestures are. lift: how high the resting hands are held.
 * brow: up or down. slope: 1 is the angry V, -1 the worried roof. odd: one brow up and one down. wide: size of the eye, dot: of the iris. tilt and drop: the head.
 */
const FRIENDLY = { smile: 0.6, lid: 0.02, low: 0.04, brow: 0, slope: 0, odd: 0, wide: 1, dot: 1, tilt: 0, drop: 0, down: 0, mouth: 1, blush: 0.6, energy: 1, lift: 0 }
const FACES = {
  happy: { smile: 1.1, low: 0.5, brow: 0.45, tilt: 2.5, drop: -2, blush: 1, mouth: 1.08, energy: 1.2, lift: 0.2 },
  sad: { smile: -0.75, lid: 0.2, brow: 0.15, slope: -1, tilt: -4.5, drop: 7, down: 0.7, mouth: 0.85, blush: 0.3, energy: 0.5, lift: -0.3 },
  angry: { smile: -0.7, lid: 0.12, low: 0.2, brow: -0.75, slope: 1, tilt: 2, drop: 3, blush: 0.9, energy: 1.15, lift: 0.1 },
  fear: { smile: -0.4, brow: 0.95, slope: -0.8, wide: 1.1, dot: 0.72, tilt: -3, drop: -3, blush: 0.1, mouth: 0.95, energy: 0.7, lift: 1 },
  confused: { smile: -0.12, lid: 0.06, brow: 0.2, odd: 1, tilt: 6.5, blush: 0.4, energy: 0.85, lift: 0.3 },
  whisper: { smile: 0.25, lid: 0.26, low: 0.1, brow: 0.35, slope: -0.2, tilt: 5, drop: 4, mouth: 0.72, blush: 0.5, energy: 0.55, lift: 0.8 },
  shout: { smile: 0.15, brow: 0.8, slope: 0.35, wide: 1.06, dot: 0.9, tilt: -2, drop: -4, mouth: 1.25, blush: 0.9, energy: 1.3, lift: 0 },
}

const faceOf = (mood) => ({ ...FRIENDLY, ...FACES[mood] })
/** The face of a pose, which may be on its way from one feeling to the next. */
function faceNow({ mood, before, turned = 1, wave }) {
  const face = faceOf(mood)
  if (turned < 1) {
    const old = faceOf(before)
    for (const key in face) face[key] = mix(old[key], face[key], turned)
  }
  // Nobody waves with a long face.
  face.smile = mix(face.smile, Math.max(face.smile, 1), wave)
  return face
}

/**
 * An eye with lids that really close over it. `side` is -1 for the eye on the left of the picture and 1 for the right.
 * The upper lid is one curve, so a blink, a worried eye and an angry one are the same line at other heights.
 */
function eye(pen, { x, y, w, h, side, skin, iris, line = '#2a1620', lashes = 0 }, face, pose) {
  const lid = Math.max(face.lid, pose.blink),
    low = face.low,
    W = (w / 2) * face.wide,
    H = h * face.wide
  const bend = face.slope * side * H * 0.34 * (1 - pose.blink)
  const upper = (k, tip) => mix(-H * 0.68, H * 0.42, k) + tip,
    under = mix(mix(H * 0.66, H * 0.1, low), H * 0.42, pose.blink)
  const opening = new Path2D(),
    lash = new Path2D()
  const topLeft = upper(lid, Math.max(-H * 0.1, bend)),
    topRight = upper(lid, Math.max(-H * 0.1, -bend))
  lash.moveTo(-W, 0)
  lash.bezierCurveTo(-W, Math.min(topLeft, under), W, Math.min(topRight, under), W, 0)
  opening.addPath(lash)
  opening.bezierCurveTo(W, under, -W, under, -W, 0)
  pen.save()
  pen.translate(x, y)
  // The lid shows its own colour where it covers the eye.
  if (lid > 0.05) {
    const cover = new Path2D(lash)
    cover.bezierCurveTo(W, -H * 0.68, -W, -H * 0.68, -W, 0)
    paint(pen, cover, skin)
  }
  paint(pen, opening, '#fffdf8')
  within(pen, opening, () => {
    paint(pen, oval(0, -H * 0.52, W * 1.3, H * 0.34), 'rgba(70,40,80,0.16)')
    const r = w * 0.37 * face.dot,
      ix = w * 0.03 + pose.glance * w * 0.15,
      iy = h * 0.02 + face.down * h * 0.12
    pen.translate(ix, iy)
    paint(pen, oval(0, 0, r, r * 1.14), fade(pen, [0, -r, 0, r * 1.1], iris[0], iris[1], iris[2]))
    paint(pen, oval(0, 0, r * 0.56, r * 0.64), '#160c14')
    paint(pen, oval(-r * 0.34, -r * 0.42, r * 0.34, r * 0.38), '#ffffff')
    paint(pen, oval(r * 0.4, r * 0.46, r * 0.17), 'rgba(255,255,255,0.75)')
  })
  pen.lineCap = 'round'
  paint(pen, lash, undefined, line, w * 0.1)
  if (lashes) {
    // They point up from an open eye and down from a shut one.
    const flip = mix(-1, 0.75, pose.blink)
    paint(pen, `M${short(side * W)} 0q${side * 5} ${short(2 * flip)} ${side * 9} ${short(9 * flip)}M${short(side * W * 0.93)} ${short(mix(-h * 0.17, h * 0.13, pose.blink))}q${side * 4} ${short(3 * flip)} ${side * 7} ${short(9 * flip)}`, undefined, line, w * 0.085)
  }
  pen.restore()
}

/** A brow: thick in the middle and thin at its ends. */
function brow(pen, { x, y, w, side, colour, thick = 7 }, face) {
  const up = face.brow * 11 + (side < 0 ? 9 : -5) * face.odd,
    lean = face.slope * 19 * side + (side > 0 ? 5 * face.odd : 0)
  moved(pen, turn(-lean, x, y - up), () => {
    // An angry brow is straight.
    const arch = 11 - 6 * Math.max(0, face.slope)
    const l = x - w / 2,
      r = x + w / 2,
      m = y - up
    paint(pen, `M${l} ${m + 5}Q${x} ${m - arch - thick / 2} ${r} ${m + 5}Q${x} ${m - arch + thick} ${l} ${m + 5}Z`, colour, colour, 2.5)
  })
}

/**
 * The curves of the mouth, around 0, 0. The upper and the lower line are the same smile when it is shut, so it opens without a jump.
 * Round makes it narrow and tall, wide makes it broad and flat.
 */
function lips({ open, shape }, face, w, h) {
  const o = limit(open * face.mouth, 0, 1.15),
    round = Math.max(0, -shape) * Math.min(1, o * 3),
    broad = Math.max(0, shape) * Math.min(1, o * 3)
  const W = (w / 2) * (1 - 0.42 * round + 0.24 * broad - 0.1 * o),
    H = h * o * (1 - 0.32 * broad + 0.04 * round),
    curve = face.smile * w * 0.18 * (1 - 0.5 * round)
  const corner = -curve * 0.75 + H * 0.08,
    top = curve * 0.75 - H * (0.3 + 0.14 * round),
    bottom = curve * 0.75 + H * (0.7 - 0.14 * round),
    full = 0.55 + 0.1 * round,
    // Shut lips are a flat curve. They grow round at the ends as they part.
    part = Math.min(1, o * 4),
    side = W * mix(0.72, 1, part),
    bow = mix(0.5, 0.7, part)
  const upper = new Path2D(),
    whole = new Path2D()
  upper.moveTo(-W, corner)
  upper.bezierCurveTo(-side, mix(corner, top, bow), -W * full, top, 0, top)
  upper.bezierCurveTo(W * full, top, side, mix(corner, top, bow), W, corner)
  whole.addPath(upper)
  whole.bezierCurveTo(side, mix(corner, bottom, bow), W * full, bottom, 0, bottom)
  whole.bezierCurveTo(-W * full, bottom, -side, mix(corner, bottom, bow), -W, corner)
  whole.closePath()
  return { whole, upper, W, H, top, bottom, corner, round }
}

function mouth(pen, { x, y, w, h, line, teeth = 0.24, dimple = true }, face, pose) {
  const m = lips(pose, face, w, h)
  pen.save()
  pen.translate(x, y)
  pen.lineCap = pen.lineJoin = 'round'
  if (m.H > 1) {
    paint(pen, m.whole, fade(pen, [0, m.top, 0, m.bottom], '#4a1020', '#7d1f31'))
    within(pen, m.whole, () => {
      paint(pen, oval(0, m.bottom + h * 0.1, m.W * 0.72, Math.min(m.H * 0.5, h * 0.42) + h * 0.06), fade(pen, [0, m.bottom - m.H * 0.4, 0, m.bottom], '#f58a8d', '#dd5c6b'))
      const edge = m.top + Math.min(h * teeth, m.H * 0.36) * (1 - 0.6 * m.round)
      if (teeth) paint(pen, new Path2D(`M${-m.W} ${m.top - 20}H${m.W}L${m.W * 0.8} ${edge - 2}Q0 ${edge + 3} ${-m.W * 0.8} ${edge - 2}Z`), '#fffdf6')
    })
  }
  paint(pen, m.whole, undefined, line, 5 - 1.2 * Math.min(1, m.H / 12))
  // Small folds at the corners make even a shut mouth friendly.
  const fold = limit((face.smile - 0.3) * 4, 0, 1) * (1 - 0.8 * Math.min(1, m.H / h))
  if (dimple && fold > 0.05) paint(pen, `M${short(-m.W - 3)} ${short(m.corner - 3)}q-3 2 -3.5 5M${short(m.W + 3)} ${short(m.corner - 3)}q3 2 3.5 5`, undefined, line, 2.6 * fold)
  pen.restore()
}

/** Soft red on the cheeks. */
function blush(pen, colour, spots, amount) {
  pen.save()
  pen.globalAlpha *= 0.35 + 0.55 * amount
  for (const [x, y, r] of spots) moved(pen, [1, 0, 0, 0.72, x, y], () => paint(pen, oval(0, 0, r), glow(pen, 0, 0, r, colour, colour + '99', colour + '00')))
  pen.restore()
}

/** How far the drawing of the face slides over the head when it turns. */
const slide = (pose) => pose.sway * 3 + pose.glance * 5
const NONE = [1, 0, 0, 1, 0, 0]

// ---------- Arms and hands ----------

/**
 * Where an arm is in each gesture, for the arm on the right of the picture. The other one is its mirror image.
 * elbow x and y, wrist x and y (x from the middle of the figure), the way the fingers point (0 is up, 90 is outwards),
 * curl (1 is a fist), point (the first finger is out), palm (1 shows the palm, -1 the back) and spread of the fingers.
 */
const ARM = {
  shoulder: [92, 324],
  rest: [120, 402, 42, 388, -62, 0.45, 0, -1, 0],
  talk: [130, 404, 84, 380, 12, 0.12, 0, 1, 0.35],
  show: [136, 392, 120, 338, 58, 0, 0, 1, 0.45],
  wide: [138, 396, 122, 350, 32, 0, 0, 1, 0.8],
  finger: [134, 396, 144, 328, -2, 1, 1, 1, 0],
  wave: [134, 390, 133, 304, 3, 0, 0, 1, 0.8],
}
/** Both arms at a moment. The gestures are mixed and not switched, so a hand never jumps. */
function armsOf(pose, face, own) {
  const keys = { ...ARM, ...own }
  return [-1, 1].map((side) => {
    let p = keys.rest.slice()
    const to = (name, k) => (p = p.map((n, i) => mix(n, keys[name][i], k)))
    const big = Math.min(1, face.energy + 0.4)
    p[3] -= face.lift * (keys.raise ?? 24)
    to('talk', pose.talk)
    to('wide', pose.wide * big)
    if (side > 0) to('show', pose.show * big)
    else to('finger', pose.finger * big)
    if (side > 0) to('wave', pose.wave)
    const held = Math.max(pose.wide, side > 0 ? Math.max(pose.show, pose.wave) : pose.finger),
      beat = pose.beat * pose.talk * face.energy * (0.6 + 0.4 * side * pose.lead) * (1 - 0.65 * held)
    // One hand leads and the other waits lower, turned a little to the middle.
    const low = pose.talk * (1 - held) * (0.5 - 0.5 * side * pose.lead)
    p[3] += low * 16
    p[4] -= low * 26
    p[7] = mix(p[7], 0.35, low)
    p[0] += beat * 3
    p[2] += beat * 7 * (1 - held)
    p[3] -= beat * 22
    p[4] += beat * 12 * (1 - held)
    if (side > 0) {
      p[2] += pose.wag * 7
      p[4] += pose.wag * 14
    }
    const x = (n) => 204 + side * n
    return { side, shoulder: [x(keys.shoulder[0]), keys.shoulder[1]], elbow: [x(p[0]), p[1]], wrist: [x(p[2]), p[3]], angle: p[4], curl: p[5], point: p[6], palm: p[7], spread: p[8] }
  })
}
/** A place on the hand, on the figure. On the hand itself up is where the fingers point, and the thumb is on the left. */
function onHand({ side, wrist, angle }, x, y) {
  const a = (angle * Math.PI) / 180
  return [wrist[0] + side * (x * Math.cos(a) - y * Math.sin(a)), wrist[1] + x * Math.sin(a) + y * Math.cos(a)]
}

/** The rods of a hand: palm, fingers, thumb. `count` fingers of `width` and `long`. */
function handOf(arm, { count = 4, width = 10, long = 28, palm = 28 } = {}) {
  const { curl, point, spread } = arm
  const fingers = []
  for (let i = 0; i < count; i++) {
    const u = i - (count - 1) / 2,
      a = ((u * (4 + 11 * spread)) * Math.PI) / 180,
      first = i === 0 ? point : 0,
      x = u * (palm - width + 5) / (count - 1),
      reach = mix(long * (1 - 0.09 * u * u), 30, first) * (1 - 0.78 * curl * (1 - first))
    fingers.push([[...onHand(arm, x, -19), ...onHand(arm, x + Math.sin(a) * reach, -19 - Math.cos(a) * reach)], width + first * 1.5])
  }
  const s = arm.palm
  return {
    palm: [[...onHand(arm, 0, -6), ...onHand(arm, 0, -17)], palm],
    fingers,
    thumb: [[...onHand(arm, -8 * s, -9), ...onHand(arm, mix(-20, -14, curl) * s, mix(-19, -17, curl)), ...onHand(arm, mix(-26, -3, curl) * s, mix(-32, -23, curl))], width + 0.5],
  }
}
const handRods = ({ palm, fingers, thumb }) => [palm, ...fingers, thumb]
/** Every finger has its own edge, and the palm lies over the place where they begin. */
function paintHand(pen, { palm, fingers, thumb }, colour, edge, line = 4.5) {
  rod(pen, palm[0], palm[1] + line, edge)
  for (const [points, width] of fingers) {
    rod(pen, points, width + line, edge)
    rod(pen, points, width, colour)
  }
  rod(pen, palm[0], palm[1], colour)
  rod(pen, thumb[0], thumb[1] + line, edge)
  rod(pen, thumb[0], thumb[1], colour)
  rod(pen, thumb[0].slice(0, 2).concat(thumb[0].slice(0, 2)), thumb[1] + 5, colour)
}
const between = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)]

// ---------- The children ----------

/** The head sits low between the shoulders, as a child's does. */
const UP = [1, 0, 0, 1, 0, -14]
const SCHOOL = {
  body: 'M102 440C106 400 104 366 104 340C104 316 122 308 146 301L178 290H230L262 301C286 308 304 316 304 340C304 366 302 400 306 440Z',
  neck: 'M180 232H228V280C229 292 238 298 250 303L204 332L158 303C170 298 179 292 180 280Z',
  face: 'M112 152C110 92 150 60 204 60C258 60 298 92 296 152C296 206 258 262 206 262C152 262 112 206 112 152Z',
}

/** Neck, shirt, collar and tie, the same for both schools. `over` draws what is worn on the shirt. */
function uniform(pen, { skin, tie, over }) {
  pen.save()
  pen.transform(...UP)
  paint(pen, SCHOOL.body, fade(pen, [80, 0, 330, 0], '#f7f8ff', '#eef0fa', '#cdd3e8'))
  over()
  paint(pen, SCHOOL.neck, skin[1])
  // The shade of the chin.
  paint(pen, 'M180 240H228V270C222 290 192 292 180 274Z', skin[2])
  paint(pen, 'M196 322L212 322L222 440H186Z', tie[0])
  within(pen, 'M196 322L212 322L222 440H186Z', () => paint(pen, 'M180 352L230 334M180 382L230 364M180 412L230 394', undefined, tie[1], 8))
  paint(pen, 'M190 308H218L213 328Q204 333 195 328Z', tie[0], tie[2], 2)
  paint(pen, 'M176 286C178 300 190 312 203 317L180 342C166 330 156 314 152 298Z', '#ffffff', '#c3c8dc', 3)
  paint(pen, 'M232 286C230 300 218 312 205 317L228 342C242 330 252 314 256 298Z', '#f4f5fb', '#c3c8dc', 3)
  pen.restore()
}

/** Arms with the short sleeves of a school shirt. */
const childArms = {
  lines: (arms) => arms.flatMap((arm) => [[[...arm.shoulder, ...arm.elbow], 44], [[...arm.elbow, ...arm.wrist], 23], ...handRods(handOf(arm))]),
  arms(pen, arms, skin) {
    for (const { side, shoulder, elbow, wrist } of arms) {
      const fore = [...between(shoulder, elbow, 0.5), ...elbow, ...wrist],
        cuff = between(shoulder, elbow, 0.74),
        fold = between(shoulder, elbow, 0.62)
      rod(pen, fore, 27.5, skin[2])
      rod(pen, fore, 23, side < 0 ? skin[0] : skin[4])
      const sleeve = [...shoulder, ...cuff]
      rod(pen, sleeve, 48, '#b3b9d2', 'butt')
      rod(pen, [...shoulder, ...shoulder], 47.5, '#c3c8dc')
      rod(pen, [...shoulder, ...shoulder], 43, side < 0 ? '#f7f8ff' : '#dde1f0')
      rod(pen, sleeve, 43, side < 0 ? '#f7f8ff' : '#dde1f0', 'butt')
      // The hem and one soft crease.
      rod(pen, [...fold, ...between(shoulder, elbow, 0.65)], 43, '#c3c8dc', 'butt')
    }
  },
  hands(pen, arms, skin) {
    for (const arm of arms) {
      const colour = arm.side < 0 ? skin[0] : skin[4]
      paintHand(pen, handOf(arm), colour, skin[2])
      // The wrist joins the hand to the arm without a line.
      rod(pen, [...between(arm.wrist, arm.elbow, 0.3), ...arm.wrist, ...onHand(arm, 0, -8)], 22, colour, 'butt')
    }
  },
}

/** The parts of a face that both children share. */
function childFace(pen, face, pose, { skin, lids, line, iris, lashes }) {
  const s = slide(pose),
    drop = pose.open * 3
  within(pen, SCHOOL.face, () => blush(pen, '#e8574f', [[146 + s * 0.6, 204, 25], [268 + s * 0.6, 204, 22]], face.blush))
  const eyes = { y: 164, h: 56, skin: lids, iris, lashes }
  eye(pen, { ...eyes, x: 168 + s, w: 48, side: -1 }, face, pose)
  eye(pen, { ...eyes, x: 252 + s, w: 44, side: 1 }, face, pose)
  paint(pen, `M${short(207 + s * 1.3)} 197q7 6 14 -1`, undefined, skin[3], 4.5)
  mouth(pen, { x: 212 + s, y: 220 + drop, w: 50, h: 34, line }, face, pose)
}

/** Drawn over the hair, so a raised brow is still seen. */
function childBrows(pen, face, pose, colour, thick) {
  const s = slide(pose)
  brow(pen, { x: 166 + s, y: 121, w: 44, side: -1, colour, thick }, face)
  brow(pen, { x: 254 + s, y: 121, w: 40, side: 1, colour, thick }, face)
}

/** A braid is a row of pairs of leaves that lie over each other. */
function braid(pen, x, y, out) {
  for (let i = 5; i >= 0; i--) {
    const w = 17 - i * 0.9,
      cy = y + i * 19,
      cx = x + out * Math.sin(i * 0.45) * 7
    paint(pen, `M${cx} ${cy + 22}C${cx - w * 1.7} ${cy + 14} ${cx - w * 1.5} ${cy - 12} ${cx - 3} ${cy - 8}C${cx + 5} ${cy} ${cx + 5} ${cy + 12} ${cx} ${cy + 22}Z`, '#33202b', '#1d1018', 2.5)
    paint(pen, `M${cx} ${cy + 22}C${cx + w * 1.7} ${cy + 14} ${cx + w * 1.5} ${cy - 12} ${cx + 3} ${cy - 8}C${cx - 5} ${cy} ${cx - 5} ${cy + 12} ${cx} ${cy + 22}Z`, '#3d2733', '#1d1018', 2.5)
    paint(pen, `M${cx - w * 0.75} ${cy}q-2 6 3 11M${cx + w * 0.75} ${cy}q2 6 -3 11`, undefined, '#6d4a58', 2.5)
  }
}
const bow = (x, y) => [
  `M${x} ${y}C${x - 10} ${y - 20} ${x - 34} ${y - 18} ${x - 31} ${y}C${x - 34} ${y + 18} ${x - 10} ${y + 18} ${x} ${y}Z`,
  `M${x} ${y}C${x + 10} ${y - 20} ${x + 34} ${y - 18} ${x + 31} ${y}C${x + 34} ${y + 18} ${x + 10} ${y + 18} ${x} ${y}Z`,
  `M${x - 2} ${y + 2}L${x - 18} ${y + 34}L${x - 5} ${y + 29}L${x} ${y + 6}L${x + 7} ${y + 30}L${x + 19} ${y + 32}L${x + 3} ${y + 2}Z`,
]
const TARA = {
  skin: ['#dca070', '#c98757', '#a9683f', '#9a5836', '#d59766'],
  back: 'M94 168C86 84 134 26 204 25C276 25 324 84 314 168C313 200 304 222 290 226H118C104 222 95 200 94 168Z',
  left: 'M220 27C136 20 88 84 94 170C95 190 100 204 107 211C110 168 132 116 221 82Z',
  right: 'M212 27C278 24 322 84 314 170C313 190 308 204 301 211C300 164 280 112 218 82Z',
  braids: ['M96 206C84 250 82 290 88 326H122C126 290 124 250 120 206Z', 'M290 206C286 250 284 290 288 326H322C328 290 326 250 314 206Z'],
}

const tara = {
  ...childArms,
  neck: [204, 285],
  parts(head, pose) {
    const [l, r] = this.swing(head, pose)
    return [[SCHOOL.body, UP], [TARA.back, head], [SCHOOL.face, head], [TARA.braids[0], l], [TARA.braids[1], r], ...bow(105, 330).map((d) => [d, l]), ...bow(305, 330).map((d) => [d, r])]
  },
  /** The braids hang from the head but stay nearly upright, a little late. */
  swing: (head, pose) => [inside(head, turn(-pose.tilt * 0.85 - pose.sway * 1.6, 108, 200)), inside(head, turn(-pose.tilt * 0.85 - pose.sway * 1.6, 302, 200))],
  draw(pen, head, pose, face) {
    const { skin } = TARA
    moved(pen, head, () => paint(pen, TARA.back, '#24141d'))
    uniform(pen, {
      skin,
      tie: ['#c93a3f', '#f6c35a', '#96262f'],
      over() {
        const dress = 'M116 440C120 380 126 336 140 303L166 294L204 356L242 294L268 303C282 336 288 380 292 440Z'
        paint(pen, dress, fade(pen, [120, 0, 290, 0], '#3f74c4', '#3263ae', '#264c8c'))
        paint(pen, 'M166 294L204 356L242 294', undefined, '#234784', 4)
        paint(pen, 'M240 366H268V380Q254 396 240 380Z', '#f6c35a', '#d69a2d', 2.5)
      },
    })
    this.arms(pen, pose.arms, skin)
    const [l, r] = this.swing(head, pose)
    for (const [by, x, out] of [[l, 106, -1], [r, 304, 1]])
      moved(pen, by, () => {
        braid(pen, x, 216, out)
        const [a, b, tails] = bow(x + out, 330)
        paint(pen, tails, '#c22f3d')
        paint(pen, a, '#ef4f57', '#b32636', 2.5)
        paint(pen, b, '#e2434e', '#b32636', 2.5)
        paint(pen, oval(x + out, 330, 7, 8), '#ff7a78', '#b32636', 2.5)
      })
    moved(pen, head, () => {
      paint(pen, oval(110, 186, 13, 19), skin[1])
      paint(pen, oval(299, 186, 11, 18), skin[2])
      paint(pen, oval(109, 207, 4.5), '#ffd166')
      paint(pen, oval(300, 206, 4.5), '#ffd166')
      paint(pen, SCHOOL.face, glow(pen, 170, 130, 190, '#eab384', skin[0], skin[1]))
      within(pen, SCHOOL.face, () => {
        // Shade from the hair above, and on the far side.
        paint(pen, 'M100 214C112 172 134 126 219 94C280 122 300 166 303 214L320 60H90Z', 'rgba(140,72,44,0.38)')
        paint(pen, 'M300 130C300 200 266 250 206 256L300 262Z', 'rgba(150,80,50,0.2)')
      })
      childFace(pen, face, pose, { skin, lids: '#d1915f', line: '#8c332f', iris: ['#2e1610', '#6b3a1e', '#a9652f'], lashes: 1 })
      const hair = fade(pen, [0, 26, 0, 210], '#4a3040', '#2f1c27', '#23131c')
      paint(pen, TARA.left, hair)
      paint(pen, TARA.right, hair)
      paint(pen, 'M121 120C126 82 156 54 198 48C168 62 146 84 137 112Q128 114 121 120ZM290 122C286 88 266 60 238 48C268 54 294 84 301 126Q296 122 290 122Z', 'rgba(196,146,170,0.24)')
      paint(pen, 'M208 36C152 40 110 84 105 146M212 66C176 78 144 104 126 142M230 36C274 44 304 88 306 142M226 68C254 82 276 104 290 142', undefined, 'rgba(16,6,14,0.28)', 2.5)
      paint(pen, 'M217 32Q222 56 219 80', undefined, '#1b0e16', 3)
      childBrows(pen, face, pose, '#2c1a22', 7)
    })
    this.hands(pen, pose.arms, skin)
  },
}

const curls = [[112, 122, 23], [118, 88, 28], [146, 60, 29], [184, 48, 31], [224, 47, 31], [262, 59, 29], [290, 86, 28], [299, 120, 22]]
const fringe = [[136, 90, 21], [170, 82, 23], [206, 85, 22], [240, 81, 23], [274, 91, 20]]
const KABIR = {
  skin: ['#c98a5c', '#b47446', '#94592f', '#81491f', '#c08154'],
  hair: [...curls, ...fringe, [204, 70, 80, 36]].map((c) => oval(...c)).join(''),
  ears: [oval(107, 184, 17, 23), oval(301, 184, 14, 21)],
}

const kabir = {
  ...childArms,
  neck: [204, 285],
  parts: (head) => [[SCHOOL.body, UP], [SCHOOL.neck, UP], [SCHOOL.face, head], [KABIR.hair, head], [KABIR.ears[0], head], [KABIR.ears[1], head]],
  draw(pen, head, pose, face) {
    const { skin } = KABIR
    uniform(pen, {
      skin,
      tie: ['#2f4f8f', '#f6c35a', '#20386b'],
      over() {
        const vest = 'M108 440C112 384 120 340 134 305L160 295L204 366L248 295L274 305C288 340 296 384 300 440Z'
        paint(pen, vest, fade(pen, [110, 0, 300, 0], '#3d9a72', '#2f8261', '#226349'))
        paint(pen, 'M160 295L204 366L248 295', undefined, '#f6c35a', 7)
        paint(pen, 'M153 298L204 380L255 298', undefined, '#1d5740', 3)
      },
    })
    this.arms(pen, pose.arms, skin)
    moved(pen, head, () => {
      const s = slide(pose)
      paint(pen, KABIR.ears[0], skin[0], skin[2], 2.5)
      paint(pen, KABIR.ears[1], skin[1], skin[2], 2.5)
      paint(pen, 'M100 176q10 4 7 20M306 176q-8 4 -6 19', undefined, skin[2], 4)
      paint(pen, SCHOOL.face, glow(pen, 170, 130, 190, '#dba173', skin[0], skin[1]))
      within(pen, SCHOOL.face, () => {
        paint(pen, [...fringe.map(([x, y, r]) => oval(x + 2, y + 11, r + 1)), 'M100 60H310V100H100Z'].join(''), 'rgba(110,56,30,0.36)')
        paint(pen, 'M300 130C300 200 266 256 206 264L300 270Z', 'rgba(120,62,36,0.22)')
      })
      childFace(pen, face, pose, { skin, lids: '#bd7e50', line: '#7c2c27', iris: ['#22120e', '#54301c', '#8f5a30'], lashes: 0 })
      const near = oval(168 + s, 168, 35, 35),
        far = oval(252 + s, 168, 32, 34)
      for (const lens of [near, far])
        within(pen, lens, () => {
          paint(pen, lens, 'rgba(205,232,255,0.05)')
          const x = lens === near ? 192 + s : 274 + s
          paint(pen, `M${x} 206L${x + 22} 160V206Z`, 'rgba(255,255,255,0.28)')
        })
      const wire = `${near}${far}M${204 + s} 160q8 -7 16 0M${132 + s} 160L112 166M${286 + s} 160L298 165`
      paint(pen, wire, undefined, '#2b2540', 6)
      paint(pen, `M${142 + s} 144q8 -11 20 -13M${230 + s} 144q8 -11 18 -13`, undefined, '#7a6f9c', 2.5)
      paint(pen, KABIR.hair, fade(pen, [0, 12, 0, 140], '#4b3440', '#2d1d27', '#22151d'))
      // A few loose turns make it curly, not a cloud.
      for (const [x, y, r] of curls) paint(pen, `M${x - r * 0.5} ${y + r * 0.42}a${r * 0.62} ${r * 0.62} 0 1 1 ${r * 0.95} ${r * 0.05}`, undefined, 'rgba(158,116,132,0.42)', 4)
      for (const [x, y, r] of fringe) paint(pen, `M${x - r * 0.62} ${y - r * 0.1}a${r * 0.62} ${r * 0.62} 0 1 0 ${r * 1.1} ${r * 0.3}`, undefined, 'rgba(158,116,132,0.5)', 4)
      childBrows(pen, face, pose, '#1c1218', 9)
    })
    this.hands(pen, pose.arms, skin)
  },
}

// ---------- The elephant ----------

const GAJJU = {
  body: 'M78 420C76 326 118 252 204 252C290 252 332 326 330 420Z',
  head: 'M112 150C108 86 142 46 180 44Q204 34 228 44C268 46 300 86 296 150C300 214 262 264 206 264C148 264 108 214 112 150Z',
  left: 'M132 96C104 46 36 58 28 124C22 190 62 246 108 232C130 224 138 190 136 150Z',
  right: 'M278 96C304 50 360 62 368 124C374 186 340 240 298 230C276 222 270 190 272 150Z',
  tuft: 'M196 46C188 33 182 30 172 29M206 44C206 32 209 26 216 21M214 46C221 37 228 35 237 36',
  leftIn: 'M126 112C100 76 52 88 46 132C42 180 72 220 104 212C122 204 128 180 126 150Z',
  rightIn: 'M284 112C306 78 344 90 350 132C354 178 330 214 300 208C284 200 280 178 282 150Z',
}
/** The trunk swings to the left of the picture, so the mouth beside it is always seen. */
function trunk(pose) {
  const up = Math.max(pose.finger, pose.wave),
    lift = pose.open * 9 + pose.beat * 8,
    side = pose.sway * 7 + pose.wag * 5
  const p = [[202, 146], [mix(208, 196, up), mix(246, 262, up)], [mix(152, 62, up) + side, mix(300, 286, up) - lift], [mix(118, 62, up) + side, mix(226, 126, up) - lift * 1.6]],
    left = [],
    right = []
  for (let i = 0; i <= 32; i++) {
    const t = i / 32,
      u = 1 - t
    const at = (k) => u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]
    const go = (k) => 3 * u * u * (p[1][k] - p[0][k]) + 6 * u * t * (p[2][k] - p[1][k]) + 3 * t * t * (p[3][k] - p[2][k])
    const long = Math.hypot(go(0), go(1)),
      w = mix(24, 13, t)
    left.push([at(0) + (go(1) / long) * w, at(1) - (go(0) / long) * w])
    right.push([at(0) - (go(1) / long) * w, at(1) + (go(0) / long) * w])
  }
  const line = (list) => list.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')
  const back = [...right].reverse()
  return {
    whole: new Path2D(`M${line(left)}A13 13 0 0 1 ${line([back[0]])}L${line(back)}Z`),
    edges: new Path2D(`M${line(left.slice(8))}A13 13 0 0 1 ${line([back[0]])}L${line(back.slice(0, -8))}`),
    folds: new Path2D([12, 16, 20, 24].map((i) => `M${line([[mix(left[i][0], right[i][0], 0.22), mix(left[i][1], right[i][1], 0.22)]])}Q${line([left[i + 2].map((n, k) => mix(n, right[i + 2][k], 0.5))])} ${line([[mix(left[i][0], right[i][0], 0.78), mix(left[i][1], right[i][1], 0.78)]])}`).join('')),
    tip: [left[32], right[32]].reduce(([a, b], [c, d]) => [(a + c) / 2, (b + d) / 2]),
  }
}

const gajju = {
  neck: [204, 270],
  /** The big ears need room, so this head turns less. */
  calm: 0.7,
  /** His front feet are short and round. A raised trunk does what a finger does for the others. */
  keys: {
    shoulder: [88, 338],
    rest: [112, 392, 42, 376, -50, 0, 0, 1, 0],
    talk: [118, 392, 84, 362, -4, 0, 0, 1, 0],
    show: [126, 384, 138, 322, 58, 0, 0, 1, 0],
    wide: [126, 386, 136, 334, 34, 0, 0, 1, 0],
    finger: [118, 390, 104, 352, 6, 0, 0, 1, 0],
    wave: [122, 378, 134, 296, 4, 0, 0, 1, 0],
    raise: 14,
  },
  lines: (arms) => arms.map((arm) => [[...arm.shoulder, ...arm.elbow, ...onHand(arm, 0, -8)], 46]),
  leg(pen, { side, shoulder, elbow }) {
    rod(pen, [...shoulder, ...elbow], 49.5, '#6480b3')
    rod(pen, [...shoulder, ...elbow], 43.5, side < 0 ? '#a3bde2' : '#86a3d1')
  },
  /** Drawn over the scarf, with its toenails. */
  foot(pen, arm) {
    const { side, elbow } = arm,
      points = [...elbow, ...onHand(arm, 0, -8)]
    rod(pen, points, 49.5, '#6480b3')
    rod(pen, points, 43.5, side < 0 ? '#a3bde2' : '#86a3d1')
    for (const x of [-12, 0, 12]) rod(pen, [...onHand(arm, x, -24 + Math.abs(x) * 0.3), ...onHand(arm, x, -23 + Math.abs(x) * 0.3)], 9, '#f3f6ff')
  },
  ears: (head, pose) => [inside(head, turn(pose.sway * 3 - pose.nod * 5 + pose.flick * 5, 130, 150)), inside(head, turn(pose.sway * 3 + pose.nod * 5 - pose.flick * 3, 276, 150))],
  parts(head, pose) {
    const [l, r] = this.ears(head, pose)
    return [[GAJJU.body, NONE], [GAJJU.head, head], [GAJJU.left, l], [GAJJU.right, r], [GAJJU.tuft, head], [trunk(pose).whole, inside(head, [1, 0, 0, 1, slide(pose), 0])]]
  },
  draw(pen, head, pose, face) {
    const [l, r] = this.ears(head, pose)
    const skin = fade(pen, [20, 60, 380, 260], '#aac3e6', '#8ba8d4', '#7390c2')
    for (const [by, out, inner] of [[l, GAJJU.left, GAJJU.leftIn], [r, GAJJU.right, GAJJU.rightIn]])
      moved(pen, by, () => {
        paint(pen, out, skin, '#6480b3', 3)
        paint(pen, inner, fade(pen, [0, 80, 0, 220], '#f7bcc0', '#e89aa8'))
      })
    paint(pen, GAJJU.body, fade(pen, [80, 0, 330, 0], '#a3bde2', '#8ba8d4', '#6f8cbf'))
    paint(pen, oval(208, 402, 72, 78), 'rgba(226,236,252,0.5)')
    pose.arms.forEach((arm) => this.leg(pen, arm))
    // A scarf hides where the head turns on the body.
    pen.save()
    pen.translate(0, -14)
    paint(pen, 'M108 292C150 330 256 332 300 290L312 312C264 356 146 356 97 314Z', fade(pen, [104, 0, 306, 0], '#ffc94a', '#fbb02f', '#e08e1c'), '#c97a14', 2.5)
    paint(pen, 'M224 334L206 392L232 380L252 394L250 332Z', '#f3a427', '#c97a14', 2.5)
    paint(pen, 'M136 324l.1 0M168 336l.1 0M272 326l.1 0M228 360l.1 0', undefined, '#fff4d6', 9)
    paint(pen, oval(238, 334, 16, 14), '#ffc94a', '#c97a14', 2.5)
    pen.restore()
    pose.arms.forEach((arm) => this.foot(pen, arm))
    moved(pen, head, () => {
      const s = slide(pose)
      paint(pen, GAJJU.tuft, undefined, '#4f6796', 6)
      paint(pen, GAJJU.head, glow(pen, 168, 100, 200, '#bdd2ef', '#9cb7df', '#7f9ccc'), '#6480b3', 3)
      within(pen, GAJJU.head, () => blush(pen, '#ee6f86', [[134 + s * 0.6, 190, 21], [278, 192, 19]], face.blush))
      const eyes = { y: 146, h: 56, skin: '#8eaad6', iris: ['#1f1a2e', '#3f3560', '#7a68a8'], line: '#262038' }
      eye(pen, { ...eyes, x: 153 + s, w: 47, side: -1 }, face, pose)
      eye(pen, { ...eyes, x: 256 + s, w: 43, side: 1 }, face, pose)
      brow(pen, { x: 152 + s, y: 104, w: 36, side: -1, colour: '#4f6796', thick: 6 }, face)
      brow(pen, { x: 258 + s, y: 104, w: 33, side: 1, colour: '#4f6796', thick: 6 }, face)
      mouth(pen, { x: 249 + s, y: 214 + pose.open * 2, w: 42, h: 34, line: '#5a3558', teeth: 0 }, face, pose)
      const t = trunk(pose)
      pen.translate(s, 0)
      paint(pen, t.whole, glow(pen, 168 - s, 100, 200, '#bdd2ef', '#9cb7df', '#7f9ccc'))
      paint(pen, t.edges, undefined, '#6480b3', 3)
      paint(pen, t.folds, undefined, 'rgba(84,110,164,0.55)', 3)
      paint(pen, oval(t.tip[0], t.tip[1], 8, 5), '#e89aa8')
    })
  },
}

// ---------- The parakeet ----------

const MITHU = {
  body: 'M70 420C64 336 84 262 140 222H268C324 262 344 336 338 420Z',
  head: 'M98 146C94 78 142 38 204 38C266 38 314 78 310 146C310 212 270 256 204 256C138 256 98 212 98 146Z',
  crest: 'M182 50C178 38 168 31 154 30C162 38 160 46 164 58ZM218 50C222 40 232 33 246 33C238 40 238 47 234 58ZM190 50C186 36 192 26 206 19C216 29 214 40 214 50Z',
}

const mithu = {
  neck: [204, 262],
  /** Wings are arms with feathers for fingers. At rest they hang at the sides. */
  keys: {
    shoulder: [86, 292],
    rest: [112, 340, 114, 372, 184, 0, 0, 1, 0],
    talk: [114, 336, 114, 356, 132, 0, 0, 1, 0.3],
    show: [116, 334, 122, 314, 58, 0, 0, 1, 0.6],
    wide: [116, 336, 122, 318, 44, 0, 0, 1, 0.9],
    finger: [116, 334, 130, 302, 4, 0, 0, 1, 0],
    wave: [114, 334, 121, 302, 5, 0, 0, 1, 0.45],
    raise: 0,
  },
  feathers: (arm) => [-1.5, -0.5, 0.5, 1.5].map((u) => {
    const a = (u * (7 + 9 * arm.spread) * Math.PI) / 180,
      long = 54 - Math.abs(u) * 6
    return [[...onHand(arm, u * 11, 0), ...onHand(arm, u * 11 + Math.sin(a) * long, -Math.cos(a) * long)], 17]
  }),
  lines(arms) {
    return arms.flatMap((arm) => [[[...arm.shoulder, ...arm.elbow, ...arm.wrist], 54], ...this.feathers(arm)])
  },
  wing(pen, arm) {
    const { side, shoulder, elbow, wrist } = arm
    this.feathers(arm).forEach(([points, width], i) => {
      rod(pen, points, width + 5, '#15633f')
      rod(pen, points, width, ['#1f8a63', '#24946a', '#1f8a63', '#24946a'][i])
    })
    const bone = [...shoulder, ...elbow, ...wrist]
    // The shoulder has no edge, so the wing grows out of the body.
    rod(pen, [...between(shoulder, elbow, 0.45), ...elbow, ...wrist], 56, '#1f7a3c', 'butt')
    rod(pen, [...elbow, ...wrist], 56, '#1f7a3c')
    rod(pen, bone, 50, side < 0 ? '#45ad49' : '#389c44')
    // A folded wing lies over itself: the part in front gets its edge back, and the rows of feathers there make room.
    const far = limit((Math.hypot(shoulder[0] - wrist[0], shoulder[1] - wrist[1]) - 48) / 30, 0, 1)
    if (far < 1) {
      const front = [...elbow, ...wrist]
      rod(pen, front, 56, `rgba(31,122,60,${short(1 - far)})`)
      rod(pen, front, 50, side < 0 ? '#45ad49' : '#389c44')
    }
    // Rows of small feathers across the wing.
    const strong = pen.globalAlpha
    const across = (from, to, k) => {
      const [x, y] = between(from, to, k),
        d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1,
        [i, j] = [(to[0] - from[0]) / d, (to[1] - from[1]) / d]
      for (const u of [-15, 0, 15]) {
        pen.beginPath()
        pen.arc(x - j * u, y + i * u, 6.5, Math.atan2(j, i) - 1.4, Math.atan2(j, i) + 1.4)
        pen.strokeStyle = 'rgba(14,92,52,0.6)'
        pen.lineWidth = 3.5
        pen.stroke()
      }
    }
    pen.globalAlpha *= far
    across(shoulder, elbow, 0.5)
    pen.globalAlpha = strong
    across(elbow, onHand(arm, 0, -4), 0.8)
  },
  crest: (head, pose, face) => inside(head, turn(pose.flick * 5 - pose.sway * 3, 200, 56, 0, 5 - 5 * limit(0.4 + face.brow + pose.beat * 0.5, 0, 1))),
  parts(head, pose, face) {
    return [[MITHU.body, NONE], [MITHU.head, head], [MITHU.crest, this.crest(head, pose, face)]]
  },
  draw(pen, head, pose, face) {
    paint(pen, MITHU.body, fade(pen, [70, 0, 340, 0], '#a5dc52', '#8fd047', '#6cb63a'))
    paint(pen, [[164, 300], [204, 306], [244, 300], [144, 334], [184, 340], [224, 340], [264, 334], [164, 372], [204, 376], [244, 372]].map(([x, y]) => `M${x - 11} ${y}q11 13 22 0`).join(''), undefined, 'rgba(66,140,44,0.45)', 4)
    pose.arms.forEach((arm) => this.wing(pen, arm))
    moved(pen, this.crest(head, pose, face), () => paint(pen, MITHU.crest, fade(pen, [0, 0, 0, 58], '#a8e05a', '#58b944'), '#35963c', 2.5))
    moved(pen, head, () => {
      const s = slide(pose)
      paint(pen, MITHU.head, glow(pen, 166, 96, 210, '#b6ea66', '#86d24a', '#4fb045'))
      within(pen, MITHU.head, () => {
        // The ring this parakeet is named after: black under the chin and rose behind.
        paint(pen, 'M92 190C120 240 160 254 206 254C254 254 292 238 318 190', undefined, '#f0708c', 20)
        paint(pen, 'M96 172C124 226 160 240 206 240C254 240 288 224 314 172', undefined, '#2a2433', 8)
      })
      paint(pen, oval(150 + s, 142, 37, 40), 'rgba(240,250,190,0.75)')
      paint(pen, oval(256 + s, 142, 34, 39), 'rgba(240,250,190,0.7)')
      blush(pen, '#ff8a5c', [[132 + s * 0.6, 192, 21], [280 + s * 0.6, 192, 18]], face.blush)
      const eyes = { y: 142, h: 54, skin: '#a9d873', iris: ['#2a1408', '#8a3d10', '#f08a2c'], lashes: 0, line: '#2a2433' }
      eye(pen, { ...eyes, x: 152 + s, w: 47, side: -1 }, face, pose)
      eye(pen, { ...eyes, x: 256 + s, w: 43, side: 1 }, face, pose)
      brow(pen, { x: 150 + s, y: 95, w: 38, side: -1, colour: '#2c7d38', thick: 8 }, face)
      brow(pen, { x: 258 + s, y: 95, w: 35, side: 1, colour: '#2c7d38', thick: 8 }, face)
      this.beak(pen, 207 + s * 1.4, face, pose)
    })
  },
  /** Only the lower beak moves, as on a real parakeet with its head held still. */
  beak(pen, x, face, pose) {
    const o = limit(pose.open * face.mouth, 0, 1.15),
      d = o * 30,
      w = 33 * (1 + 0.14 * Math.max(0, pose.shape) * Math.min(1, o * 3) - 0.2 * Math.max(0, -pose.shape) * Math.min(1, o * 3)),
      e = face.smile
    pen.save()
    pen.translate(x, 0)
    paint(pen, `M-39 ${short(188 - e * 4)}q-8 ${short(-1 - e)} -11 ${short(-e * 9)}M39 ${short(188 - e * 4)}q8 ${short(-1 - e)} 11 ${short(-e * 9)}`, undefined, '#2c7d38', 4.5)
    if (d > 1) {
      const gap = new Path2D(`M-33 188H33L${w * 0.9} ${206 + d}Q0 ${246 + d} ${-w * 0.9} ${206 + d}Z`)
      paint(pen, gap, '#4a1020')
      within(pen, gap, () => paint(pen, oval(0, 228 + d * 0.85, w * 0.62, 6 + d * 0.62), fade(pen, [0, 200 + d, 0, 236 + d], '#ff9a9a', '#e0606e')))
    }
    const lower = new Path2D(`M${-w} ${198 + d}C${-w} ${246 + d} ${w} ${246 + d} ${w} ${198 + d}C${w * 0.8} ${222 + d} ${-w * 0.8} ${222 + d} ${-w} ${198 + d}Z`)
    paint(pen, lower, fade(pen, [0, 200 + d, 0, 238 + d], '#d8402f', '#a82a28'), '#8c1f24', 3)
    const upper = 'M-39 178C-40 146 40 146 39 178C38 204 20 212 9 232Q2 242 -4 231C-16 212 -38 204 -39 178Z'
    paint(pen, upper, glow(pen, -12, 166, 74, '#ff8a68', '#ee4b38', '#cc2f2c'), '#a02226', 3)
    paint(pen, 'M-24 170q6 -12 20 -12', undefined, 'rgba(255,235,220,0.75)', 5)
    paint(pen, 'M-12 176l.1 0M14 176l.1 0', undefined, '#8c1f24', 6)
    pen.restore()
  },
}

// ---------- The robot ----------

const box = (x, y, w, h, r) => `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${2 * r - w}q${-r} 0 ${-r} ${-r}v${2 * r - h}q0 ${-r} ${r} ${-r}Z`
const BITTU = {
  body: 'M108 424V340C108 304 132 288 170 286H238C276 288 300 304 300 340V424Z',
  neck: box(174, 238, 60, 60, 10),
  head: box(92, 66, 224, 186, 66),
  screen: box(116, 90, 184, 140, 46),
  ears: `${box(70, 126, 34, 66, 14)}${box(304, 126, 34, 66, 14)}`,
  mast: 'M198 70L200 38H208L210 70Z',
  bulb: oval(204, 30, 13),
}

const bittu = {
  neck: [204, 268],
  keys: { shoulder: [104, 330], rest: [132, 398, 66, 398, -46, 0.3, 0, -1, 0], talk: [138, 400, 88, 384, 10, 0, 0, 1, 0.4], show: [142, 388, 128, 330, 60, 0, 0, 1, 0.6], wide: [142, 392, 128, 346, 34, 0, 0, 1, 1] },
  grip: { count: 3, width: 13, long: 23, palm: 30 },
  lines(arms) {
    return arms.flatMap((arm) => [[[...arm.shoulder, ...arm.elbow, ...arm.wrist], 30], [[...arm.shoulder, ...arm.shoulder], 44], ...handRods(handOf(arm, this.grip))])
  },
  /** A ball at the shoulder, a hose, an orange sleeve of metal and a hand with three fingers. */
  arm(pen, arm) {
    const { side, shoulder, elbow, wrist } = arm,
      [light, dark] = side < 0 ? ['#ff9a78', '#f97a58'] : ['#f98562', '#e2694a']
    rod(pen, [...shoulder, ...elbow], 23, '#343c5c')
    rod(pen, [...shoulder, ...elbow], 17, '#5d6992')
    for (const k of [0.5, 0.68, 0.86]) rod(pen, [...between(shoulder, elbow, k), ...between(shoulder, elbow, k + 0.06)], 20, '#343c5c', 'butt')
    rod(pen, [...shoulder, ...shoulder], 45, '#b8452f')
    rod(pen, [...shoulder, ...shoulder], 39, dark)
    rod(pen, [shoulder[0] - 7, shoulder[1] - 8, shoulder[0] - 3, shoulder[1] - 10], 7, 'rgba(255,255,255,0.45)')
    paintHand(pen, handOf(arm, this.grip), side < 0 ? '#eef2fc' : '#dde4f4', '#7480a8')
    const sleeve = [...elbow, ...between(elbow, wrist, 0.86)]
    rod(pen, sleeve, 35, '#b8452f')
    rod(pen, sleeve, 29, light)
    rod(pen, [...between(elbow, wrist, 0.86), ...between(elbow, wrist, 0.93)], 33, '#ffd166', 'butt')
  },
  /** The antenna is a spring: it comes a little late. */
  spring: (head, pose) => inside(head, turn(pose.flick * 7 - pose.sway * 6, 204, 70)),
  parts(head, pose) {
    const top = this.spring(head, pose)
    return [[BITTU.body, NONE], [BITTU.neck, NONE], [BITTU.head, head], [BITTU.ears, head], [BITTU.mast, top], [BITTU.bulb, top]]
  },
  draw(pen, head, pose, face) {
    const edge = '#8c98bd'
    paint(pen, BITTU.neck, '#4a5478', '#343c5c', 3)
    paint(pen, 'M178 262H230M178 274H230', undefined, '#7480a8', 4)
    paint(pen, BITTU.body, fade(pen, [108, 0, 300, 0], '#ffffff', '#e8edf9', '#b9c4e0'), edge, 3)
    paint(pen, box(158, 322, 92, 62, 18), '#dfe5f5', edge, 3)
    // The light on the chest and the bulb shine with the voice.
    const heart = 'M204 372C180 356 182 336 194 336Q202 336 204 344Q206 336 214 336C226 336 228 356 204 372Z'
    paint(pen, heart, '#ff7d5c')
    paint(pen, heart, `rgba(255,226,150,${short(0.75 * pose.open)})`)
    paint(pen, 'M126 340l.1 0M126 400l.1 0M282 340l.1 0M282 400l.1 0', undefined, edge, 7)
    moved(pen, this.spring(head, pose), () => {
      if (pose.open) paint(pen, oval(204, 30, 26), glow(pen, 204, 30, 26, `rgba(255,214,110,${short(0.8 * pose.open)})`, 'rgba(255,214,110,0)'))
      paint(pen, BITTU.mast, '#7480a8')
      paint(pen, BITTU.bulb, glow(pen, 199, 25, 20, '#fff0b8', '#ffc94a', '#f29a2e'), '#c97a14', 2.5)
    })
    moved(pen, head, () => {
      const s = slide(pose)
      paint(pen, BITTU.ears, fade(pen, [0, 126, 0, 192], '#ff9a78', '#e8694a'), '#b8452f', 3)
      paint(pen, BITTU.head, glow(pen, 160, 100, 230, '#ffffff', '#eaeffa', '#b9c4e0'), edge, 3)
      paint(pen, 'M122 98Q136 78 164 78', undefined, '#ffffff', 7)
      paint(pen, BITTU.screen, fade(pen, [0, 90, 0, 230], '#263a6b', '#152242'), '#0e1832', 4)
      within(pen, BITTU.screen, () => {
        paint(pen, 'M116 90H214L150 232H100Z', 'rgba(255,255,255,0.05)')
        this.eyes(pen, s, face, pose)
        blush(pen, '#ff6f8a', [[140 + s, 188, 17], [276 + s, 188, 16]], face.blush * 0.8)
        this.voice(pen, 208 + s, face, pose)
      })
    })
    pose.arms.forEach((arm) => this.arm(pen, arm))
  },
  eyes(pen, s, face, pose) {
    for (const [x, w, side] of [[166 + s, 38, -1], [250 + s, 35, 1]]) {
      const W = (w / 2) * face.wide,
        H = 46 * face.wide,
        lid = Math.max(face.lid, pose.blink)
      const bend = face.slope * side * 19 * (1 - pose.blink),
        top = mix(-H * 0.68, H * 0.16, lid),
        under = mix(mix(H * 0.62, -H * 0.12, Math.min(1, face.low * 1.3)), H * 0.22, pose.blink)
      const shape = new Path2D()
      shape.moveTo(-W, 0)
      shape.bezierCurveTo(-W, top + Math.max(-4, bend), W, top + Math.max(-4, -bend), W, 0)
      shape.bezierCurveTo(W, under, -W, under, -W, 0)
      pen.save()
      pen.translate(x + pose.glance * 5, 146 + face.down * 5)
      paint(pen, shape, 'rgba(95,224,230,0.22)', 'rgba(95,224,230,0.22)', 13)
      paint(pen, shape, fade(pen, [0, -24, 0, 24], '#d6fffb', '#63e4e8'), '#7deef0', 4)
      const shine = limit(1 - pose.blink * 2.5, 0, 1) * limit(1.6 - face.low * 5, 0, 1)
      if (shine) paint(pen, oval(-W * 0.32, -H * 0.16, W * 0.26, W * 0.3), `rgba(255,255,255,${short(shine)})`)
      pen.restore()
      brow(pen, { x: x + pose.glance * 5, y: 112, w: 30, side, colour: '#63e4e8', thick: 3 }, face)
    }
  },
  /** A line of light that bends with the mood, and bars on it that rise with the voice. */
  voice(pen, x, face, pose) {
    const o = limit(pose.open * face.mouth, 0, 1.15),
      half = 34 * (1 + (pose.shape > 0 ? 0.25 : 0.4) * pose.shape * Math.min(1, o * 3)),
      at = (u) => 200 + face.smile * (6 - 13 * u * u)
    const line = `M${short(x - half)} ${short(at(1))}Q${short(x)} ${short(2 * at(0) - at(1))} ${short(x + half)} ${short(at(1))}`
    // The line gives way to the bars, or together they would look like a seam.
    const rest = limit(1 - o * 6, 0, 1)
    if (rest) paint(pen, line, undefined, `rgba(255,214,110,${short(rest * 0.25)})`, 11)
    if (rest) paint(pen, line, undefined, `rgba(255,214,110,${short(rest)})`, 5)
    if (rest === 1) return
    let bars = ''
    for (let i = -3; i <= 3; i++) {
      const u = i / 3,
        tall = o * 22 * (1 - 0.72 * u * u) * (0.85 + 0.15 * Math.cos(i * 2.4 + pose.shape * 3 + o * 5))
      bars += `M${short(x + u * half)} ${short(at(u) - tall)}V${short(at(u) + tall + 0.1)}`
    }
    paint(pen, bars, undefined, `rgba(255,214,110,${short(Math.min(0.25, o))})`, half * 0.3)
    paint(pen, bars, undefined, `rgba(255,214,110,${short(1 - rest)})`, half * 0.2)
  },
}

const FIGURES = { tara, kabir, gajju, mithu, bittu }

/** Draws a presenter from the waist up in a square of `size`, standing on its lower edge. Nothing is drawn outside the square. */
export function drawAvatar(pen, id, pose, { x, y, size }) {
  const figure = Object.hasOwn(FIGURES, id) ? FIGURES[id] : tara,
    zero = { open: 0, shape: 0, blink: 0, glance: 0, sway: 0, nod: 0, breath: 0, talk: 0, beat: 0, lead: 0, show: 0, finger: 0, wide: 0, wave: 0, wag: 0, flick: 0, shift: 0 }
  const full = { ...zero, ...pose },
    face = faceNow(full)
  full.tilt = (face.tilt + full.sway * 1.7) * (figure.calm ?? 1)
  full.arms = armsOf(full, face, figure.keys)
  const { sway, nod, breath, tilt } = full
  const head = turn(tilt, ...figure.neck, sway * 3, face.drop + nod * 6 - breath * 1.2)
  pen.save()
  pen.beginPath()
  pen.rect(x, y, size, size)
  pen.clip()
  pen.translate(x, y)
  pen.scale(size / 400, size / 400)
  pen.lineCap = pen.lineJoin = 'round'
  // The chest rises with each breath, from the lower edge.
  pen.transform(1, 0, 0, 1 + breath * 0.004, 0, -breath * 1.6)
  // The weight goes from one foot to the other.
  pen.transform(...turn(full.shift * 0.5, 204, 430))
  rim(pen, figure.parts(head, full, face), figure.lines(full.arms))
  figure.draw(pen, head, full, face)
  pen.restore()
}

/** The three numbers of a colour such as #fff or #aabbcc. */
function numbers(hex) {
  const h = hex.slice(1)
  return [0, 1, 2].map((i) => parseInt(h.length < 6 ? h[i] + h[i] : h.slice(i * 2, i * 2 + 2), 16))
}
const blend = (a, b, k) => {
  const [p, q] = [numbers(a), numbers(b)]
  return `rgb(${p.map((n, i) => Math.round(mix(n, q[i], k))).join(',')})`
}

/** Paints the column beside the film and the desk under it, in the film's own colours, on 1280 by 720. The film's place stays clear. `look` has bg, ink, accent, soft and pop. */
export function drawStudio(pen, look) {
  const { bg, ink } = look,
    // Films from before the art directions have only two colours.
    soft = look.soft ?? '#46506a',
    accent = look.accent ?? '#ff8a5c',
    pop = look.pop ?? '#5ce1e6'
  const { picture, desk } = STUDIO,
    wide = picture.x
  pen.save()
  pen.beginPath()
  pen.rect(0, 0, wide, 720)
  pen.rect(wide, desk, 1280 - wide, 720 - desk)
  pen.clip()
  pen.lineCap = pen.lineJoin = 'round'

  // The wall is the film's background, a little deeper, with a quiet arch behind the presenter.
  pen.fillStyle = fade(pen, [0, 0, 0, desk], blend(bg, soft, 0.3), blend(bg, soft, 0.5))
  pen.fillRect(0, 0, wide, desk)
  pen.save()
  pen.globalAlpha = 0.55
  paint(pen, 'M18 600V396C18 335 67 286 128 286S238 335 238 396V600Z', blend(bg, soft, 0.95))
  pen.restore()
  pen.save()
  pen.globalAlpha = 0.5
  paint(pen, 'M4 600V396C4 327 59 272 128 272S252 327 252 396V600', undefined, blend(bg, accent, 0.6), 3)
  pen.restore()
  // Paper lanterns: quiet, and only in colours of the film.
  for (const [x, y, r, colour] of [[72, 116, 24, accent], [176, 70, 17, pop], [136, 186, 11, blend(soft, ink, 0.25)]]) {
    pen.globalAlpha = 0.35
    paint(pen, `M${x} -4V${y - r}`, undefined, ink, 2)
    pen.globalAlpha = 0.85
    paint(pen, oval(x, y, r, r * 0.92), colour)
    pen.globalAlpha = 0.2
    paint(pen, `M${x} ${y - r}Q${x - r * 1.05} ${y} ${x} ${y + r * 0.9}M${x} ${y - r}Q${x + r * 1.05} ${y} ${x} ${y + r * 0.9}`, undefined, '#ffffff', 2)
    pen.globalAlpha = 1
  }
  const side = pen.createLinearGradient(wide - 16, 0, wide, 0)
  side.addColorStop(0, 'rgba(20,12,24,0)')
  side.addColorStop(1, 'rgba(20,12,24,0.16)')
  pen.fillStyle = side
  pen.fillRect(wide - 16, 0, 16, desk)

  // The desk: a light top edge and a deeper front, so the dark boxes of the captions stand out on every look.
  pen.fillStyle = fade(pen, [0, desk, 0, 720], blend(soft, accent, 0.18), blend(soft, '#1a1220', 0.3))
  pen.fillRect(0, desk, 1280, 720 - desk)
  pen.fillStyle = 'rgba(20,12,24,0.16)'
  pen.fillRect(0, desk + 10, 1280, 5)
  pen.fillStyle = 'rgba(255,255,255,0.38)'
  pen.fillRect(0, desk, 1280, 10)
  pen.restore()
}
