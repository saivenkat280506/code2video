/** Ink in a tank of water: the Navier-Stokes equations on a grid, after Jos Stam's "Stable Fluids" (1999). */
import { graphics, SHARP } from './sim-gl.js'

/** The height of the tank in centimetres. It only turns the numbers of the grid into numbers for people. */
const TALL = 40
const NEAR = `uniform vec2 size; `
const CARRY = `${SHARP}uniform sampler2D speed, what; uniform float dt, keep, shape;
void main(){ vec2 bend = vec2(1. / shape, 1.), half_ = uv - .5 * dt * texture(speed, uv).xy * bend; o = vec4(sharp(what, uv - dt * texture(speed, half_).xy * bend).xy * keep, 0., 1.); }`
// Ink fades slowly, and faster where the tank gets full, so the water never turns into fog.
const FLOW = `${SHARP}uniform sampler2D speed, what; uniform float dt, fade, shape;
void main(){ vec2 bend = vec2(1. / shape, 1.), half_ = uv - .5 * dt * texture(speed, uv).xy * bend; vec3 c = max(sharp(what, uv - dt * texture(speed, half_).xy * bend).rgb, 0.); float edge = smoothstep(.07, 0., min(uv.y, 1. - uv.y)); o = vec4(min(c * exp(-dt * (fade + edge * .9)) - dt * .006, 5.), 1.); o.rgb = max(o.rgb, 0.); }`
const PUSH = `uniform sampler2D what; uniform vec2 at, back; uniform vec3 add; uniform float wide, shape;
void main(){ vec2 bend = vec2(shape, 1.), d = (uv - at) * bend, e = back * bend; d += e * clamp(-dot(d, e) / max(dot(e, e), 1e-9), 0., 1.); o = vec4(texture(what, uv).xyz + add * exp(-dot(d, d) / wide), 1.); }`
// Ink is heavier than water and pulls it down, or lighter and lifts it.
const SINK = `uniform sampler2D speed, ink; uniform float pull;
void main(){ vec2 v = texture(speed, uv).xy; v.y -= pull * dot(texture(ink, uv).rgb, vec3(.333)); o = vec4(clamp(v, -4., 4.), 0., 1.); }`
const SPIN = `${NEAR}uniform sampler2D speed;
void main(){ float l = texture(speed, uv - vec2(size.x, 0.)).y, r = texture(speed, uv + vec2(size.x, 0.)).y, b = texture(speed, uv - vec2(0., size.y)).x, t = texture(speed, uv + vec2(0., size.y)).x; o = vec4(.5 * (r - l - t + b), 0., 0., 1.); }`
// Small whirls fade on a coarse grid, so they are given back a little of their turn.
const WHIRL = `${NEAR}uniform sampler2D speed, spin; uniform float amount, dt;
void main(){ float l = abs(texture(spin, uv - vec2(size.x, 0.)).x), r = abs(texture(spin, uv + vec2(size.x, 0.)).x), b = abs(texture(spin, uv - vec2(0., size.y)).x), t = abs(texture(spin, uv + vec2(0., size.y)).x);
vec2 f = .5 * vec2(t - b, l - r); f /= length(f) + 1e-3; o = vec4(texture(speed, uv).xy + f * amount * texture(spin, uv).x * dt, 0., 1.); }`
// Thick liquid drags its neighbours along: every pass brings a point closer to the speed around it.
const RUB = `${NEAR}uniform sampler2D speed, start; uniform float thick;
void main(){ vec2 sum = texture(speed, uv - vec2(size.x, 0.)).xy + texture(speed, uv + vec2(size.x, 0.)).xy + texture(speed, uv - vec2(0., size.y)).xy + texture(speed, uv + vec2(0., size.y)).xy; o = vec4((texture(start, uv).xy + thick * sum) / (1. + 4. * thick), 0., 1.); }`
const SPREAD = `${NEAR}uniform sampler2D speed;
void main(){ vec2 c = texture(speed, uv).xy; float l = texture(speed, uv - vec2(size.x, 0.)).x, r = texture(speed, uv + vec2(size.x, 0.)).x, b = texture(speed, uv - vec2(0., size.y)).y, t = texture(speed, uv + vec2(0., size.y)).y;
if (uv.x < size.x) l = -c.x; if (uv.x > 1. - size.x) r = -c.x; if (uv.y < size.y) b = -c.y; if (uv.y > 1. - size.y) t = -c.y;
o = vec4(.5 * (r - l + t - b), 0., 0., 1.); }`
const PRESS = `${NEAR}uniform sampler2D press, spread;
void main(){ o = vec4((texture(press, uv - vec2(size.x, 0.)).x + texture(press, uv + vec2(size.x, 0.)).x + texture(press, uv - vec2(0., size.y)).x + texture(press, uv + vec2(0., size.y)).x - texture(spread, uv).x) * .25, 0., 0., 1.); }`
const SETTLE = `${NEAR}uniform sampler2D press, speed;
void main(){ vec2 g = .5 * vec2(texture(press, uv + vec2(size.x, 0.)).x - texture(press, uv - vec2(size.x, 0.)).x, texture(press, uv + vec2(0., size.y)).x - texture(press, uv - vec2(0., size.y)).x); o = vec4(texture(speed, uv).xy - g, 0., 1.); }`
// A small summary for the measurements: the fastest flow, the strongest whirl and the ink in each part of the tank.
const SUM = `${NEAR}uniform sampler2D speed, spin, ink;
void main(){ float fast = 0., turn = 0., full = 0.; for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) { vec2 at = uv + (vec2(i, j) - 2.) * .2 * size; fast = max(fast, length(texture(speed, at).xy)); turn = max(turn, abs(texture(spin, at).x)); full += dot(1. - exp(-texture(ink, at).rgb), vec3(.333)) / 25.; } o = vec4(fast, turn, full, 1.); }`
// The ink takes colours out of the light behind the tank. Dense ink also shows its own lit side and throws a shadow.
const SHOW = `uniform sampler2D ink; uniform vec2 size; uniform float shape;
float much(vec2 at){ return dot(texture(ink, at).rgb, vec3(.4)); }
void main(){ vec3 a = texture(ink, uv).rgb; float thick = much(uv); vec2 d = (uv - vec2(.5, .62)) * vec2(1.1, 1.); vec3 lamp = mix(vec3(1., .985, .95), vec3(.6, .78, .86), smoothstep(.05, .8, length(d))); lamp *= mix(.8, 1., smoothstep(-.15, .45, uv.y));
vec2 step_ = vec2(-.45 / shape, .9) * .0075; float over = 0.; for (int i = 1; i < 19; i++) over += much(uv + step_ * float(i) * (.45 + .025 * float(i))) * .072;
vec2 s = size * 1.5; vec2 g = vec2(much(uv + vec2(s.x, 0.)) - much(uv - vec2(s.x, 0.)), much(uv + vec2(0., s.y)) - much(uv - vec2(0., s.y))); vec3 n = normalize(vec3(-g * 2.2, 1.)); float side = dot(n, normalize(vec3(-.45, .8, .75)));
float lit = clamp(exp(-over * .85) * 1.05 + (side - .62) * .7, .1, 1.55); float most = max(a.r, max(a.g, a.b)) + 1e-4; vec3 own = exp(-a / most * 2.3); float full = 1. - exp(-thick * 1.5);
vec3 through = lamp * exp(-a * 1.15) * (1. - .16 * (1. - exp(-over))); vec3 c = mix(through, own * lit * 1.02 + .05 * pow(max(side, 0.), 12.), full * .74);
float top = 1. - uv.y; c = mix(c, vec3(1.), .5 * smoothstep(.006, .0, abs(top - .012))); c *= mix(.9, 1., smoothstep(.0, .014, top)); vec2 m = uv - .5; c *= 1. - .5 * dot(m, m); o = vec4(c, 1.); }`

/** Inks that stay clean where they mix: indigo, magenta and sea green. */
const INKS = [[0.1, 0.13, 0.62], [0.86, 0.06, 0.42], [0.02, 0.56, 0.6]]
/** What an ink of this colour takes out of white light. */
const dye = (colour) => {
  const takes = colour.map((c) => -Math.log(Math.min(1, 0.05 + 0.95 * c))), most = Math.max(...takes, 0.6)
  return takes.map((c) => c / most)
}

export const info = {
  name: 'Ink in water',
  about: 'Drag through the water to pour ink and stir. Make the liquid thicker and the swirls die, as in honey.',
  science: 'The liquid follows the Navier-Stokes equations: ink is carried along, whirls spin on, and pressure keeps the water from piling up. Heavy ink pulls the water down with it, and that makes the mushroom shapes. It is a flat slice of a tank on a coarse grid, small whirls get a little help, and old ink fades so that the water stays clear.',
  controls: [
    { id: 'thick', label: 'Thickness', min: 0, max: 100, step: 1, start: 4, unit: '%' },
    { id: 'weight', label: 'The ink', min: -1, max: 1, step: 1, start: 1, unit: '', options: [{ value: 1, label: 'Sinks' }, { value: 0, label: 'Drifts' }, { value: -1, label: 'Rises' }] },
  ],
}

export function fluid(canvas, detail = 1) {
  const kit = graphics(canvas)
  if (!kit) return
  const [carry, flow, push, sink, spin, whirl, rub, spread, press, settle, sum, show] = [CARRY, FLOW, PUSH, SINK, SPIN, WHIRL, RUB, SPREAD, PRESS, SETTLE, SUM, SHOW].map(kit.program)
  const shape = canvas.width / canvas.height
  const tall = Math.round(200 * detail ** 0.6), wide = Math.round(tall * shape)
  const speed = kit.pair(wide, tall), pressure = kit.pair(wide, tall), ink = kit.pair(canvas.width, canvas.height)
  const turn = kit.surface(wide, tall), apart = kit.surface(wide, tall), start = kit.surface(wide, tall), brief = kit.surface(32, 18), reader = kit.reader(brief)
  const size = speed.now.size
  let drops = [], next = 0, count = 0, asked = 0, fast = 0, whirls = 0, full = 0, seen = { fast: 0, whirls: 0, full: 0 }
  /** `back` is the way to where a stroke came from, so that a quick one is a line and not a row of dots. */
  function splat(at, force, colour, amount, width, back = [0, 0]) {
    push(speed.next, { what: speed.now, at, back, add: [...force, 0], wide: width, shape })
    speed.swap()
    if (!amount) return
    push(ink.next, { what: ink.now, at, back, add: dye(colour).map((c) => c * amount), wide: width, shape })
    ink.swap()
  }
  /** Without a voice, ink drops into the tank by itself, on the side from which it can sink or rise. */
  function drip(dt, t, weight) {
    if ((next -= dt) < 0) {
      next = 1.5 + Math.random() * 1.3
      const spot = [0.2, 0.62, 0.4, 0.8, 0.3, 0.7, 0.5][count % 7]
      drops.push({ x: spot + (Math.random() - 0.5) * 0.12, left: 0.5 + Math.random() * 0.5, big: 0.0006 + Math.random() * 0.0009, colour: INKS[count++ % INKS.length] })
    }
    const way = weight < 0 ? 1 : -1
    for (const drop of drops) {
      drop.left -= dt
      splat([drop.x + 0.006 * Math.sin(t * 5), weight < 0 ? 0.08 : 0.92], [0, way * 3.2 * dt], drop.colour, 9 * dt, drop.big)
    }
    drops = drops.filter((drop) => drop.left > 0)
  }
  return {
    touch({ x, y, dx, dy }, colour) {
      const push = Math.min(14, 0.8 / (Math.hypot(dx, dy) + 1e-6))
      splat([x, y], [dx * push, dy * push], colour, Math.min(0.32, 0.12 + 6 * Math.hypot(dx, dy)), 0.0009, [dx, dy])
    },
    /** A voice blows ink up from below: louder is stronger, higher leans further, and breath without tone is a wide mist. */
    step(dt, t, { loud, tone, breath, colour, voice }, { thick, weight }) {
      const honey = (thick / 100) ** 2
      if (!voice) drip(dt, t, weight)
      else if (loud > 0.03) {
        const lean = Math.sin(t * 2.1) * 0.55 + tone * 0.5, force = (breath ? 5 : 9 + 26 * loud ** 1.6) * dt
        splat([0.5 + Math.sin(t * 1.3) * 0.05, 0.1], [force * lean * 0.5, force * 0.55], colour, loud * dt * (breath ? 2.5 : 15), breath ? 0.012 : 0.0004 + 0.0006 * loud)
        // Only a loud, high voice is a shout. It also pushes out from the middle.
        if (!breath && loud > 0.72 && tone > 0.3)
          for (const side of [-1, 1]) splat([0.5 + side * 0.07, 0.48], [side * 24 * loud * dt, Math.sin(t * 9) * 15 * dt], colour, 1.6 * dt, 0.001)
      }
      if (weight) {
        sink(speed.next, { speed: speed.now, ink: ink.now, pull: weight * 1.15 * dt })
        speed.swap()
      }
      spin(turn, { speed: speed.now, size })
      whirl(speed.next, { speed: speed.now, spin: turn, size, amount: 5 * (1 - honey) ** 8, dt })
      speed.swap()
      if (honey > 0.0005) {
        carry(start, { speed: speed.now, what: speed.now, dt: 0, keep: 1, shape })
        for (let i = 0; i < 14; i++) {
          rub(speed.next, { speed: speed.now, start, size, thick: honey * dt * 9000 })
          speed.swap()
        }
      }
      spread(apart, { speed: speed.now, size })
      for (let i = 0; i < 34 * detail; i++) {
        press(pressure.next, { press: pressure.now, spread: apart, size })
        pressure.swap()
      }
      settle(speed.next, { press: pressure.now, speed: speed.now, size })
      speed.swap()
      carry(speed.next, { speed: speed.now, what: speed.now, dt, keep: Math.exp(-dt * (0.1 + 3 * honey)), shape })
      speed.swap()
      flow(ink.next, { speed: speed.now, what: ink.now, dt, fade: 0.05 + 1.2 * Math.max(0, full - 0.16), shape })
      ink.swap()
      show(null, { ink: ink.now, size: ink.now.size, shape })

      const values = reader.answer()
      if (values) {
        seen = { fast: 0, whirls: 0, full: 0 }
        for (let i = 0; i < values.length; i += 4) {
          seen.fast = Math.max(seen.fast, values[i])
          seen.whirls = Math.max(seen.whirls, values[i + 1])
          seen.full += (values[i + 2] * 4) / values.length
        }
      }
      if ((asked += dt) > 0.2) {
        asked = 0
        sum(brief, { speed: speed.now, spin: turn, ink: ink.now, size: brief.size })
        reader.ask()
      }
      const soon = Math.min(1, dt * 4)
      fast += (seen.fast - fast) * soon
      whirls += (seen.whirls - whirls) * soon
      full += (seen.full - full) * soon
    },
    read: () => [
      { label: 'Fastest flow', value: Math.round(fast * TALL), unit: 'cm/s' },
      // The turn of a point is half of its spin, and a full turn is two pi.
      { label: 'Fastest whirl', value: Math.round((whirls * tall * 10) / (4 * Math.PI)) / 10, unit: 'turns/s' },
      { label: 'Light held back', value: Math.round(full * 100), unit: '%' },
    ],
    reset() {
      for (const one of [speed, ink, pressure]) one.clear()
      drops = []
      next = fast = whirls = full = 0
      seen = { fast: 0, whirls: 0, full: 0 }
    },
  }
}
