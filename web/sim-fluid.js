/** Ink in a thin liquid: the Navier-Stokes equations on a grid, after Jos Stam's "Stable Fluids" (1999). */
import { graphics } from './sim-gl.js'

const CARRY = `uniform sampler2D speed, what; uniform vec2 size; uniform float dt, keep, shape;
void main(){ vec2 from = uv - dt * texture(speed, uv).xy * vec2(1. / shape, 1.); o = texture(what, from) * keep; }`
const PUSH = `uniform sampler2D what; uniform vec2 at; uniform vec3 add; uniform float wide, shape;
void main(){ vec2 d = uv - at; d.x *= shape; o = vec4(texture(what, uv).xyz + add * exp(-dot(d, d) / wide), 1.); }`
const NEAR = `uniform vec2 size; `
const SPIN = `${NEAR}uniform sampler2D speed;
void main(){ float l = texture(speed, uv - vec2(size.x, 0.)).y, r = texture(speed, uv + vec2(size.x, 0.)).y, b = texture(speed, uv - vec2(0., size.y)).x, t = texture(speed, uv + vec2(0., size.y)).x; o = vec4(.5 * (r - l - t + b), 0., 0., 1.); }`
// Small whirls fade on a coarse grid, so they are given back a little of their turn.
const WHIRL = `${NEAR}uniform sampler2D speed, spin; uniform float amount, dt;
void main(){ float l = abs(texture(spin, uv - vec2(size.x, 0.)).x), r = abs(texture(spin, uv + vec2(size.x, 0.)).x), b = abs(texture(spin, uv - vec2(0., size.y)).x), t = abs(texture(spin, uv + vec2(0., size.y)).x);
vec2 f = .5 * vec2(t - b, l - r); f /= length(f) + 1e-4; o = vec4(clamp(texture(speed, uv).xy + f * amount * texture(spin, uv).x * dt, -6., 6.), 0., 1.); }`
const SPREAD = `${NEAR}uniform sampler2D speed;
void main(){ vec2 c = texture(speed, uv).xy; float l = texture(speed, uv - vec2(size.x, 0.)).x, r = texture(speed, uv + vec2(size.x, 0.)).x, b = texture(speed, uv - vec2(0., size.y)).y, t = texture(speed, uv + vec2(0., size.y)).y;
if (uv.x < size.x) l = -c.x; if (uv.x > 1. - size.x) r = -c.x; if (uv.y < size.y) b = -c.y; if (uv.y > 1. - size.y) t = -c.y;
o = vec4(.5 * (r - l + t - b), 0., 0., 1.); }`
const PRESS = `${NEAR}uniform sampler2D press, spread;
void main(){ o = vec4((texture(press, uv - vec2(size.x, 0.)).x + texture(press, uv + vec2(size.x, 0.)).x + texture(press, uv - vec2(0., size.y)).x + texture(press, uv + vec2(0., size.y)).x - texture(spread, uv).x) * .25, 0., 0., 1.); }`
const SETTLE = `${NEAR}uniform sampler2D press, speed;
void main(){ vec2 g = .5 * vec2(texture(press, uv + vec2(size.x, 0.)).x - texture(press, uv - vec2(size.x, 0.)).x, texture(press, uv + vec2(0., size.y)).x - texture(press, uv - vec2(0., size.y)).x); o = vec4(texture(speed, uv).xy - g, 0., 1.); }`
const SHOW = `${NEAR}uniform sampler2D ink;
void main(){ vec3 c = texture(ink, uv).rgb; float l = length(texture(ink, uv - vec2(size.x, 0.)).rgb), r = length(texture(ink, uv + vec2(size.x, 0.)).rgb), b = length(texture(ink, uv - vec2(0., size.y)).rgb), t = length(texture(ink, uv + vec2(0., size.y)).rgb);
vec3 n = normalize(vec3(l - r, b - t, .35)); float light = clamp(dot(n, normalize(vec3(-.35, .5, 1.))) + .22, .72, 1.25);
float grey = dot(c, vec3(.33)); c = max(mix(vec3(grey), c, 1.45), 0.); c = 1. - exp(-c * 1.5 * light); o = vec4(c + vec3(.035, .032, .05) * (1. - c), 1.); }`

export function fluid(canvas, detail = 1) {
  const kit = graphics(canvas)
  if (!kit) return
  const [carry, push, spin, whirl, spread, press, settle, show] = [CARRY, PUSH, SPIN, WHIRL, SPREAD, PRESS, SETTLE, SHOW].map(kit.program)
  const shape = canvas.width / canvas.height
  const tall = Math.round(176 * detail ** 0.6),
    deep = Math.round(520 * detail),
    speed = kit.pair(Math.round(tall * shape), tall),
    ink = kit.pair(Math.round(deep * shape), deep),
    turn = kit.surface(Math.round(tall * shape), tall),
    apart = kit.surface(Math.round(tall * shape), tall),
    pressure = kit.pair(Math.round(tall * shape), tall)
  const size = speed.now.size
  function splat(at, force, colour, wide) {
    push(speed.next, { what: speed.now, at, add: [...force, 0], wide, shape })
    speed.swap()
    push(ink.next, { what: ink.now, at, add: colour, wide, shape })
    ink.swap()
  }
  return {
    touch({ x, y, dx, dy }, colour) {
      splat([x, y], [dx * 26, dy * 26], colour.map((c) => c * 0.32), 0.0011)
    },
    /** A voice blows from below: louder is stronger, higher leans further, and breath without tone is a wide mist. */
    step(dt, t, { loud, tone, breath, colour }, thick) {
      if (loud > 0.03) {
        const lean = Math.sin(t * 2.1) * 0.55 + tone * 0.5,
          force = breath ? 0.35 : 0.5 + 2.6 * loud ** 1.6
        splat([0.5 + Math.sin(t * 1.3) * 0.05, 0.1], [force * lean * 0.5, force * 0.55], colour.map((c) => c * loud * (breath ? 0.12 : 0.34)), breath ? 0.022 : 0.0025 + 0.006 * loud)
        // Only a loud, high voice is a shout. It also pushes out from the middle.
        if (!breath && loud > 0.72 && tone > 0.3)
          for (const side of [-1, 1]) splat([0.5 + side * 0.07, 0.48], [side * 1.5 * loud, Math.sin(t * 9) * 0.7], colour.map((c) => c * 0.09), 0.004)
      }
      spin(turn, { speed: speed.now, size })
      whirl(speed.next, { speed: speed.now, spin: turn, size, amount: 9 * (1 - thick), dt })
      speed.swap()
      spread(apart, { speed: speed.now, size })
      for (let i = 0; i < 22 * detail; i++) {
        press(pressure.next, { press: pressure.now, spread: apart, size })
        pressure.swap()
      }
      settle(speed.next, { press: pressure.now, speed: speed.now, size })
      speed.swap()
      carry(speed.next, { speed: speed.now, what: speed.now, size, dt, keep: Math.exp(-dt * (0.12 + 2.6 * thick)), shape })
      speed.swap()
      carry(ink.next, { speed: speed.now, what: ink.now, size, dt, keep: Math.exp(-dt * 0.5), shape })
      ink.swap()
      show(null, { ink: ink.now, size: ink.now.size })
    },
    reset() {
      for (const one of [speed, ink, pressure]) one.clear()
    },
  }
}
