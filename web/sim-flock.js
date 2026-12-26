/**
 * A murmuration at dusk, in three dimensions. Nobody leads: each bird follows three rules about its nearest
 * neighbours, after Craig Reynolds' "Boids" (1987). A falcon hunts among them.
 * The model is plain numbers in typed arrays. The picture is one bird drawn thousands of times by WebGL 2.
 */
export const info = {
  name: 'A murmuration at dusk',
  about: 'Thousands of starlings, and none is in charge. Press the sky to send the falcon there, and watch the flock split and close again.',
  science: 'Each bird does three things: it keeps a little space, flies the way its neighbours fly, and stays near them. A weak pull towards the roost and slow gusts of air shape the whole flock, and birds flee the falcon. Craig Reynolds described the three rules in 1987. One unit of distance is counted as a metre.',
  controls: [
    { id: 'birds', label: 'Number of birds', min: 3000, max: 7000, step: 500, start: 4000, unit: '' },
    { id: 'follow', label: 'How closely they follow neighbours', min: 0, max: 100, step: 5, start: 60, unit: '%' },
    { id: 'falcon', label: 'Falcon', min: 0, max: 1, step: 1, start: 1, unit: '', options: [{ value: 1, label: 'Hunting' }, { value: 0, label: 'Away' }] },
  ],
}

const MOST = 7000
/** How far a bird sees, how much room it wants, and how many neighbours it can watch at once. */
const SEE = 5.5, ROOM = 2.5, WATCH = 10
const SLOW = 12, FAST = 23
/** The box of air the birds cannot leave. */
const LOW = [-90, -24, -50], HIGH = [90, 46, 50]
const [NX, NY, NZ] = LOW.map((low, i) => Math.ceil((HIGH[i] - low) / SEE))

export function murmuration(detail = 1) {
  const floats = () => new Float32Array(MOST)
  const x = floats(), y = floats(), z = floats(), vx = floats(), vy = floats(), vz = floats(),
    ax = floats(), ay = floats(), az = floats(), bank = floats(), flap = floats()
  // Birds are sorted by the cell of air they are in, so neighbours lie together in memory.
  const start = new Int32Array(NX * NY * NZ + 1), cell = new Int32Array(MOST), order = new Int32Array(MOST), sorted = new Float32Array(MOST * 6)
  const falcon = { x: 0, y: 30, z: 0, vx: 30, vy: 0, vz: 0, on: true, sent: 0, to: [0, 0, 0], dive: 0 }
  const centre = [0, 0, 0]
  let count = info.controls[0].start, turn = 0, scare = { at: [0, 0, 0], left: 0 }

  function place(i) {
    const a = Math.random() * 6.283, b = Math.acos(Math.random() * 2 - 1), r = Math.cbrt(Math.random())
    x[i] = r * Math.sin(b) * Math.cos(a) * 34 - 26
    y[i] = 6 + r * Math.cos(b) * 13
    z[i] = r * Math.sin(b) * Math.sin(a) * 18
    vx[i] = 17 + Math.random() * 4; vy[i] = Math.random() * 4 - 2; vz[i] = Math.random() * 6 - 3
    ax[i] = ay[i] = az[i] = bank[i] = 0
    flap[i] = Math.random() * 6.283
  }

  /** Birds that join appear beside birds that are already there. */
  function resize(next) {
    for (let i = count; i < next; i++) {
      const j = (Math.random() * count) | 0
      place(i)
      x[i] = x[j] + Math.random() * 2 - 1; y[i] = y[j] + Math.random() * 2 - 1; z[i] = z[j] + Math.random() * 2 - 1
      vx[i] = vx[j]; vy[i] = vy[j]; vz[i] = vz[j]
    }
    count = next
  }

  function sort() {
    start.fill(0)
    for (let i = 0; i < count; i++) {
      const c = Math.min(NX - 1, ((x[i] - LOW[0]) / SEE) | 0) + NX * (Math.min(NY - 1, ((y[i] - LOW[1]) / SEE) | 0) + NY * Math.min(NZ - 1, ((z[i] - LOW[2]) / SEE) | 0))
      cell[i] = c
      start[c]++
    }
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1]
    for (let i = 0; i < count; i++) {
      const k = --start[cell[i]]
      order[k] = i
      const at = k * 6
      sorted[at] = x[i]; sorted[at + 1] = y[i]; sorted[at + 2] = z[i]; sorted[at + 3] = vx[i]; sorted[at + 4] = vy[i]; sorted[at + 5] = vz[i]
    }
  }

  function hunt(dt, t) {
    falcon.sent -= dt
    falcon.dive += dt
    // It climbs and circles, then stoops through the middle of the flock.
    const stoop = falcon.dive % 7 > 3.6
    let tx = centre[0] + Math.cos(t * 0.8) * 38, ty = centre[1] + 22, tz = centre[2] + Math.sin(t * 0.8) * 22
    if (stoop) [tx, ty, tz] = centre
    if (falcon.sent > 0) [tx, ty, tz] = falcon.to
    const top = falcon.sent > 0 || stoop ? 46 : 30
    const dx = tx - falcon.x, dy = ty - falcon.y, dz = tz - falcon.z
    const d = Math.hypot(dx, dy, dz) || 1, pull = Math.min(1, dt * (falcon.sent > 0 ? 4 : 2))
    falcon.vx += ((dx / d) * top - falcon.vx) * pull
    falcon.vy += ((dy / d) * top - falcon.vy) * pull
    falcon.vz += ((dz / d) * top - falcon.vz) * pull
    falcon.x += falcon.vx * dt; falcon.y += falcon.vy * dt; falcon.z += falcon.vz * dt
  }

  /** `every` is 1 to let all birds think now, or 2 to let half of them think and the others fly on. */
  function steer(t, sound, follow, every) {
    const k = follow / 100
    const align = 4.5 * k * k, gather = 0.2 + 0.9 * k
    // A bird that pays little heed to the others wanders its own way.
    const wander = 45 * (1 - k) ** 2
    const heard = sound.voice && !sound.breath
    const fright = heard ? Math.max(0, sound.loud - 0.55) * 2.4 : 0
    // The roost the flock wheels over. A high voice lifts it.
    const homeX = 18 * Math.sin(t * 0.23), homeY = 6 + 7 * Math.sin(t * 0.37) + (heard ? 8 * sound.tone * sound.loud : 0), homeZ = 13 * Math.sin(t * 0.31)
    for (let s = turn % every; s < count; s += every) {
      const i = order[s], at = s * 6
      const px = sorted[at], py = sorted[at + 1], pz = sorted[at + 2], ux = sorted[at + 3], uy = sorted[at + 4], uz = sorted[at + 5]
      const home = Math.min(NX - 1, ((px - LOW[0]) / SEE) | 0), up = Math.min(NY - 1, ((py - LOW[1]) / SEE) | 0), deep = Math.min(NZ - 1, ((pz - LOW[2]) / SEE) | 0)
      // Only the cells on the near side of the bird can hold a close neighbour.
      const sideX = px - LOW[0] - home * SEE < SEE / 2 ? -1 : 1, sideY = py - LOW[1] - up * SEE < SEE / 2 ? -1 : 1, sideZ = pz - LOW[2] - deep * SEE < SEE / 2 ? -1 : 1
      let n = 0, sx = 0, sy = 0, sz = 0, mx = 0, my = 0, mz = 0, cx = 0, cy = 0, cz = 0
      look: for (let c = 0; c < 8; c++) {
        const col = home + (c & 1 ? sideX : 0), row = up + (c & 2 ? sideY : 0), layer = deep + (c & 4 ? sideZ : 0)
        if (col < 0 || col >= NX || row < 0 || row >= NY || layer < 0 || layer >= NZ) continue
        const q = col + NX * (row + NY * layer), from = start[q], size = start[q + 1] - from
        // Each bird starts at another place in a crowded cell, so all do not watch the same few.
        for (let m = 0, j = size ? (s * 7) % size : 0; m < size; m++, j = j + 1 === size ? 0 : j + 1) {
          const o = (from + j) * 6
          const dx = sorted[o] - px, dy = sorted[o + 1] - py, dz = sorted[o + 2] - pz, d = dx * dx + dy * dy + dz * dz
          if (d > SEE * SEE || d === 0) continue
          cx += dx; cy += dy; cz += dz
          mx += sorted[o + 3]; my += sorted[o + 4]; mz += sorted[o + 5]
          if (d < ROOM * ROOM) {
            const push = (ROOM * ROOM - d) / (d + 0.2)
            sx -= dx * push; sy -= dy * push; sz -= dz * push
          }
          if (++n === WATCH) break look
        }
      }
      let fx = 0, fy = 0, fz = 0
      if (n) {
        fx = sx * 4 + (mx / n - ux) * align + (cx / n) * gather
        fy = sy * 4 + (my / n - uy) * align + (cy / n) * gather
        fz = sz * 4 + (mz / n - uz) * align + (cz / n) * gather
      }
      // The further from the roost, the stronger its pull.
      const hx = homeX - px, hy = homeY - py, hz = homeZ - pz
      const far = 0.022 + 0.0006 * Math.hypot(hx, hy * 2, hz * 1.5)
      fx += hx * far; fy += hy * far * 3; fz += hz * far * 2
      // They wheel round the roost, and slow gusts fold and stretch the flock into sheets.
      const round = 7 / (Math.hypot(hx, hz) + 12)
      fx += -hz * round; fz += hx * round
      fx += 6 * Math.sin(py * 0.16 + t * 0.9) * Math.cos(pz * 0.1 - t * 0.4)
      fy += 7 * Math.sin(px * 0.11 - t * 1.6) * Math.cos(pz * 0.09 + t * 0.5)
      fz += 6 * Math.cos(px * 0.09 + py * 0.13 + t * 0.7)
      if (wander > 1) {
        fx += wander * Math.sin(t * 2.3 + i * 12.9); fy += wander * 0.6 * Math.sin(t * 1.9 + i * 4.1); fz += wander * Math.sin(t * 2.7 + i * 7.7)
      }
      if (falcon.on) {
        const dx = px - falcon.x, dy = py - falcon.y, dz = pz - falcon.z, d = Math.hypot(dx, dy, dz) || 1
        if (d < 17) {
          const force = (260 * (1 - d / 17)) / d
          fx += dx * force; fy += dy * force; fz += dz * force
        }
      }
      if (scare.left > 0) {
        const dx = px - scare.at[0], dy = py - scare.at[1], dz = (pz - scare.at[2]) * 0.3, d = Math.hypot(dx, dy, dz) || 1
        if (d < 22) { const force = (220 * (1 - d / 22)) / d; fx += dx * force; fy += dy * force; fz += dz * force }
      }
      if (fright) {
        const dx = px - centre[0], dy = py - centre[1], dz = pz - centre[2], d = Math.hypot(dx, dy, dz) + 3
        fx += (dx / d) * 80 * fright; fy += (dy / d) * 80 * fright; fz += (dz / d) * 80 * fright
      } else if (heard && sound.loud > 0.05) {
        // A soft voice draws them together.
        fx += (centre[0] - px) * 0.2; fy += (centre[1] - py) * 0.2; fz += (centre[2] - pz) * 0.2
      }
      // They turn away from the edge of their air, harder the closer it is.
      fx += 2 * (Math.max(0, -46 - px) - Math.max(0, px - 46))
      fy += 3 * (Math.max(0, -13 - py) - Math.max(0, py - 32))
      fz += 2 * (Math.max(0, -28 - pz) - Math.max(0, pz - 28))
      ax[i] = fx; ay[i] = fy; az[i] = fz
    }
  }

  function fly(dt, fright) {
    const top = FAST + 14 * fright
    let cx = 0, cy = 0, cz = 0
    for (let i = 0; i < count; i++) {
      // The part of the push that goes sideways makes a bird lean into the turn.
      const flat = Math.hypot(vx[i], vz[i]) || 1
      const lean = Math.max(-1.2, Math.min(1.2, (az[i] * vx[i] - ax[i] * vz[i]) / flat / 22))
      bank[i] += (lean - bank[i]) * Math.min(1, dt * 6)
      let u = vx[i] + ax[i] * dt, v = vy[i] + ay[i] * dt, w = vz[i] + az[i] * dt
      // Birds fly flat more than they climb.
      v *= 1 - dt * 0.6
      const speed = Math.hypot(u, v, w) || 1, keep = Math.min(top, Math.max(SLOW, speed)) / speed
      vx[i] = u *= keep; vy[i] = v *= keep; vz[i] = w *= keep
      cx += x[i] = Math.min(HIGH[0], Math.max(LOW[0], x[i] + u * dt))
      cy += y[i] = Math.min(HIGH[1], Math.max(LOW[1], y[i] + v * dt))
      cz += z[i] = Math.min(HIGH[2], Math.max(LOW[2], z[i] + w * dt))
      flap[i] = (flap[i] + dt * (20 + (i % 7))) % 6283.19
    }
    centre[0] = cx / count; centre[1] = cy / count; centre[2] = cz / count
  }

  function reset() {
    for (let i = 0; i < count; i++) place(i)
    Object.assign(falcon, { x: -60, y: 32, z: 0, vx: 30, vy: 0, vz: 0, sent: 0, dive: 0 })
    scare.left = 0
    centre.splice(0, 3, 0, 6, 0)
    // A few seconds pass unseen, so the first picture is already a flock.
    const quiet = { loud: 0, tone: 0, breath: false, voice: false }
    for (let i = 0; i < 45; i++) {
      turn++
      sort()
      steer(i / 20, quiet, 60, 2)
      fly(1 / 20, 0)
    }
  }
  reset()

  return {
    x, y, z, vx, vy, vz, bank, flap, falcon, centre, reset,
    get count() { return count },
    step(dt, t, sound, values) {
      if (values.birds !== count) resize(Math.min(MOST, values.birds))
      falcon.on = !!values.falcon
      if (falcon.on) hunt(dt, t)
      scare.left -= dt
      turn++
      sort()
      steer(t, sound, values.follow, detail < 1 ? 2 : 1)
      fly(dt, sound.voice && !sound.breath ? Math.max(0, sound.loud - 0.55) * 2.2 : 0)
    },
    /** The falcon goes where the press is. Without it, the press itself startles. */
    send(at) {
      if (falcon.on) {
        falcon.to = at
        falcon.sent = 2.2
      } else scare = { at, left: 0.5 }
    },
    measure() {
      let speed = 0
      for (let i = 0; i < count; i++) speed += Math.hypot(vx[i], vy[i], vz[i])
      // A hundred birds, each compared with every other one: the closest, and which way those round it fly.
      let apart = 0, same = 0
      for (let s = 0; s < 100; s++) {
        const i = (((s + 0.5) * count) / 100) | 0
        let best = Infinity, mx = 0, my = 0, mz = 0
        for (let j = 0; j < count; j++) {
          if (j === i) continue
          const d = (x[j] - x[i]) ** 2 + (y[j] - y[i]) ** 2 + (z[j] - z[i]) ** 2
          if (d < best) best = d
          if (d < 64) { mx += vx[j]; my += vy[j]; mz += vz[j] }
        }
        apart += Math.sqrt(best)
        const both = Math.hypot(mx, my, mz) * Math.hypot(vx[i], vy[i], vz[i])
        if (both) same += Math.max(0, (mx * vx[i] + my * vy[i] + mz * vz[i]) / both)
      }
      return { aligned: same, speed: speed / count, apart: apart / 100 }
    },
  }
}

// ---------- The picture ----------

/** The camera: where it stands, how narrow it looks, and how far down the horizon sits. */
const EYE = [0, -22, -122], ZOOM = 2.75, HORIZON = -0.62

const SKY_VERTEX = `#version 300 es
out vec2 uv;
void main(){ uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., 0., 1.); }`
const SKY = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform float horizon, shape;
float hill(float u, float a, float b){ return a * sin(u * 7.3 + b) + a * .6 * sin(u * 17.1 + b * 2.) + a * .25 * sin(u * 53. + b); }
void main(){
  float h = uv.y - horizon;
  vec3 c = mix(vec3(.99, .68, .42), vec3(.84, .57, .57), smoothstep(0., .18, h));
  c = mix(c, vec3(.55, .50, .68), smoothstep(.16, .48, h));
  c = mix(c, vec3(.22, .29, .50), smoothstep(.45, .85, h));
  vec2 sun = vec2((uv.x - .72) * shape, h - .035);
  c += vec3(1., .55, .2) * .42 * exp(-dot(sun, sun) * 14.) + vec3(1., .86, .6) * (1. - smoothstep(.038, .042, length(sun))) * .8;
  float cloud = sin(uv.x * 5. + sin(h * 40.)) * sin(h * 55. + uv.x * 9.);
  c += vec3(.12, .05, .03) * smoothstep(.35, 1., cloud) * smoothstep(.02, .1, h) * (1. - smoothstep(.2, .4, h));
  // Two lines of hills and reeds under the sky.
  if (h < .012 + hill(uv.x, .012, 1.)) c = vec3(.23, .17, .28);
  if (h < -.05 + hill(uv.x, .016, 4.) + .012 * abs(sin(uv.x * 260.)) * abs(sin(uv.x * 71.))) c = vec3(.07, .05, .09);
  o = vec4(c, 1.);
}`
const BIRD_VERTEX = `#version 300 es
in vec3 part; in vec3 at; in vec3 way; in vec3 pose; uniform float shape; out float haze; out float hunter;
void main(){
  vec3 f = normalize(way), r = normalize(cross(vec3(0., 1., 0.), f) + vec3(1e-4, 0., 0.)), u = cross(f, r);
  float c = cos(pose.x), s = sin(pose.x);
  vec3 side = r * c + u * s, top = u * c - r * s;
  float wing = abs(part.x), beat = sin(pose.y);
  vec3 p = part; p.y += wing * beat * .75; p.x *= 1. - .18 * abs(beat);
  vec3 d = at + pose.z * (side * p.x + top * p.y + f * p.z) - vec3(${EYE.map((n) => n.toFixed(1))});
  haze = clamp((d.z - 95.) / 65., 0., 1.); hunter = step(2., pose.z);
  gl_Position = vec4(d.x * ${ZOOM} / shape, d.y * ${ZOOM} + (${HORIZON}) * d.z, 0., d.z);
}`
const BIRD = `#version 300 es
precision highp float; in float haze; in float hunter; out vec4 o;
void main(){ vec3 c = mix(vec3(.03, .022, .045), vec3(.34, .26, .40), haze); float a = mix(.95, .55, haze); if (hunter > .5) { c = vec3(.36, .06, .02); a = 1.; } o = vec4(c, a); }`

/** One starling as triangles: right, up, forward. */
const SHAPE = new Float32Array([
  0, 0, 0.75, -0.14, 0, 0, 0.14, 0, 0,
  -0.14, 0, 0, 0.14, 0, 0, 0, 0, -0.65,
  0, 0, 0.28, -1.05, 0, -0.22, 0, 0, -0.2,
  0, 0, 0.28, 1.05, 0, -0.22, 0, 0, -0.2,
])

export function flock(canvas, detail = 1) {
  const gl = canvas.getContext('webgl2', { alpha: false, depth: false })
  if (!gl) return
  const program = (vertex, fragment) => {
    const made = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader))
      gl.attachShader(made, shader)
    }
    gl.linkProgram(made)
    return made
  }
  const sky = program(SKY_VERTEX, SKY), birds = program(BIRD_VERTEX, BIRD)
  const shape = canvas.width / canvas.height
  const model = murmuration(detail)
  // Nine numbers for each bird, and for the falcon after the last: where, which way, lean, wing beat and size.
  const data = new Float32Array((MOST + 1) * 9)
  const empty = gl.createVertexArray(), array = gl.createVertexArray()
  gl.bindVertexArray(array)
  const attribute = (name, stride, offset, divisor) => {
    const place = gl.getAttribLocation(birds, name)
    gl.enableVertexAttribArray(place)
    gl.vertexAttribPointer(place, 3, gl.FLOAT, false, stride, offset)
    gl.vertexAttribDivisor(place, divisor)
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, SHAPE, gl.STATIC_DRAW)
  attribute('part', 0, 0, 0)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  attribute('at', 36, 0, 1)
  attribute('way', 36, 12, 1)
  attribute('pose', 36, 24, 1)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  const places = { horizon: gl.getUniformLocation(sky, 'horizon'), wide: gl.getUniformLocation(sky, 'shape'), shape: gl.getUniformLocation(birds, 'shape') }

  function draw(t) {
    const { x, y, z, vx, vy, vz, bank, flap, falcon, count } = model
    for (let i = 0, at = 0; i < count; i++, at += 9) {
      data[at] = x[i]; data[at + 1] = y[i]; data[at + 2] = z[i]
      data[at + 3] = vx[i]; data[at + 4] = vy[i]; data[at + 5] = vz[i]
      data[at + 6] = bank[i]; data[at + 7] = flap[i]; data[at + 8] = 0.95
    }
    // The falcon beats its wings for a while, then glides.
    if (falcon.on) data.set([falcon.x, falcon.y, falcon.z, falcon.vx, falcon.vy, falcon.vz, 0, Math.sin(t) > 0.3 ? t * 9 : 0, 3.6], count * 9)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.useProgram(sky)
    gl.bindVertexArray(empty)
    gl.uniform1f(places.horizon, (HORIZON + 1) / 2)
    gl.uniform1f(places.wide, shape)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.useProgram(birds)
    gl.bindVertexArray(array)
    gl.uniform1f(places.shape, shape)
    const all = count + (falcon.on ? 1 : 0)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, all * 9)
    gl.drawArraysInstanced(gl.TRIANGLES, 0, SHAPE.length / 3, all)
  }

  return {
    step(dt, t, sound, values) {
      model.step(dt, t, sound, values)
      draw(t)
    },
    /** A press is a line of sight from the camera. It is followed as far as the middle of the flock. */
    touch({ x, y }) {
      const far = model.centre[2] - EYE[2]
      model.send([((x * 2 - 1) * far * shape) / ZOOM, EYE[1] + ((y * 2 - 1 - HORIZON) * far) / ZOOM, model.centre[2]])
    },
    read() {
      const { aligned, speed, apart } = model.measure()
      return [
        { label: 'Flying like their neighbours', value: Math.round(aligned), unit: '%' },
        { label: 'Average speed', value: Math.round(speed * 10) / 10, unit: 'm/s' },
        { label: 'Nearest neighbour', value: Math.round(apart * 100) / 100, unit: 'm' },
      ]
    },
    reset: model.reset,
  }
}
