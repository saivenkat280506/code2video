/** A wind tunnel: air that cannot be squeezed flows around a solid body. The flow is solved here on a grid, the smoke and the picture on the graphics card. */
import { graphics, SHARP, SOFT } from './sim-gl.js'

const { PI, abs, ceil, cos, floor, hypot, max, min, sin, sqrt } = Math

// ---------- The bodies: outlines in parts of the tunnel height, with the nose on the left ----------

/** A wing section with the same curve above and below, after the NACA four digit formula. */
function wingShape(long, thick) {
  const top = []
  for (let i = 0; i <= 40; i++) {
    const x = (1 - cos((i / 40) * PI)) / 2
    top.push([(x - 0.35) * long, 5 * thick * long * (0.2969 * sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4)])
  }
  return [...top, ...top.slice(1, -1).reverse().map(([x, y]) => [x, -y])]
}
/** Rounds the corners of an outline by cutting them again and again. */
function round(points, times = 3) {
  for (let n = 0; n < times; n++)
    points = points.flatMap(([x, y], i) => {
      const [a, b] = points[(i + 1) % points.length]
      return [[x * 0.75 + a * 0.25, y * 0.75 + b * 0.25], [x * 0.25 + a * 0.75, y * 0.25 + b * 0.75]]
    })
  return points
}
export const BODIES = [
  { name: 'Ball', at: [0.52, 0.5], line: Array.from({ length: 64 }, (_, i) => [0.105 * cos((i / 32) * PI), 0.105 * sin((i / 32) * PI)]) },
  { name: 'Wing', at: [0.56, 0.52], tilts: true, line: wingShape(0.52, 0.14) },
  // The wheels are only drawn, as air passes between them in a real car.
  { name: 'Car', at: [0.6, 0], line: round([[-0.33, 0.026], [-0.335, 0.085], [-0.3, 0.108], [-0.16, 0.128], [-0.06, 0.196], [0.1, 0.2], [0.23, 0.15], [0.325, 0.128], [0.335, 0.06], [0.31, 0.046]]) },
  { name: 'Truck', at: [0.62, 0], line: round([[-0.34, 0.014], [-0.345, 0.15], [-0.315, 0.225], [-0.285, 0.25], [0.33, 0.25], [0.34, 0.25], [0.34, 0.24], [0.34, 0.06], [0.34, 0.05], [0.33, 0.05]], 2) },
]
/** How far a point is from the outline. Inside it is negative. */
function distance(line, x, y) {
  let best = 1e9, inside = false
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const [ax, ay] = line[i], [bx, by] = line[j]
    const ex = bx - ax, ey = by - ay, k = min(1, max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey))), dx = x - ax - k * ex, dy = y - ay - k * ey
    best = min(best, dx * dx + dy * dy)
    if (ay > y !== by > y && x < ax + ((y - ay) * ex) / ey) inside = !inside
  }
  return inside ? -sqrt(best) : sqrt(best)
}

// ---------- The air ----------

const PACE = 1.6
/** The air in the tunnel, in cells and steps. Speeds sit on the sides of the cells and pressure in the middle. */
export function tunnel(nx, ny) {
  const row = nx + 1
  let u = new Float32Array(row * ny), v = new Float32Array(nx * (ny + 1))
  let un = u.slice(), vn = v.slice()
  const [first, lowest, highest, wayX, wayY] = Array.from({ length: 5 }, () => new Float32Array(max(u.length, v.length)))
  /** Which part of a side is open to the air. This lets a coarse grid hold a smooth outline. */
  const openU = new Float32Array(u.length), openV = new Float32Array(v.length)
  const p = new Float64Array(nx * ny), split = new Float64Array(nx * ny), share = new Float64Array(nx * ny)
  const air = { u, v, p, nx, ny, drag: 0, lift: 0, place, push, step, reset }

  function place(line, [cx, cy], angle = 0) {
    const c = cos(angle), s = sin(angle), rim = 3 / ny
    const [left, right] = [min, max].map((pick) => pick(...line.map(([x]) => x))), [low, high] = [min, max].map((pick) => pick(...line.map(([, y]) => y)))
    const node = new Float32Array(row * (ny + 1))
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const x = i / ny - cx, y = j / ny - cy
        const a = x * c - y * s, b = x * s + y * c
        node[i + j * row] = a < left - rim || a > right + rim || b < low - rim || b > high + rim ? 1 : distance(line, a, b) * ny
      }
    const open = (a, b) => (a >= 0 && b >= 0 ? 1 : a < 0 && b < 0 ? 0 : max(a, b) / (abs(a) + abs(b)))
    for (let j = 0; j < ny; j++) for (let i = 0; i <= nx; i++) openU[i + j * row] = open(node[i + j * row], node[i + (j + 1) * row])
    for (let j = 0; j <= ny; j++) for (let i = 0; i < nx; i++) openV[i + j * nx] = j === 0 || j === ny ? 0 : open(node[i + j * row], node[i + 1 + j * row])
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const sum = (i ? openU[i + j * row] : 0) + openU[i + 1 + j * row] + openV[i + j * nx] + openV[i + (j + 1) * nx]
        share[i + j * nx] = sum > 0.02 ? 1 / sum : 0
        if (!share[i + j * nx]) p[i + j * nx] = 0
      }
  }

  /** Air carries its own speed along. A second pass back in time finds the blur of the first one and takes it out. */
  function carry(f, out, w, h, alongX) {
    // The way one step takes, in both directions, at every point of this field.
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = i + j * w
        if (alongX) {
          const l = i ? i - 1 : 0, r = i < nx ? i : nx - 1, b = j * nx
          wayX[k] = u[k]
          wayY[k] = 0.25 * (v[l + b] + v[r + b] + v[l + b + nx] + v[r + b + nx])
        } else {
          const b = (j ? j - 1 : 0) * row, t = (j < ny ? j : ny - 1) * row
          wayX[k] = 0.25 * (u[i + b] + u[i + b + 1] + u[i + t] + u[i + t + 1])
          wayY[k] = v[k]
        }
      }
    const right = w - 1.001, up = h - 1.001
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = i + j * w
        let x = i - wayX[k], y = j - wayY[k]
        x = x < 0 ? 0 : x > right ? right : x
        y = y < 0 ? 0 : y > up ? up : y
        const m = x | 0, n = y | 0, a = x - m, b = y - n, q = m + n * w
        const f0 = f[q], f1 = f[q + 1], f2 = f[q + w], f3 = f[q + w + 1]
        const low = f0 + (f1 - f0) * a
        first[k] = low + (f2 + (f3 - f2) * a - low) * b
        const least = f0 < f1 ? f0 : f1, most = f0 < f1 ? f1 : f0, less = f2 < f3 ? f2 : f3, more = f2 < f3 ? f3 : f2
        lowest[k] = least < less ? least : less
        highest[k] = most > more ? most : more
      }
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = i + j * w
        let x = i + wayX[k], y = j + wayY[k]
        x = x < 0 ? 0 : x > right ? right : x
        y = y < 0 ? 0 : y > up ? up : y
        const m = x | 0, n = y | 0, a = x - m, b = y - n, q = m + n * w
        const low = first[q] + (first[q + 1] - first[q]) * a, high = first[q + w] + (first[q + w + 1] - first[q + w]) * a
        const value = first[k] + 0.5 * (f[k] - low - (high - low) * b)
        out[k] = value < lowest[k] || value > highest[k] ? first[k] : value
      }
  }

  /** One step: the air that comes in goes `PACE` cells further. The strength of the wind only sets how many steps fit in a second, as the shape of such a flow hardly depends on its speed. */
  function step(passes = 16) {
    carry(u, un, row, ny, true)
    carry(v, vn, nx, ny + 1, false)
    ;[u, un] = [un, u]
    ;[v, vn] = [vn, v]
    air.u = u
    air.v = v
    // Next to the body the air sticks to it, and that makes the wake.
    for (let j = 0; j < ny; j++) {
      for (let i = 1; i <= nx; i++) u[i + j * row] *= openU[i + j * row]
      u[j * row] = PACE
    }
    for (let k = 0; k < v.length; k++) v[k] *= openV[k]
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = i + j * row, b = i + j * nx
        split[b] = u[a + 1] * openU[a + 1] - u[a] * openU[a] + v[b + nx] * openV[b + nx] - v[b] * openV[b]
      }
    // Pressure rises where air piles up, until as much flows out of every cell as flows in.
    for (let n = 0; n < passes * 2; n++)
      for (let j = 0; j < ny; j++) {
        const below = j ? -nx : 0, above = j < ny - 1 ? nx : 0
        for (let i = (j + n) & 1; i < nx; i += 2) {
          const b = i + j * nx, a = b + j
          const sum = (i ? openU[a] * p[b - 1] : 0) + (i < nx - 1 ? openU[a + 1] * p[b + 1] : 0) + openV[b] * p[b + below] + openV[b + nx] * p[b + above]
          p[b] += 1.86 * ((sum - split[b]) * share[b] - p[b])
        }
      }
    let fx = 0, fy = 0
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = i + j * row, b = i + j * nx
        if (i && openU[a] > 0) u[a] -= p[b] - p[b - 1]
        if (i === nx - 1) u[a + 1] += p[b]
        if (j && openV[b] > 0) v[b] -= p[b] - p[b - nx]
        // The closed part of a cell is a piece of the body, and the pressure pushes on it.
        if (share[b]) {
          fx += p[b] * (openU[a] - openU[a + 1])
          if (j && j < ny - 1) fy += p[b] * (openV[b] - openV[b + nx])
        }
      }
    // In parts of half the density times speed squared times the tunnel height.
    const scale = 2 / (PACE * PACE * ny)
    air.drag = fx * scale
    air.lift = fy * scale
  }
  /** A hand moves the air around one cell. */
  function push(x, y, dx, dy) {
    const small = (n) => max(-2, min(2, n))
    for (let j = max(1, ceil(y - 6)); j < min(ny - 1, y + 6); j++)
      for (let i = max(1, ceil(x - 6)); i < min(nx - 1, x + 6); i++) {
        const near = Math.exp(-((i - x) ** 2 + (j - y) ** 2) / 10)
        u[i + j * row] += small(dx) * near * openU[i + j * row]
        v[i + j * nx] += small(dy) * near * openV[i + j * nx]
      }
  }
  function reset() {
    u.fill(PACE)
    p.fill(0)
    // No real wind is perfectly even. A little up and down lets the wake start to swing.
    for (let k = 0; k < v.length; k++) v[k] = 0.3 * PACE * sin((k % nx) * 0.09) * openV[k]
    air.drag = air.lift = 0
  }
  reset()
  return air
}

// ---------- The picture ----------

/** The part of the picture below the tunnel, where the road is seen. */
const ROAD = 0.09
/** The drag of the ball in this tunnel, for each size of grid. Everything is told as a part of it. */
const BALL = { 240: 0.41, 170: 0.384 }
/** How much the wing is tilted at the start, in radians. */
const TILT = 0.2
/** How far the air goes in a second at 100 km/h, in cells, and how many steps one picture may take. */
const CELLS = 80, MOST = 2

const SMOKE = `${SOFT}${SHARP}uniform sampler2D smoke, flow; uniform vec2 way, at, back; uniform vec3 tint, add; uniform float keep, shape, wide;
void main(){ vec2 half_ = uv - .5 * way * soft(flow, uv).xy, from = uv - way * soft(flow, half_).xy; vec3 c = max(sharp(smoke, from).rgb, 0.) * keep;
float n = uv.y * 21., line = exp(-pow((fract(n) - .5) * 5.6, 2.)); c = mix(c, tint * mix(vec3(1.), vec3(.5, .74, 1.), mod(floor(n), 2.)) * line * .62, smoothstep(.055, .012, from.x));
vec2 bend = vec2(shape, 1.), d = (uv - at) * bend, e = back * bend; d += e * clamp(-dot(d, e) / max(dot(e, e), 1e-9), 0., 1.); c += add * exp(-dot(d, d) / wide); o = vec4(min(c, 2.5), 1.); }`
const SHOW = `${SOFT}uniform sampler2D smoke, flow, body; uniform vec4 stand; uniform vec3 wheel1, wheel2, wheel3, wheel4; uniform vec2 size; uniform float shape, road, press, roll, spin, ground;
vec4 wheel(vec2 q, vec3 w){ if (w.z <= 0.) return vec4(0.); vec2 d = q - w.xy; float r = length(d) / w.z, e = 1.5 * size.y / w.z, a = atan(d.y, d.x) + spin / w.z;
vec3 c = mix(vec3(.05, .052, .06), vec3(.016), smoothstep(.72, .98, r)); float rim = smoothstep(.66 + e, .66, r); float spoke = smoothstep(.28, .5, abs(fract(a * 5. / 6.2832) - .5) * 2.);
c = mix(c, mix(vec3(.1), vec3(.62, .66, .72) * (.75 + .5 * d.y / w.z), max(spoke, max(smoothstep(.54, .6, r), smoothstep(.2, .14, r)))), rim); return vec4(c, smoothstep(1. + e, 1. - e, r)); }
vec3 heat(float p){ return p > 0. ? mix(vec3(.1, .11, .15), mix(vec3(.86, .2, .1), vec3(1., .82, .35), smoothstep(.45, 1.1, p)), smoothstep(0., .65, p)) : mix(vec3(.1, .11, .15), mix(vec3(.08, .34, .86), vec3(.5, .95, 1.), smoothstep(.8, 2.2, -p)), smoothstep(0., .9, -p)); }
void main(){ float y = (uv.y - road) / (1. - road); vec2 q = vec2(uv.x * shape, y), at = vec2(uv.x, y);
// The back wall of the tunnel, with panels and a light above.
vec3 c = mix(vec3(.035, .042, .06), vec3(.075, .09, .125), smoothstep(0., 1., y)); vec2 cell = abs(fract(vec2(q.x * 2.5 + .1, y * 2.5)) - .5); float seam = max(smoothstep(.488, .498, cell.x), smoothstep(.488, .498, cell.y));
c *= 1. - .35 * seam; c += vec3(.05, .06, .08) * exp(-pow((uv.x - .42) * 1.7, 2.) - (1. - y) * 2.4);
if (ground < .5) { float rod = abs(q.x - stand.x) / .007; if (rod < 1. && y > stand.y) c = vec3(.16, .17, .2) * (.5 + .7 * sqrt(1. - rod * rod)); }
vec2 r = q - stand.xy; r = vec2(r.x * stand.z - r.y * stand.w, r.x * stand.w + r.y * stand.z); vec2 b = vec2(r.x + .5, (r.y + .2) * 2.); vec4 solid = b == clamp(b, 0., 1.) ? texture(body, b) : vec4(0.);
if (y > 0.) {
float p = soft(flow, at).z; vec3 map = heat(p); float ring = abs(fract(p * 5.) - .5) * 2.; ring = smoothstep(1. - fwidth(p * 5.) * 2.6, 1., ring); map *= 1. + .3 * ring;
c = mix(c, map, press * .92);
vec3 s = soft(smoke, at).rgb; float near = 3. / 720.; vec3 above = texture(smoke, at + vec2(-near, near * 2.)).rgb + texture(smoke, at + vec2(-near * 3., near * 6.)).rgb * .7; float thick = dot(s, vec3(.34)), over = dot(above, vec3(.34));
float lit = clamp(1.12 - .55 * over + .8 * (thick - .6 * over), .34, 1.5); vec3 hue = s / (max(s.r, max(s.g, s.b)) + 1e-4); float full = 1. - exp(-thick * 2.1);
c = mix(c, hue * lit * vec3(.93, .96, 1.), full * mix(.94, .55, press));
}
else {
// The road runs under the car, as in a real tunnel with a moving belt.
float z = -y * (1. - road) / road, x = (q.x - .5 * shape) / (1. + z * .7), run = fract((x - roll) * 1.5); c = mix(vec3(.13, .14, .165), vec3(.06, .064, .078), smoothstep(0., .5, z)); c *= 1. + .12 * step(.5, fract((x - roll) * 6.));
c += vec3(.5, .46, .36) * smoothstep(0., .02, run) * smoothstep(.42, .4, run) * smoothstep(.5, .54, z) * smoothstep(.72, .68, z); c += texture(smoke, vec2(uv.x, z * .06)).rgb * .08 * (1. - z);
float under = ground * smoothstep(.42, .3, abs(q.x - stand.x)); c *= 1. - .85 * under * smoothstep(.6, .1, z); }
c = c * (1. - solid.a) + solid.rgb;
if (ground > .5) { vec2 w = vec2(q.x, y * 1.) - vec2(stand.x, -.012); for (int i = 0; i < 4; i++) { vec4 one = wheel(w, i == 0 ? wheel1 : i == 1 ? wheel2 : i == 2 ? wheel3 : wheel4); c = mix(c, one.rgb, one.a); } }
// The bar on the left lets the smoke out.
float bar = abs(uv.x - .03) / .0042; if (bar < 1. && y > 0.) { float hole = smoothstep(.2, .12, abs(fract(y * 21.) - .5)); c = vec3(.3, .32, .37) * (.35 + .8 * sqrt(1. - bar * bar)); c = mix(c, vec3(.02), hole * .6); }
vec2 e = uv - .5; c *= 1. - .55 * dot(e, e); o = vec4(pow(c, vec3(.92)), 1.); }`

const WHEELS = [[], [], [[-0.205, 0.05, 0.05], [0.215, 0.05, 0.05]], [[-0.25, 0.04, 0.04], [-0.135, 0.04, 0.04], [0.17, 0.04, 0.04], [0.262, 0.04, 0.04]]]
/** Draws a body from the side. One tunnel height is 1024 points wide here. */
function paint(kind) {
  const page = Object.assign(document.createElement('canvas'), { width: 1024, height: 512 })
  const pen = page.getContext('2d')
  pen.setTransform(1024, 0, 0, -1024, 512, 512 - 0.2 * 1024)
  const shape = (points) => {
    pen.beginPath()
    for (const [x, y] of points) pen.lineTo(x, y)
    pen.closePath()
  }
  const down = (from, to, ...stops) => {
    const shade = pen.createLinearGradient(0, from, 0, to)
    stops.forEach((colour, i) => shade.addColorStop(i / (stops.length - 1), colour))
    return shade
  }
  const { line } = BODIES[kind]
  shape(line)
  if (kind === 0) {
    const shade = pen.createRadialGradient(-0.035, 0.045, 0.004, -0.012, 0.016, 0.125)
    for (const [at, colour] of [[0, '#fff6ea'], [0.12, '#ffc48a'], [0.4, '#f0761f'], [0.78, '#9c3207'], [1, '#4a1402']]) shade.addColorStop(at, colour)
    pen.fillStyle = shade
    pen.fill()
    return page
  }
  if (kind === 1) {
    pen.fillStyle = down(0.037, -0.037, '#ffffff', '#cdd6e2', '#8a97aa', '#465064')
    pen.fill()
    pen.save()
    pen.clip()
    pen.fillStyle = '#ef6c1a'
    pen.globalAlpha = 0.9
    pen.fillRect(0.2, -0.05, 0.02, 0.1)
    pen.fillRect(0.232, -0.05, 0.008, 0.1)
    pen.globalAlpha = 0.25
    pen.fillStyle = '#1b2333'
    for (const x of [-0.12, 0, 0.12]) pen.fillRect(x, -0.05, 0.0016, 0.1)
    pen.restore()
    return page
  }
  pen.save()
  pen.clip()
  if (kind === 2) {
    pen.fillStyle = down(0.2, 0.03, '#ffb067', '#f27a24', '#d9540f', '#8c2c05', '#2a0d04')
    pen.fillRect(-0.4, 0, 0.8, 0.3)
    // Windows, the line of the doors, lights and the dark sill.
    pen.fillStyle = down(0.19, 0.12, '#33465e', '#0c121c')
    shape(round([[-0.13, 0.13], [-0.052, 0.184], [0.03, 0.187], [0.03, 0.13]], 2))
    pen.fill()
    shape(round([[0.045, 0.13], [0.045, 0.187], [0.1, 0.186], [0.2, 0.145], [0.18, 0.131]], 2))
    pen.fill()
    pen.strokeStyle = 'rgba(60,15,0,.55)'
    pen.lineWidth = 0.002
    for (const line of [[[-0.12, 0.128], [-0.11, 0.05]], [[0.037, 0.128], [0.037, 0.045]], [[0.15, 0.13], [0.14, 0.1]]]) {
      pen.beginPath()
      for (const [x, y] of line) pen.lineTo(x, y)
      pen.stroke()
    }
    pen.fillStyle = 'rgba(255,235,210,.35)'
    pen.fillRect(-0.3, 0.104, 0.6, 0.003)
    pen.fillStyle = '#fff3cf'
    shape(round([[-0.334, 0.092], [-0.325, 0.104], [-0.27, 0.112], [-0.285, 0.095]], 2))
    pen.fill()
    pen.fillStyle = '#ff2a1a'
    pen.fillRect(0.305, 0.1, 0.04, 0.018)
    pen.fillStyle = 'rgba(8,8,12,.85)'
    pen.fillRect(-0.4, 0, 0.8, 0.046)
    pen.fillStyle = 'rgba(40,46,58,.9)'
    pen.fillRect(-0.03, 0.108, 0.03, 0.004)
    pen.fillRect(0.12, 0.108, 0.03, 0.004)
  } else {
    pen.fillStyle = '#0b0d12'
    pen.fillRect(-0.4, 0, 0.8, 0.3)
    pen.fillStyle = down(0.25, 0.07, '#ffffff', '#e6eaf0', '#bcc5d2', '#7c8798')
    pen.fillRect(-0.165, 0.07, 0.6, 0.2)
    pen.fillStyle = 'rgba(60,72,92,.28)'
    for (let x = -0.13; x < 0.33; x += 0.04) pen.fillRect(x, 0.07, 0.0018, 0.2)
    pen.fillStyle = '#ef6c1a'
    pen.fillRect(-0.165, 0.128, 0.6, 0.026)
    pen.fillStyle = down(0.25, 0.03, '#ffb067', '#f27a24', '#cf4d0c', '#6d2204')
    pen.fillRect(-0.4, 0.034, 0.212, 0.3)
    pen.fillStyle = down(0.2, 0.13, '#3a4e68', '#0c121c')
    shape(round([[-0.334, 0.14], [-0.316, 0.198], [-0.235, 0.2], [-0.235, 0.14]], 1))
    pen.fill()
    pen.fillStyle = 'rgba(60,15,0,.5)'
    pen.fillRect(-0.226, 0.05, 0.002, 0.16)
    pen.fillRect(-0.325, 0.12, 0.09, 0.002)
    pen.fillStyle = '#fff3cf'
    pen.fillRect(-0.35, 0.07, 0.03, 0.02)
    pen.fillStyle = '#ff2a1a'
    pen.fillRect(0.33, 0.072, 0.02, 0.02)
  }
  // Room for the wheels.
  pen.fillStyle = '#07080b'
  for (const [x, y, r] of WHEELS[kind]) {
    pen.beginPath()
    pen.arc(x, y - 0.012, r * 1.16, 0, 7)
    pen.fill()
  }
  pen.restore()
  return page
}

export const info = {
  name: 'Wind tunnel',
  about: 'Put a body in the wind and watch the smoke curl behind it. Press and drag to add smoke, or drag the nose of the wing up and down to tilt it.',
  science: 'The air follows the Navier-Stokes equations for a flow that cannot be squeezed, and drag and lift come from its pressure on the body. It is a flat slice on a coarse grid in slow motion, without the rub of air along the skin, so the ball is really a long cylinder and the wind only sets the pace. Use the numbers to compare bodies: 100% is the average drag of the ball in the same wind, and lift is left out for the car and truck because a flat slice makes it far too big.',
  controls: [
    { id: 'body', label: 'In the wind', min: 0, max: 3, step: 1, start: 0, unit: '', options: BODIES.map(({ name }, value) => ({ value, label: name })) },
    { id: 'wind', label: 'Wind', min: 20, max: 160, step: 5, start: 90, unit: 'km/h' },
    { id: 'view', label: 'Show', min: 0, max: 1, step: 1, start: 0, unit: '', options: [{ value: 0, label: 'Smoke' }, { value: 1, label: 'Pressure' }] },
  ],
}

export function wind(canvas, detail = 1) {
  const kit = graphics(canvas)
  if (!kit) return
  const [carry, show] = [SMOKE, SHOW].map(kit.program)
  const ny = detail < 1 ? 87 : 123, nx = detail < 1 ? 170 : 240, shape = canvas.width / (canvas.height * (1 - ROAD))
  const air = tunnel(nx, ny), flow = kit.numbers(nx, ny), points = new Float32Array(nx * ny * 4), picture = kit.picture()
  const smoke = kit.pair(canvas.width, Math.round(canvas.height * (1 - ROAD)))
  let kind = -1, angle = TILT, turned, waiting = 0, speed = 90, drag = 0, lift = 0, press = 0, roll = 0, holds = false
  let tint = [1, 1, 1], puff

  function place() {
    const { line, at, tilts } = BODIES[kind]
    air.place(line, at, tilts ? angle : 0)
    turned = false
  }
  /** Hands the speed in the middle of every cell to the graphics card, with the pressure next to it. */
  function hand() {
    const { u, v, p } = air
    // Pressure only matters against the pressure of the free wind.
    let still = 0
    for (let j = 0; j < ny; j++) still += p[j * nx] / ny
    for (let j = 0, k = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, k += 4) {
        const a = i + j * (nx + 1), b = i + j * nx
        points[k] = (u[a] + u[a + 1]) / 2
        points[k + 1] = (v[b] + v[b + nx]) / 2
        points[k + 2] += ((2 * (p[b] - still)) / (PACE * PACE) - points[k + 2]) * 0.2
      }
    flow.load(points)
  }
  return {
    touch({ x, y, dx, dy, down }, colour) {
      const at = [x, (y - ROAD) / (1 - ROAD)], body = BODIES[max(0, kind)]
      if (down) holds = !!body.tilts && hypot(at[0] * shape - body.at[0], (at[1] - body.at[1]) * 1.6) < 0.32
      if (holds) {
        const side = at[0] * shape < body.at[0] ? 1 : -1
        angle = min(0.45, max(-0.45, angle + side * dy * 3))
        turned = true
      } else puff = { at, back: [dx + (puff?.back[0] ?? 0), dy / (1 - ROAD) + (puff?.back[1] ?? 0)], push: [dx, dy], colour: colour.map((c) => 0.25 + c) }
    },
    step(dt, t, { loud, voice, colour }, values) {
      if (values.body !== kind) {
        kind = values.body
        picture.load(paint(kind))
        place()
        air.reset()
        drag = lift = 0
      }
      if (turned) place()
      const blow = voice ? 0.55 + 1.15 * loud : 1 + 0.05 * sin(t * 0.7)
      speed += (values.wind * blow - speed) * min(1, dt * 5)
      // On a slow device or in a strong gust all of the picture slows down together.
      const cells = min(MOST * PACE, (CELLS * speed * dt) / 100)
      waiting += cells / PACE
      if (puff) air.push(puff.at[0] * nx, puff.at[1] * ny, puff.push[0] * 60, puff.push[1] * 60)
      while (waiting >= 1) {
        air.step()
        waiting--
        const k = 0.012
        drag += (air.drag / BALL[nx] - drag) * k
        lift += (air.lift / BALL[nx] - lift) * k
      }
      hand()
      const wanted = voice ? colour.map((c) => 0.3 + 0.9 * c) : [1, 0.97, 0.93]
      tint = tint.map((c, i) => c + (wanted[i] - c) * min(1, dt * 6))
      carry(smoke.next, { smoke: smoke.now, flow, way: [cells / PACE / nx, cells / PACE / ny], keep: Math.exp(-dt * 0.12), shape, tint, at: puff?.at ?? [0, 0], back: puff?.back ?? [0, 0], add: puff ? puff.colour.map((c) => c * 0.5) : [0, 0, 0], wide: 0.0007 })
      smoke.swap()
      puff = undefined
      press += ((values.view ? 1 : 0) - press) * min(1, dt * 5)
      roll = (roll + (cells / ny) * 1.1) % 1000
      const { at, tilts } = BODIES[kind], a = tilts ? angle : 0
      const [wheel1, wheel2, wheel3, wheel4] = [0, 1, 2, 3].map((i) => WHEELS[kind][i] ?? [0, 0, 0])
      show(null, { smoke: smoke.now, flow, body: picture, stand: [...at, cos(a), sin(a)], wheel1, wheel2, wheel3, wheel4, size: [1 / canvas.width, 1 / canvas.height], shape, road: ROAD, press, roll, spin: roll, ground: kind > 1 ? 1 : 0 })
    },
    read: () => [
      { label: 'Drag, ball = 100', value: Math.round(100 * drag), unit: '%' },
      ...(kind > 1 ? [] : [{ label: 'Lift, same scale', value: Math.round(100 * lift), unit: '%' }]),
      { label: 'Wind pressure', value: Math.round(0.6 * (speed / 3.6) ** 2), unit: 'Pa' },
    ],
    reset() {
      smoke.clear()
      air.reset()
      drag = lift = 0
      angle = TILT
      turned = kind >= 0
    },
  }
}
