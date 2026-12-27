/** The numbers in a scene's code that a visitor may change on the home page. Only a number is ever replaced, never code. */
const KNOB = /\b(to|x|y|scale|rotation):\s*(-?(?:\d+\.?\d*|\.\d+))(?=[,}])/g
const LIMITS = { to: [0, 9_999_999], x: [-900, 900], y: [-900, 900], scale: [0, 4], rotation: [-720, 720] }

/** Every changeable number: { name, value, from, to }, with its place in the code. */
export const knobsOf = (code) =>
  [...String(code).matchAll(KNOB)].map((m) => {
    const to = m.index + m[0].length
    return { name: m[1], value: Number(m[2]), from: to - m[2].length, to }
  })

/** What one step of a drag or an arrow key is worth. */
export const stepOf = ({ name, value }) => (name === 'scale' ? 0.05 : name === 'to' ? Math.max(1, 10 ** Math.floor(Math.log10(Math.abs(value) || 1) - 1)) : name === 'rotation' ? 5 : 10)

/** The value kept inside what its kind allows, or undefined when it is not a number. */
export function fit(name, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  const [low, high] = LIMITS[name]
  return Math.round(Math.min(high, Math.max(low, value)) * 100) / 100
}

/** The code with one number changed, or undefined when there is no such number. */
export function turn(code, index, value) {
  const knob = Number.isInteger(index) ? knobsOf(code)[index] : undefined
  const next = knob && fit(knob.name, value)
  return next === undefined ? undefined : code.slice(0, knob.from) + next + code.slice(knob.to)
}

/** The movements that go on all through a scene, made much larger: [[index, value], ...]. */
export function exaggerate(code) {
  const inside = [...String(code).matchAll(/tl\.sway\([^{]*\{[^}]*\}/g)].map((m) => [m.index, m.index + m[0].length])
  return knobsOf(code).flatMap(({ name, value, from }, i) => {
    if (!inside.some(([a, b]) => from > a && from < b)) return []
    return [[i, fit(name, name === 'scale' ? 1 + (value - 1) * 7 : value * 6)]]
  })
}
