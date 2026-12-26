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
const FACE = 0.38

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
