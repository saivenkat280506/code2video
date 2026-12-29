/** A pool in the sun. Waves and a floating ball are worked out here in metres and kilograms, the light is traced on the graphics card. */
import { graphics } from './sim-gl.js'

const { PI, abs, ceil, exp, floor, hypot, max, min, random, sin, sqrt } = Math
/** Half the length and half the width of the pool, the height of its edge above the water and the size of the ball, in metres. */
const LONG = 1.6, WIDE = 1, EDGE = 0.17, BALL = 0.2
/** The weight of a cubic metre of water. */
const WATER = 1000
const VOLUME = (4 / 3) * PI * BALL ** 3
/** Which part of the water that the ball moves shows up as a wave. The rest slips by below. */
const PUSH = 0.6

// ---------- The water and the ball ----------

/** The water as a height for every point of a grid. `h` is the height above the calm level and `w` is how fast it changes. */
export function pool(nx, ny) {
  const cell = (2 * LONG) / nx
  const h = new Float32Array(nx * ny), w = new Float32Array(nx * ny), first = new Float32Array(nx * ny)
  /** How much water the ball takes the place of, above every point it covers. */
  const ring = ceil((1.42 * BALL) / cell), wide = ceil((2 * BALL) / cell) + 3, taken = new Float32Array(wide * wide), before = new Float32Array(wide * wide)
  const ball = { x: 0.35, y: 0.3, z: 0.05, vx: 0, vy: 0, vz: 0, under: 0, left: 0, top: 0, held: undefined }
  let source = 0
  const at = (x, z) => {
    const i = min(nx - 1, max(0, floor((x + LONG) / cell))), j = min(ny - 1, max(0, floor((z + WIDE) / cell)))
    return i + j * nx
  }
  /** Pushes the water down at a point and up in a ring around it, so that no water is made or lost. */
  function drop(x, z, deep, size) {
    const reach = size * 3
    let sum = 0, count = 0
    const each = (act) => {
      for (let j = max(0, floor((z - reach + WIDE) / cell)); j < min(ny, (z + reach + WIDE) / cell); j++)
        for (let i = max(0, floor((x - reach + LONG) / cell)); i < min(nx, (x + reach + LONG) / cell); i++) {
          const far = (((i + 0.5) * cell - LONG - x) ** 2 + ((j + 0.5) * cell - WIDE - z) ** 2) / size ** 2
          act(i + j * nx, -deep * (1 - far) * exp(-far))
        }
    }
    each((k, add) => {
      sum += add
      count++
    })
    each((k, add) => (h[k] += add - sum / count))
  }
  /** Moves everything on by `dt` seconds. `voice` is { strength in metres, pitch in waves per second } or undefined. */
  function step(dt, { depth, gravity, density }, voice) {
    const pace2 = gravity * depth, steps = ceil((dt * sqrt(pace2)) / (0.62 * cell)), small = dt / steps
    // Tiny waves lose their strength first, as in real water.
    const pull = (small * pace2) / cell ** 2, rub = (small * 0.0003) / cell ** 2, keep = exp(-small * 0.22)
    for (let n = 0; n < steps; n++) {
      if (voice) {
        source += small * voice.pitch * 2 * PI
        const add = small * voice.pitch * 2 * PI * voice.strength * sin(source)
        for (let j = 0; j < ny; j++) {
          const z = (j + 0.5) * cell - WIDE + 0.35
          if (abs(z) > 0.3) continue
          for (let i = 0; i < nx * 0.25; i++) {
            const x = (i + 0.5) * cell - 0.4
            h[i + j * nx] += add * exp(-(x * x + z * z) / 0.011)
          }
        }
      }
      for (let j = 0; j < ny; j++) {
        const back = j ? -nx : 0, front = j < ny - 1 ? nx : 0
        for (let i = 0, k = j * nx; i < nx; i++, k++) {
          const l = i ? k - 1 : k, r = i < nx - 1 ? k + 1 : k
          // Water flows down to lower neighbours. At a wall the neighbour is the point itself, so the wave comes back.
          first[k] = w[k] + pull * (h[l] + h[r] + h[k + back] + h[k + front] - 4 * h[k]) + rub * (w[l] + w[r] + w[k + back] + w[k + front] - 4 * w[k])
        }
      }
      const least = -0.8 * depth
      for (let k = 0; k < h.length; k++) {
        w[k] = first[k] * keep
        const next = h[k] + small * w[k]
        h[k] = next < least ? least : next > 0.15 ? 0.15 : next < -0.15 ? -0.15 : next
      }
      float(small, depth, gravity, density)
    }
    // The ball lifts the level when it dives in. Only what the grid itself adds is taken out.
    let sum = 0
    for (let k = 0; k < h.length; k++) sum += h[k]
    const extra = sum / h.length - (ball.under * VOLUME) / (4 * LONG * WIDE)
    for (let k = 0; k < h.length; k++) h[k] -= extra * min(1, dt * 4)
  }

  function float(dt, depth, gravity, density) {
    const b = ball, left = floor((b.x + LONG) / cell - wide / 2), top = floor((b.z + WIDE) / cell - wide / 2)
    // The water just around the ball tells how high it stands and which way it leans.
    let level = 0, slopeX = 0, slopeZ = 0, count = 0
    for (let j = -ring; j <= ring; j++)
      for (let i = -ring; i <= ring; i++) {
        const far = (i * i + j * j) * cell * cell
        if (far < 1.1 * BALL * BALL || far > 2 * BALL * BALL) continue
        const gi = left + (wide >> 1) + i, gj = top + (wide >> 1) + j
        if (gi < 0 || gj < 0 || gi >= nx || gj >= ny) continue
        const height = h[gi + gj * nx]
        level += height
        slopeX += height * i
        slopeZ += height * j
        count++
      }
    level /= count || 1
    slopeX *= 1 / (count * 0.75 * BALL * BALL / cell)
    slopeZ *= 1 / (count * 0.75 * BALL * BALL / cell)
    for (let j = 0; j < wide; j++)
      for (let i = 0; i < wide; i++) {
        const x = (left + i + 0.5) * cell - LONG - b.x, z = (top + j + 0.5) * cell - WIDE - b.z, r2 = BALL * BALL - x * x - z * z
        const half = r2 > 0 ? sqrt(r2) : 0
        // The steep rim of the ball is softened, as a grid cannot hold a sharp step.
        taken[i + j * wide] = min(2 * half, max(0, level - b.y + half)) * min(1, max(0, r2) / (0.4 * BALL * BALL))
      }
    // The part of a ball below a flat surface is a cap, and its volume is known.
    const dip = min(2 * BALL, max(0, level - b.y + BALL)), volume = (PI * dip * dip * (3 * BALL - dip)) / 3
    b.under = volume / VOLUME
    // The ball pushes aside the water that was in its new place.
    for (let j = 0; j < wide; j++)
      for (let i = 0; i < wide; i++) {
        const gi = left + i, gj = top + j
        if (gi < 0 || gj < 0 || gi >= nx || gj >= ny) continue
        const pi = gi - b.left, pj = gj - b.top, was = pi >= 0 && pj >= 0 && pi < wide && pj < wide ? before[pi + pj * wide] : 0
        h[gi + gj * nx] += PUSH * (taken[i + j * wide] - was)
      }
    for (let j = 0; j < wide; j++)
      for (let i = 0; i < wide; i++) {
        const gi = b.left + i, gj = b.top + j, ni = gi - left, nj = gj - top
        if ((ni >= 0 && nj >= 0 && ni < wide && nj < wide) || gi < 0 || gj < 0 || gi >= nx || gj >= ny) continue
        h[gi + gj * nx] -= PUSH * before[i + j * wide]
      }
    before.set(taken)
    b.left = left
    b.top = top
    const mass = density * VOLUME, heavy = mass + 0.5 * WATER * volume
    const lift = WATER * gravity * volume
    const rub = (speed) => 0.5 * WATER * 0.5 * PI * BALL ** 2 * b.under * (abs(speed) + 0.6) * speed
    b.vy += (dt * (lift - mass * gravity - rub(b.vy))) / heavy
    b.vx -= (dt * (lift * slopeX + rub(b.vx))) / heavy
    b.vz -= (dt * (lift * slopeZ + rub(b.vz))) / heavy
    if (b.held) {
      const near = min(1, dt * 14), slow = (n) => max(-2.5, min(2.5, n))
      b.vx += (slow((b.held.x - b.x) * 9) - b.vx) * near
      b.vz += (slow((b.held.z - b.z) * 9) - b.vz) * near
      b.vy += (slow((0.06 - b.y) * 9) - b.vy) * near
    }
    b.x += b.vx * dt
    b.y += b.vy * dt
    b.z += b.vz * dt
    const stop = (place, speed, limit) => {
      if (abs(b[place]) <= limit) return
      b[place] = Math.sign(b[place]) * limit
      if (b[speed] * b[place] > 0) b[speed] *= -0.45
    }
    stop('x', 'vx', LONG - BALL)
    stop('z', 'vz', WIDE - BALL)
    if (b.y < BALL - depth) {
      b.y = BALL - depth
      b.vy = abs(b.vy) < 0.05 ? 0 : abs(b.vy) * 0.3
      b.vx *= exp(-dt * 1.5)
      b.vz *= exp(-dt * 1.5)
    }
  }
  function reset() {
    h.fill(0)
    w.fill(0)
    before.fill(0)
    Object.assign(ball, { x: 0.35, y: 0.32, z: 0.05, vx: 0, vy: 0, vz: 0, under: 0, held: undefined })
  }
  return { h, w, nx, ny, cell, ball, at, drop, step, reset }
}

// ---------- The picture ----------

/** Where the sunlight goes, and the same light after it has entered the water. Both have length 1. */
const LIGHT = [0.42, -0.8, 0.4]
const unit = (v) => v.map((n) => n / hypot(...v))
const SHARED = `const vec3 HALF = vec3(${LONG.toFixed(1)}, ${EDGE}, ${WIDE.toFixed(1)}); const float BALL = ${BALL.toFixed(2)}; const float BEND = 1. / 1.333;
uniform vec3 light; uniform float depth;
`
// Every corner of the net is a ray of sunlight that bends at the surface and lands on the floor. Where the net is squeezed together the floor is bright.
const NET = `${SHARED}uniform sampler2D water; out vec2 from, to;
void main(){ vec2 uv = corner(); vec4 h = textureLod(water, uv, 0.); vec3 n = normalize(vec3(-h.y, 1., -h.z)), r = refract(light, n, BEND); from = (uv * 2. - 1.) * HALF.xz; to = from + r.xz * (depth + h.x) / -r.y; gl_Position = vec4(to / HALF.xz / 1.25, 0., 1.); }`
const LAND = `in vec2 from, to; out vec4 o;
void main(){ vec2 a = dFdx(from), b = dFdy(from), c = dFdx(to), d = dFdy(to); float before = abs(a.x * b.y - a.y * b.x), after = abs(c.x * d.y - c.y * d.x); o = vec4(min(before / max(after, 1e-9), 9.)); }`
const SHOW = `${SHARED}uniform sampler2D water, bright; uniform vec3 eye, right, up, ahead, ball, spin1, spin2, spin3; uniform float shape, lens, thin;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
float cloud(vec2 p){ return noise(p) * .5 + noise(p * 2.1 + 3.) * .27 + noise(p * 4.3 + 7.) * .15 + noise(p * 8.7) * .08; }
vec3 soft(vec2 at){ vec2 n = vec2(textureSize(water, 0)), x = at * n - .5, f = fract(x); x -= f; vec2 f2 = f * f, f3 = f2 * f, a = (1. - 3. * f + 3. * f2 - f3) / 6., b = (4. - 6. * f2 + 3. * f3) / 6., d = f3 / 6., c = 1. - a - b - d, s = a + b, r = c + d, l = (x - .5 + b / s) / n, h = (x + 1.5 + d / r) / n;
return ((texture(water, l) * s.x + texture(water, vec2(h.x, l.y)) * r.x) * s.y + (texture(water, vec2(l.x, h.y)) * s.x + texture(water, h) * r.x) * r.y).xyz; }
vec3 sky(vec3 d){ float y = max(d.y, 0.); vec3 c = mix(vec3(.74, .86, .97), vec3(.13, .36, .78), pow(y, .5)); float k = smoothstep(.46, .78, cloud(d.xz / (y + .25) * 1.5 + 4.)); c = mix(c, vec3(1., .99, .97), k * .8 * smoothstep(.0, .25, y)); float s = max(dot(d, -light), 0.); return c + vec3(1., .86, .6) * (pow(s, 1800.) * 60. + pow(s, 160.) * 1.1 + pow(s, 12.) * .12); }
float sphere(vec3 o, vec3 d){ vec3 v = o - ball; float b = dot(v, d), q = b * b - dot(v, v) + BALL * BALL; if (q < 0.) return 1e5; q = -b - sqrt(q); return q > 0. ? q : 1e5; }
// How much of the sun gets past the ball.
float past(vec3 p, vec3 d, float blur){ vec3 v = ball - p; float along = dot(v, -d); if (along < 0.) return 1.; return smoothstep(BALL - blur, BALL + blur, length(v + d * along)); }
float near(vec3 p){ vec3 v = p - ball; float r = BALL / max(length(v), BALL); return 1. - .55 * r * r; }
vec3 sunIn(){ return refract(light, vec3(0., 1., 0.), BEND); }
float glow(vec3 p){ vec3 l = sunIn(); vec2 to = p.xz + l.xz * (p.y + depth) / -l.y; return texture(bright, to / HALF.xz / 2.5 + .5).x; }
vec3 tiles(vec2 at, float width){ vec2 t = at * 10., i = floor(t), f = abs(fract(t) - .5); float w = clamp(width * 10., .012, 1.); vec2 g = smoothstep(.5 - .035 - w, .5 - .035 + w, f); float line = max(g.x, g.y) * mix(1., .25, smoothstep(.1, .8, w)); float r = hash(i + 7.);
vec3 c = mix(vec3(.5, .8, .86), vec3(.74, .92, .93), r); c = mix(c, vec3(.2, .56, .7), step(.86, hash(i + 31.)) * .8); return mix(c, vec3(.9, .95, .94), line * .75); }
vec3 paint(vec3 n){ vec3 m = vec3(dot(spin1, n), dot(spin2, n), dot(spin3, n)); float a = atan(m.z, m.x) / 6.28318 * 6., e = fract(a), wide_ = .012 / max(.12, length(m.xz)); float k = mod(floor(a) + 6., 6.);
vec3 c = k < .5 ? vec3(.95, .33, .04) : k < 1.5 ? vec3(.96) : k < 2.5 ? vec3(.05, .3, .78) : k < 3.5 ? vec3(.96) : k < 4.5 ? vec3(1., .7, .05) : vec3(.96); float seam = smoothstep(0., wide_ * 2., min(e, 1. - e)); c *= mix(.72, 1., seam); return mix(vec3(.96), c, smoothstep(.95, .935, abs(m.y))); }
vec3 dry(vec3 p, vec3 n, vec3 to){ vec3 c = paint(n); float s = max(dot(n, -light), 0.); vec3 h = normalize(-light - to); vec3 r = reflect(to, n); float f = .03 + .5 * pow(1. - max(dot(-to, n), 0.), 5.);
return c * (vec3(1.12, 1.02, .88) * s + mix(vec3(.2, .4, .45), vec3(.42, .52, .66), n.y * .5 + .5) * .75) + sky(r) * f * step(0., r.y) + vec3(1., .95, .85) * pow(max(dot(n, h), 0.), 220.) * 1.6; }
vec3 dive(vec3 c, float far){ vec3 k = exp(-vec3(.62, .13, .09) * far); return c * k + vec3(.01, .2, .3) * (1. - k) ; }
// What a ray meets under water: the ball, the floor or a wall.
vec3 under(vec3 p, vec3 d, float before){ float ts = sphere(p, d); vec3 low = vec3(-HALF.x, -depth, -HALF.z), high = vec3(HALF.x, 9., HALF.z), t3 = max((low - p) / d, (high - p) / d); float t = min(t3.x, min(t3.y, t3.z)); vec3 l = sunIn();
if (ts < t) { vec3 q = p + d * ts, n = (q - ball) / BALL; float s = max(dot(n, -l), 0.); return dive(paint(n) * (vec3(1., .98, .9) * s * mix(1., glow(q), .75) * .9 + vec3(.2, .38, .42) * (.75 + .25 * n.y)), ts + max(0., -q.y) * .5); }
vec3 q = p + d * t; vec3 n; vec2 at; if (t == t3.y) { n = vec3(0., 1., 0.); at = q.xz; } else if (t == t3.x) { n = vec3(-sign(d.x), 0., 0.); at = q.zy; } else { n = vec3(0., 0., -sign(d.z)); at = q.xy; }
float sun = max(dot(n, -l), 0.) * glow(q) * past(q, l, .035); vec3 e = min(q - low, vec3(HALF.x, 0., HALF.z) - q); float nook = t == t3.y ? min(e.x, e.z) : min(e.y, t == t3.x ? e.z : e.x); nook = .62 + .38 * smoothstep(0., .4, nook);
vec3 c = tiles(at, (before + t) * thin / max(.25, abs(dot(n, d)))); c *= vec3(1.02, .98, .88) * sun * .72 + vec3(.2, .33, .38) * nook * near(q); return dive(c, t + max(0., -q.y) * .55); }
vec3 wall(vec3 p, vec3 n, float far, float level){ vec2 at = abs(n.x) > .5 ? p.zy : p.xy; float wet = smoothstep(.035, .0, p.y - level); vec3 c = tiles(at, far * thin) * mix(1., .72, wet); float s = max(dot(n, -light), 0.); float play = glow(vec3(p.x, -.3 - p.y, p.z)); return c * (vec3(1.1, 1., .86) * s + vec3(.36, .47, .55) + vec3(.2, .26, .25) * (play - .6) * .35); }
vec3 deck(vec3 p, float far, float out_){ vec2 t = p.xz / vec2(.62, .42); t.x += .5 * mod(floor(t.y), 2.); vec2 f = min(fract(t), 1. - fract(t)) * vec2(.62, .42); float w = far * thin * 1.6; float line = smoothstep(.006 + w, .004 - w * .5, min(f.x, f.y)); float g = noise(p.xz * 38.) * .5 + noise(p.xz * 9.) * .5; vec3 c = mix(vec3(.66, .56, .45), vec3(.78, .69, .57), hash(floor(t))) * (.86 + .24 * g); c = mix(c, vec3(.42, .36, .3), line * .7);
float lip = smoothstep(.15 + w, .15 - w, out_); vec3 stone = vec3(.93, .9, .85) * (.94 + .08 * g); c = mix(c, stone, lip); c *= 1. - .35 * smoothstep(.018, .0, abs(out_ - .152)); return c * (vec3(1.05, .97, .84) * .86 * past(p, light, .03) + vec3(.2, .24, .3)); }
void main(){ vec2 s = (uv * 2. - 1.) * vec2(shape, 1.) * lens; vec3 d = normalize(ahead + right * s.x + up * s.y); float reach = (HALF.y - eye.y) / d.y; vec3 p = eye + d * reach;
vec2 a = abs(p.xz) - HALF.xz; float out_ = max(a.x, a.y), px = reach * thin, on = clamp(.5 + out_ / px / 1.4, 0., 1.); vec3 c = vec3(0.); float shown = 1e4;
if (on < 1.) { vec3 t3 = max((-HALF - p) / d, (HALF - p) / d); float side = min(t3.x, t3.z), t = -HALF.y / d.y; vec3 h = vec3(0.);
for (int i = 0; i < 5; i++) { vec3 q = p + d * t; h = soft(q.xz / HALF.xz * .5 + .5); t += (h.x - q.y) / d.y * .9; }
if (side < t) { vec3 q = p + d * side; c = wall(q, t3.x < t3.z ? vec3(-sign(d.x), 0., 0.) : vec3(0., 0., -sign(d.z)), reach + side, soft(q.xz / HALF.xz * .5 + .5).x); shown = reach + side; }
else { vec3 q = p + d * t, n = normalize(vec3(-h.y, 1., -h.z)); shown = reach + t; vec3 r = reflect(d, n); float f = .02 + .98 * pow(1. - max(dot(-d, n), 0.), 5.); r.y = abs(r.y);
vec3 back; float tb = sphere(q + r * .002, r); vec3 e3 = max((-HALF - q) / r, (HALF - q) / r); float e = min(e3.x, e3.z); if (tb < 1e4) { vec3 b = q + r * tb; back = dry(b, (b - ball) / BALL, r); } else if (q.y + r.y * e < HALF.y) back = wall(q + r * e, e3.x < e3.z ? vec3(-sign(r.x), 0., 0.) : vec3(0., 0., -sign(r.z)), shown + e, 0.); else back = sky(r);
c = mix(under(q, refract(d, n, BEND), shown), back, f); } }
if (on > 0.) { c = mix(c, deck(p, reach, max(out_, 0.)), on); shown = min(shown, on > .5 ? reach : shown); }
// The part of the ball above the water, with a soft edge.
vec3 v = eye - ball; float b = -dot(v, d), miss = length(v + d * b), cover = clamp(.5 + (BALL - miss) / (b * thin * 1.4), 0., 1.); if (cover > 0.) { float t = b - sqrt(max(BALL * BALL - miss * miss, 0.)); if (t < shown) { vec3 q = eye + d * t, n = normalize(q - ball); float line = soft(clamp(q.xz / HALF.xz, -1., 1.) * .5 + .5).x; vec3 k = dry(q, n, d); k *= mix(.7, 1., smoothstep(.0, .03, q.y - line)); c = mix(c, k, cover); } }
vec2 m = uv - .5; c *= 1. - .5 * dot(m, m); c = c * (1. + c * .16) / (1. + c * .42); o = vec4(pow(max(c * 1.16, 0.), vec3(.93)), 1.); }`

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const EYE = [-0.3, 1.8, 2.3], LENS = 0.415
const AHEAD = unit([0.02 - EYE[0], -0.2 - EYE[1], 0.12 - EYE[2]]), RIGHT = unit(cross(AHEAD, [0, 1, 0])), UP = cross(RIGHT, AHEAD)

export const info = {
  name: 'Water tank',
  about: 'Tap the water to make rings, or pick up the ball, drag it and let it drop. Raise its density past that of the water, and it sinks.',
  science: 'The surface follows the wave equation with the speed √(g·h) of long waves, so depth and gravity change how fast rings run. In a real pool short ripples travel at other speeds. The ball floats by Archimedes’ law, and the bright lines on the floor are sunlight bent by the waves.',
  controls: [
    { id: 'depth', label: 'Water depth', min: 0.25, max: 1.2, step: 0.05, start: 0.7, unit: 'm' },
    { id: 'density', label: 'Ball density', min: 100, max: 1500, step: 50, start: 350, unit: 'kg/m³', mark: { value: WATER, label: 'Fresh water, 1,000' } },
    { id: 'gravity', label: 'Gravity', min: 1.62, max: 9.81, step: 0.01, start: 9.81, unit: 'm/s²', options: [{ value: 1.62, label: 'Moon' }, { value: 3.71, label: 'Mars' }, { value: 9.81, label: 'Earth' }] },
  ],
}

export function water(canvas, detail = 1) {
  const kit = graphics(canvas)
  if (!kit) return
  const nx = detail < 1 ? 160 : 256, ny = detail < 1 ? 100 : 160, tank = pool(nx, ny), { h, ball, cell } = tank
  const cast = kit.net(nx, ny, NET, LAND), show = kit.program(SHOW), bright = kit.surface(Math.round(1200 * detail), Math.round(750 * detail))
  const heights = kit.numbers(nx, ny), points = new Float32Array(nx * ny * 4), shape = canvas.width / canvas.height, light = unit(LIGHT)
  let depth = 0.7, density = 350, next = 0.8, high = 0, under = 0, loud = 0, speed = sqrt(9.81 * depth)
  /** How the ball is turned, as three rows. */
  let turn = [[0.8, 0.6, 0], [-0.6, 0.8, 0], [0, 0, 1]]

  const ray = (x, y) => unit(AHEAD.map((n, i) => n + RIGHT[i] * (x * 2 - 1) * shape * LENS + UP[i] * (y * 2 - 1) * LENS))
  /** Where a ray from the eye meets a level plane. */
  const meet = (d, level) => {
    const t = (level - EYE[1]) / d[1]
    return { x: EYE[0] + d[0] * t, z: EYE[2] + d[2] * t }
  }
  const release = () => (ball.held = undefined)
  function roll(dt) {
    // A ball that moves over the water rolls a little with it.
    const speed = hypot(ball.vx, ball.vz), a = (speed * dt * 0.55) / BALL
    if (a < 1e-5) return
    const axis = [ball.vz / speed, 0, -ball.vx / speed], c = Math.cos(a), s = sin(a)
    turn = turn.map((v) => {
      const side = cross(axis, v), along = dot(axis, v) * (1 - c)
      return unit(v.map((n, i) => n * c + side[i] * s + axis[i] * along))
    })
  }
  return {
    touch({ x, y, dx, dy, down }) {
      const d = ray(x, y)
      if (down) {
        release()
        const v = [EYE[0] - ball.x, EYE[1] - ball.y, EYE[2] - ball.z], b = -dot(v, d)
        if (dot(v, v) - b * b < (BALL * 1.25) ** 2) {
          ball.held = { x: ball.x, z: ball.z }
          // The page only tells when a finger moves, so the end of the press is heard here.
          for (const end of ['pointerup', 'pointercancel']) globalThis.addEventListener?.(end, release, { once: true })
        }
      }
      if (ball.held) {
        const at = meet(d, 0.06)
        ball.held = { x: max(BALL - LONG, min(LONG - BALL, at.x)), z: max(BALL - WIDE, min(WIDE - BALL, at.z)) }
        return
      }
      const at = meet(d, 0)
      if (abs(at.x) > LONG || abs(at.z) > WIDE) return
      if (down) tank.drop(at.x, at.z, 0.075, 0.075)
      else tank.drop(at.x, at.z, min(0.03, hypot(dx, dy) * 1.1), 0.055)
    },
    step(dt, t, sound, values) {
      depth += (values.depth - depth) * min(1, dt * 3)
      density = values.density
      loud += ((sound.voice ? sound.loud : 0) - loud) * min(1, dt * 14)
      // Without a voice, now and then a drop falls in.
      if (!sound.voice && (next -= dt) < 0) {
        next = 0.7 + random() * 1.1
        tank.drop((random() * 2 - 1) * (LONG - 0.2), (random() * 2 - 1) * (WIDE - 0.2), 0.045 + random() * 0.05, 0.05 + random() * 0.04)
      }
      const voice = loud > 0.02 ? { strength: 0.05 * loud ** 1.2, pitch: sound.breath ? 3 + random() * 6 : 4.2 * 2 ** (sound.tone * 0.9) } : undefined
      tank.step(dt, { depth, gravity: values.gravity, density }, voice)
      roll(dt)
      let sum = 0, level = 0
      for (let j = 0, k = 0; j < ny; j++)
        for (let i = 0; i < nx; i++, k++) {
          points[k * 4] = h[k]
          points[k * 4 + 1] = (h[i < nx - 1 ? k + 1 : k] - h[i ? k - 1 : k]) / (2 * cell)
          points[k * 4 + 2] = (h[j < ny - 1 ? k + nx : k] - h[j ? k - nx : k]) / (2 * cell)
          sum += h[k] * h[k]
          level += h[k]
        }
      high += (400 * sqrt(max(0, sum / h.length - (level / h.length) ** 2)) - high) * min(1, dt * 3)
      under += (100 * ball.under - under) * min(1, dt * 5)
      heights.load(points)
      cast(bright, { water: heights, light, depth })
      show(null, { water: heights, bright, light, depth, eye: EYE, right: RIGHT, up: UP, ahead: AHEAD, ball: [ball.x, ball.y, ball.z], spin1: turn[0], spin2: turn[1], spin3: turn[2], shape, lens: LENS, thin: (2 * LENS) / canvas.height })
      speed = sqrt(values.gravity * depth)
    },
    read: () => [
      { label: 'Wave height', value: Math.round(high * 10) / 10, unit: 'cm' },
      { label: 'Wave speed', value: speed, unit: 'm/s' },
      { label: 'Ball under water', value: Math.round(under), unit: '%' },
    ],
    reset() {
      tank.reset()
      high = under = 0
    },
  }
}
