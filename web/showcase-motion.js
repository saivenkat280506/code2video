/**
 * How the turntable and the camera move. Pure functions of time: any moment can be asked for in any order,
 * and the moment at `length` is the moment at 0, so the film loops.
 */

export const MOTIONS = ['turntable', 'hero', 'details']
export const LENGTHS = [6, 10, 15]
const TURN = Math.PI * 2
/** The three-quarter view every film starts from. */
export const START = -0.55
/** A detail is shown a little to the right of straight ahead, which leaves room for its words. */
export const FACE = 0.38

const clamp = (x) => Math.min(1, Math.max(0, x))
/** 0 to 1 between a and b, starting and ending without speed or jerk. */
export const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * t * (t * (t * 6 - 15) + 10)
}
const mix = (a, b, t) => a + (b - a) * t
const around = (angle) => ((angle % TURN) + TURN) % TURN

/** How many details fit in a film of this length and can still be read. */
export const stopsFor = (length, points) => points.slice(0, length <= 6 ? 3 : length <= 10 ? 4 : 6)

/**
 * `points` are { at: [x, y, z] } after the product has been fitted to the turntable.
 * Answers { turn, height (of the camera, radians), distance (1 = the whole product), focus (0 to 1),
 * look (the point looked at, as an index, or -1), title (0 to 1), label (0 to 1), shown (the point to name) }.
 */
export function pose(motion, length, points, t) {
  const u = (((t % length) + length) % length) / length
  const frame = { turn: START, height: 0.24, distance: 1, focus: 0, shown: -1, label: 0, title: 1 }
  if (motion === 'hero') {
    const near = ease(0, 0.42, u) * (1 - ease(0.86, 1, u))
    frame.distance = mix(1.24, 0.96, near)
    frame.height = mix(0.04, 0.3, near)
    frame.turn = START - 0.5 + 0.5 * ease(0, 0.4, u) + TURN * ease(0.3, 0.78, u) - 0.5 * ease(0.86, 1, u)
    // The title is up across the loop: the end of one pass and the start of the next.
    frame.title = u < 0.5 ? 1 - ease(0.07, 0.15, u) : ease(0.72, 0.82, u)
    return frame
  }
  const stops = motion === 'details' ? stopsFor(length, points) : []
  if (!stops.length) {
    frame.turn = START + TURN * (length >= 15 ? 2 : 1) * u
    return frame
  }
  // Always turn the same way, one full circle in all.
  const order = stops
    .map((point, index) => {
      const [x, , z] = point.at
      const way = Math.hypot(x, z) < 0.08 ? FACE : FACE - Math.atan2(x, z)
      return { index, way: around(way - START) }
    })
    .sort((a, b) => a.way - b.way)
  const INTRO = 0.6, MOVE = 1, HOLD = 1.3, END = 1.2
  const unit = 1 / (INTRO + order.length * (MOVE + HOLD) + MOVE + END)
  let at = INTRO * unit, turned = 0
  const first = at
  for (const { index, way } of order) {
    const arrive = at + MOVE * unit, leave = arrive + HOLD * unit
    frame.turn += (way - turned) * ease(at, arrive, u)
    turned = way
    const near = ease(at + MOVE * unit * 0.6, arrive + HOLD * unit * 0.2, u) * (1 - ease(leave, leave + MOVE * unit * 0.6, u))
    if (near > frame.focus) Object.assign(frame, { focus: near, shown: index })
    at = leave
  }
  frame.turn += (TURN - turned) * ease(at, at + MOVE * unit, u)
  frame.label = frame.focus
  // The title leaves once, before the first stop, and comes back once, after the last.
  frame.title = 1 - ease(first * 0.3, first + MOVE * unit * 0.7, u) + ease(at, at + MOVE * unit, u)
  return frame
}

// ---------- A talking ad ----------

const nearest = (angle, to) => to + Math.atan2(Math.sin(angle - to), Math.cos(angle - to))
/** Up and down again between a and b, without a jerk. */
const swell = (a, b, x) => {
  const e = ease(a, b, x)
  return 4 * e * (1 - e)
}
/** How far the camera's eye goes from the middle of the product to the point it shows. */
const REACH = 0.56
/** While the voice speaks the camera never stands still: this much in each second. */
const DRIFT = { turn: 0.055, distance: -0.008 }

/**
 * The film of an ad, from the times of its voice. `lines` have a point each (an index, or null), `times` come from
 * timesOf in showcase-ad-spec.js, and a point may have `views`, from where the studio sees it best (viewsOf in showcase-stage.js).
 * Answers a function from a time to a frame. Every shot is added to the one before it, so nothing ever jumps.
 */
export function adFilm(lines, times, points) {
  const { said, total } = times, last = lines.length - 1
  const moves = [], names = []
  let now = { turn: START - 0.5, height: 0.07, distance: 0.93, focus: 0, lift: 0.0, x: 0, y: 0, z: 0 }
  const first = { ...now }
  const go = (from, to, next, back = 0) => {
    const by = {}
    for (const key of Object.keys(next)) by[key] = next[key] - now[key]
    moves.push({ from, to, by, back })
    now = { ...now, ...next }
  }
  let free = 0, side = 1, title = Infinity
  lines.forEach(({ point }, i) => {
    const start = said[i].from
    const spot = points[point]
    if (i === last) {
      // Pulls back, turns all the way round if there is time, and ends on the view that every film starts from.
      const from = i ? Math.max(free, start - 0.8) : 0, end = Math.max(from + 1.4, Math.min(from + 3.4, total - 0.7))
      const drifted = DRIFT.turn * end
      let turn = nearest(START - drifted, now.turn)
      while (turn - now.turn < 1.4) turn += TURN
      if (turn - now.turn > (end - from) * 1.35) turn -= TURN
      go(from, Math.min(end, from + 2.1), { height: 0.2, distance: 1.1 - DRIFT.distance * end, focus: 0, lift: 0.03 })
      go(from, end, { turn })
      title = from
      return
    }
    // The moment in the middle of a shot is the one that is composed; the drift passes through it.
    const mid = (said[i].from + said[i].to) / 2
    const settle = (shot) => ({ ...shot, turn: shot.turn - DRIFT.turn * mid, distance: shot.distance - DRIFT.distance * mid })
    if (spot) {
      const [x, y, z] = spot.at, [right, left] = spot.views ?? []
      // The details stand right and left in turn, unless one side hides them.
      if (right && Math.abs(right.cost - left.cost) > 0.25) side = right.cost < left.cost ? 1 : -1
      const view = side > 0 ? right : left
      const out = Math.hypot(x, z)
      const turn = view?.turn ?? (out < 0.08 ? 0 : -Math.atan2(x, z)) + FACE * side
      const height = view?.height ?? (y > 1.5 && out < 0.75 ? 0.5 : 0.2)
      const shot = settle({ turn, height, distance: 0.6, focus: REACH, lift: -0.035, x, y, z })
      shot.turn = nearest(shot.turn, now.turn)
      const far = Math.abs(shot.turn - now.turn)
      const to = start + 0.55, from = Math.min(to - 0.4, Math.max(free, to - Math.min(1.75, 1.2 + far * 0.2)))
      // From one detail to the next it leans back a little on the way.
      go(from, to, shot, i > 1 || now.focus ? 0.05 + 0.05 * Math.min(2, far) : 0)
      if (names.length) names.at(-1).to = Math.min(names.at(-1).to, from + 0.3)
      names.push({ index: point, from: start - 0.05, to: Infinity, side })
      side = -side
      free = to + 0.35
    } else if (i) {
      // Nothing to point at: another side of the whole product.
      const shot = settle({ turn: now.turn + DRIFT.turn * mid + 1.5, height: i % 2 ? 0.34 : 0.12, distance: 0.84, focus: 0, lift: -0.01 })
      go(Math.max(free, start - 0.7), start + 1.5, shot)
      free = start + 1.5
    } else {
      go(0, Math.max(2.6, said[0].to + 0.5), { ...settle({ turn: START + 0.1, distance: 0.84 }), height: 0.2, lift: -0.01 })
      free = Math.max(0.5, said[0].to - 1.4)
    }
  })
  if (names.length) names.at(-1).to = Math.min(names.at(-1).to, title + 0.3)

  const shows = Math.max(0, Math.min(title + 0.85, total - 1.3))
  return (t) => {
    t = Math.min(total, Math.max(0, t))
    const s = { ...first }
    s.turn += DRIFT.turn * t
    s.distance += DRIFT.distance * t
    for (const { from, to, by, back } of moves) {
      const part = ease(from, to, t)
      for (const key in by) s[key] += by[key] * part
      if (back) s.distance += back * swell(from, to, t)
    }
    const frame = { turn: s.turn, height: s.height, distance: s.distance, focus: clamp(s.focus / REACH), aim: [s.x, s.y, s.z], reach: s.focus, push: 0, lift: s.lift, shown: -1, label: 0, side: 1, title: ease(shows, shows + 0.9, t), top: 0.14, room: ease(title, title + 2.1, t) }
    for (const { index, from, to, side } of names) {
      const label = ease(from, from + 0.55, t) * (1 - ease(to - 0.35, to, t))
      if (label > 0) Object.assign(frame, { shown: index, label, side })
    }
    return frame
  }
}

// ---------- The camera ----------

export const FOV = 24
const slope = Math.tan((FOV * Math.PI) / 360)

/** A place on the turntable after it has turned. */
export const turnedBy = ([x, y, z], turn) => [x * Math.cos(turn) + z * Math.sin(turn), y, z * Math.cos(turn) - x * Math.sin(turn)]

/**
 * Where the camera stands for a frame: { eye, target, lift }. `fit` is { radius, height, deck } of the product on its table,
 * `spot` the named point on the table, if any. `lift` moves the picture down, as a share of its height.
 */
export function cameraFor(frame, fit, spot, aspect) {
  // Far enough for the whole table and product, with room above for the title.
  const tall = fit.height + 0.16
  // In a tall picture the title of an ad stands lower, clear of a Reel's own words, so a tall product steps back for it.
  const room = aspect < 1 ? frame.room ?? 0 : 0
  const half = Math.max((tall / 2 + fit.deck * Math.sin(frame.height) * 0.8) * (1.3 + 0.3 * room), (fit.deck * 1.08) / aspect)
  let distance = (half / slope) * frame.distance + fit.deck * 0.5
  let target = [0, fit.height / 2 - 0.08, 0]
  const aim = frame.aim ?? spot
  if (aim) {
    const place = turnedBy(aim, frame.turn), reach = frame.reach ?? frame.focus * 0.32
    target = target.map((v, i) => v + (place[i] - v) * reach)
    distance *= 1 - (frame.push ?? 0.13 * frame.focus)
  }
  return {
    eye: [0, target[1] + Math.sin(frame.height) * distance, Math.cos(frame.height) * distance],
    target,
    // Sits a little low, under the title.
    lift: (frame.lift ?? 0.058 * (1 - frame.focus)) + 0.015 * room,
  }
}

/** Where a place on the turntable is in the picture: x and y from 0 to 1, from its top left corner. */
export function project(place, frame, { eye, target, lift }, aspect) {
  const less = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const unit = (a) => a.map((v) => v / Math.hypot(...a))
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const ahead = unit(less(target, eye)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead)
  const to = less(turnedBy(place, frame.turn), eye), deep = dot(to, ahead) * slope
  return { x: (dot(to, right) / (deep * aspect) + 1) / 2, y: (1 - dot(to, up) / deep) / 2 + lift }
}
