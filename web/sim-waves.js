/** A ripple tank: the wave equation on a grid. Two sources move with the voice, and their waves add up or cancel. */
import { graphics } from './sim-gl.js'

// x is the height now, y is the height one step before.
const MOVE = `uniform sampler2D water; uniform vec2 size, left, right; uniform float pace, keep, drive, shape;
float near(vec2 at){ vec2 d = uv - at; d.x *= shape; return exp(-dot(d, d) / .0004); }
void main(){ vec2 c = texture(water, uv).xy;
float around = texture(water, uv - vec2(size.x, 0.)).x + texture(water, uv + vec2(size.x, 0.)).x + texture(water, uv - vec2(0., size.y)).x + texture(water, uv + vec2(0., size.y)).x;
float h = (2. * c.x - c.y + pace * (around - 4. * c.x)) * keep + drive * (near(left) + near(right));
// Waves fade near the walls, as on the sloping sides of a real tank.
vec2 e = min(uv, 1. - uv); h *= mix(.9, 1., smoothstep(0., .07, min(e.x, e.y)));
o = vec4(clamp(h, -4., 4.), c.x, 0., 1.); }`
const DROP = `uniform sampler2D water; uniform vec2 at; uniform float amount, shape;
void main(){ vec2 d = uv - at; d.x *= shape; vec2 c = texture(water, uv).xy; float a = amount * exp(-dot(d, d) / .0006); o = vec4(c + a, 0., 1.); }`
const SHOW = `uniform sampler2D water; uniform vec2 size; uniform vec3 tint;
void main(){ float h = texture(water, uv).x; vec2 g = vec2(texture(water, uv + vec2(size.x, 0.)).x - texture(water, uv - vec2(size.x, 0.)).x, texture(water, uv + vec2(0., size.y)).x - texture(water, uv - vec2(0., size.y)).x);
vec3 n = normalize(vec3(-g * 4., 1.)); float shine = pow(max(dot(n, normalize(vec3(-.4, .5, .75))), 0.), 26.);
vec3 deep = vec3(.02, .03, .1), mid = vec3(.1, .16, .46); vec3 c = mix(deep, mid, smoothstep(-.45, .2, h)); c = mix(c, tint, smoothstep(.06, .6, h) * .92);
o = vec4(c + shine * .42, 1.); }`

export function waves(canvas, detail = 1) {
  const kit = graphics(canvas)
  if (!kit) return
  const [move, drop, show] = [MOVE, DROP, SHOW].map(kit.program)
  const shape = canvas.width / canvas.height,
    water = kit.pair(Math.round(300 * detail ** 0.5 * shape), Math.round(300 * detail ** 0.5)),
    size = water.now.size
  let phase = 0,
    tint = [0.9, 0.4, 0.1]
  return {
    touch({ x, y }) {
      drop(water.next, { water: water.now, at: [x, y], amount: 0.5, shape })
      water.swap()
    },
    step(dt, t, { loud, tone, breath, colour }, apart) {
      tint = tint.map((c, i) => c + (Math.min(1, colour[i]) - c) * 0.06)
      const half = 0.05 + 0.2 * apart
      const steps = 7 * detail ** 0.5
      for (let i = 0; i < steps; i++) {
        // A higher voice makes shorter waves. A whisper has no steady tone, so its ripples are rough.
        phase += breath ? 0.12 + Math.random() * 0.5 : 0.135 * 2 ** (tone * 0.8)
        move(water.next, { water: water.now, size, left: [0.5 - half, 0.5], right: [0.5 + half, 0.5], pace: 0.22, keep: 0.9988, drive: 0.3 * loud ** 1.1 * Math.sin(phase), shape })
        water.swap()
      }
      show(null, { water: water.now, size, tint })
    },
    reset: () => water.clear(),
  }
}
