/**
 * What a 3D showcase is, and the one place that checks it. No three.js here, so a server can import it too.
 *
 * A showcase is plain data, never code:
 * {
 *   "title": "Aarav One",                  // up to 40 characters, any script
 *   "line": "Sound that stays with you",   // tagline, up to 70
 *   "backdrop": { "from": "#f3ede4", "to": "#c9bcaa" },   // top and bottom colour
 *   "parts": [ part, ... ],                // 1 to 60
 *   "points": [ { "label": "Soft cushions", "at": [x, y, z] } ]   // up to 6 details to stop at
 * }
 *
 * Space: y is up, the front faces +z. Units are free, the studio fits the whole product to the turntable.
 *
 * Every part: { "shape", "at": [x,y,z], "turn": [x,y,z] in degrees, "scale": [x,y,z],
 *               "color": "#rrggbb", "finish": matte | gloss | metal | brushed | glass | rubber | fabric | glow,
 *               "mirror": "x" | "y" | "z" | "xz" ...  (also draw its reflection across those planes through the origin),
 *               "ring": { "count": 2-36, "axis": "x"|"y"|"z", "about": [x,y,z] }  (copies around a circle) }
 *
 * Shapes:
 *   box       size [w,h,d], round (corner radius)
 *   cylinder  r, h, top (radius at the top, 0 makes a cone), round (edge radius)
 *   sphere    r
 *   torus     r, thick, arc (degrees, 10 to 360); it lies in the x-y plane
 *   lathe     profile [[radius, y], ...] spun around y, smooth
 *   extrude   outline [[x, y], ...] pushed along z: depth, bevel, smooth,
 *             taper (width along z at the top, as a share of the bottom), pinch (0 to 0.6, narrows both ends along x)
 *   tube      path [[x,y,z], ...], r, smooth, closed
 * In profile, outline and path, a last extra 1 keeps that point a sharp corner when smooth is true.
 */

export const LIMITS = { parts: 60, pieces: 240, points: 6, profile: 64, path: 40, ring: 36, reach: 20, title: 40, line: 70, label: 28 }
export const SHAPES = ['box', 'cylinder', 'sphere', 'torus', 'lathe', 'extrude', 'tube']
export const FINISHES = ['matte', 'gloss', 'metal', 'brushed', 'glass', 'rubber', 'fabric', 'glow']
const COLOUR = /^#[0-9a-f]{6}$/i

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

/** The area inside a ring of points: positive when they go anticlockwise. */
const area = (points) => points.reduce((sum, [x, y], i) => {
  const [nx, ny] = points[(i + 1) % points.length]
  return sum + (x * ny - nx * y) / 2
}, 0)

/** Answers { ok, spec, problems }. A bad value gets a default and a problem; a bad part is left out. */
export function checkShowcase(input) {
  const problems = []
  const say = (words) => problems.length < 40 && problems.push(words)
  if (typeof input === 'string') {
    try {
      input = JSON.parse(input)
    } catch {
      return { ok: false, spec: null, problems: ['The showcase is not valid JSON.'] }
    }
  }
  if (!isObject(input)) return { ok: false, spec: null, problems: ['The showcase must be a JSON object.'] }

  const number = (value, fallback, min, max, name) => {
    if (value === undefined) return fallback
    const n = Number(value)
    if (typeof value === 'boolean' || value === null || !Number.isFinite(n)) {
      say(`${name} is not a number.`)
      return fallback
    }
    if (n < min || n > max) say(`${name} must be between ${min} and ${max}.`)
    return Math.min(max, Math.max(min, n))
  }
  const vector = (value, fallback, min, max, name) => {
    if (value === undefined) return [...fallback]
    if (!Array.isArray(value) || value.length !== fallback.length) {
      say(`${name} needs ${fallback.length} numbers.`)
      return [...fallback]
    }
    return value.map((v, i) => number(v, fallback[i], min, max, name))
  }
  const words = (value, fallback, max, name) => {
    if (value === undefined) return fallback
    if (typeof value !== 'string') {
      say(`${name} must be text.`)
      return fallback
    }
    const all = [...value.replace(/\s+/g, ' ').trim()]
    if (all.length > max) say(`${name} is longer than ${max} characters and was cut.`)
    return all.slice(0, max).join('')
  }
  const colour = (value, fallback, name) => {
    if (value === undefined) return fallback
    if (typeof value === 'string' && /^#[0-9a-f]{3}$/i.test(value)) value = '#' + [...value.slice(1)].map((c) => c + c).join('')
    if (typeof value === 'string' && COLOUR.test(value)) return value.toLowerCase()
    say(`${name} must be a colour like #c0ffee.`)
    return fallback
  }
  const list = (value, size, least, most, name) => {
    if (!Array.isArray(value) || value.length < least) {
      say(`${name} needs at least ${least} points.`)
      return null
    }
    if (value.length > most) say(`${name} has more than ${most} points; the rest were left out.`)
    const out = []
    for (const point of value.slice(0, most)) {
      if (!Array.isArray(point) || point.length < size || !point.slice(0, size).every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= LIMITS.reach)) {
        say(`${name} has a point that is not ${size} numbers within ${LIMITS.reach}.`)
        return null
      }
      const next = point.slice(0, size + 1).map(Number)
      // A point on top of the one before it gives a line no direction.
      if (!out.length || next.slice(0, size).some((v, k) => Math.abs(v - out.at(-1)[k]) > 1e-4)) out.push(next)
    }
    if (out.length < least) {
      say(`${name} needs at least ${least} different points.`)
      return null
    }
    return out
  }

  const backdrop = isObject(input.backdrop) ? input.backdrop : {}
  const spec = {
    title: words(input.title, '', LIMITS.title, 'title'),
    line: words(input.line ?? input.tagline, '', LIMITS.line, 'line'),
    backdrop: { from: colour(backdrop.from, '#f4f1ec', 'backdrop.from'), to: colour(backdrop.to, '#cfc8bd', 'backdrop.to') },
    parts: [],
    points: [],
  }

  const parts = Array.isArray(input.parts) ? input.parts : []
  if (!parts.length) say('parts must be a list of at least one part.')
  if (parts.length > LIMITS.parts) say(`Only ${LIMITS.parts} parts are allowed; the rest were left out.`)
  let pieces = 0
  parts.slice(0, LIMITS.parts).forEach((raw, i) => {
    const name = `part ${i + 1}`
    if (!isObject(raw)) return say(`${name} is not an object.`)
    if (!SHAPES.includes(raw.shape)) return say(`${name}: unknown shape. Use one of ${SHAPES.join(', ')}.`)
    const size = (value, fallback, key) => number(value, fallback, 0.001, LIMITS.reach, `${name}: ${key}`)
    const part = {
      shape: raw.shape,
      at: vector(raw.at ?? raw.position, [0, 0, 0], -LIMITS.reach, LIMITS.reach, `${name}: at`),
      turn: vector(raw.turn ?? raw.rotation, [0, 0, 0], -360, 360, `${name}: turn`),
      scale: vector(raw.scale, [1, 1, 1], 0.01, 10, `${name}: scale`),
      color: colour(raw.color ?? raw.colour, '#8a8a8a', `${name}: color`),
      finish: 'matte',
      mirror: '',
      ring: null,
    }
    if (raw.finish !== undefined) {
      if (FINISHES.includes(raw.finish)) part.finish = raw.finish
      else say(`${name}: unknown finish. Use one of ${FINISHES.join(', ')}.`)
    }
    if (raw.mirror !== undefined) {
      if (typeof raw.mirror === 'string' && /^[xyz]{1,3}$/.test(raw.mirror)) part.mirror = [...new Set(raw.mirror)].join('')
      else say(`${name}: mirror must be letters from x, y, z.`)
    }
    if (raw.ring !== undefined) {
      const ring = isObject(raw.ring) ? raw.ring : {}
      part.ring = {
        count: Math.round(number(ring.count, 2, 2, LIMITS.ring, `${name}: ring.count`)),
        axis: ['x', 'y', 'z'].includes(ring.axis) ? ring.axis : 'y',
        about: vector(ring.about, [0, 0, 0], -LIMITS.reach, LIMITS.reach, `${name}: ring.about`),
      }
    }
    const smooth = raw.smooth === true
    if (part.shape === 'box') {
      part.size = vector(raw.size, [1, 1, 1], 0.001, LIMITS.reach, `${name}: size`)
      part.round = number(raw.round, Math.min(...part.size) * 0.12, 0, Math.min(...part.size) / 2, `${name}: round`)
    } else if (part.shape === 'cylinder') {
      part.r = size(raw.r, 0.5, 'r')
      part.h = size(raw.h, 1, 'h')
      part.top = number(raw.top, part.r, 0, LIMITS.reach, `${name}: top`)
      const most = Math.min(part.h / 2, Math.max(part.r, part.top) * 0.9)
      part.round = number(raw.round, Math.min(most, part.r * 0.08), 0, most, `${name}: round`)
    } else if (part.shape === 'sphere') {
      part.r = size(raw.r, 0.5, 'r')
    } else if (part.shape === 'torus') {
      part.r = size(raw.r, 0.5, 'r')
      part.thick = size(raw.thick, 0.1, 'thick')
      part.arc = number(raw.arc, 360, 10, 360, `${name}: arc`)
    } else if (part.shape === 'lathe') {
      part.profile = list(raw.profile, 2, 2, LIMITS.profile, `${name}: profile`)
      if (!part.profile) return
      if (part.profile.some(([r]) => r < 0)) say(`${name}: a profile radius is below 0.`)
      for (const point of part.profile) point[0] = Math.max(0, point[0])
      if (part.profile.every(([r]) => r < 1e-4)) return say(`${name}: the profile lies on the axis, so there is nothing to see.`)
      // Written top to bottom it would come out inside out, so it is turned round.
      const loop = [[0, part.profile[0][1]], ...part.profile, [0, part.profile.at(-1)[1]]]
      if (area(loop) < -1e-6) part.profile.reverse()
      part.smooth = smooth
    } else if (part.shape === 'extrude') {
      part.outline = list(raw.outline, 2, 3, LIMITS.profile, `${name}: outline`)
      if (!part.outline) return
      if (Math.abs(area(part.outline)) < 1e-4) return say(`${name}: the outline encloses no area.`)
      part.depth = size(raw.depth, 0.2, 'depth')
      part.bevel = number(raw.bevel, part.depth * 0.15, 0, part.depth / 2, `${name}: bevel`)
      part.taper = number(raw.taper, 1, 0.1, 2, `${name}: taper`)
      part.pinch = number(raw.pinch, 0, 0, 0.6, `${name}: pinch`)
      part.smooth = smooth
    } else {
      part.path = list(raw.path, 3, 2, LIMITS.path, `${name}: path`)
      if (!part.path) return
      part.r = size(raw.r, 0.05, 'r')
      part.smooth = raw.smooth !== false
      part.closed = raw.closed === true
    }
    const copies = (part.ring?.count ?? 1) * 2 ** part.mirror.length
    if (pieces + copies > LIMITS.pieces) return say(`${name}: too many copies; the limit is ${LIMITS.pieces} pieces in all.`)
    pieces += copies
    spec.parts.push(part)
  })

  if (input.points !== undefined && !Array.isArray(input.points)) say('points must be a list.')
  const points = Array.isArray(input.points) ? input.points : []
  if (points.length > LIMITS.points) say(`Only ${LIMITS.points} points are allowed; the rest were left out.`)
  points.slice(0, LIMITS.points).forEach((raw, i) => {
    const name = `point ${i + 1}`
    const label = words(raw?.label, '', LIMITS.label, `${name}: label`)
    if (!label || !Array.isArray(raw?.at) || raw.at.length !== 3) return say(`${name} needs a label and at [x,y,z].`)
    spec.points.push({ label, at: vector(raw.at, [0, 0, 0], -LIMITS.reach, LIMITS.reach, `${name}: at`) })
  })

  return { ok: spec.parts.length > 0, spec, problems }
}
