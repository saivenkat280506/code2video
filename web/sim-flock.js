/** A flock of birds: nobody leads. Each bird follows three rules about its nearest neighbours, after Craig Reynolds' "Boids" (1987). */
const COUNT = 850
const SEE = 54

export function flock(canvas) {
  const pen = canvas.getContext('2d', { alpha: false })
  const { width: W, height: H } = canvas,
    scale = H / 720,
    see = SEE * scale
  const x = new Float32Array(COUNT), y = new Float32Array(COUNT), vx = new Float32Array(COUNT), vy = new Float32Array(COUNT)
  const across = Math.ceil(W / see), down = Math.ceil(H / see)
  const first = new Int32Array(across * down), after = new Int32Array(COUNT)
  let scare = { x: 0, y: 0, left: 0 }
  function reset() {
    for (let i = 0; i < COUNT; i++) {
      const turn = Math.random() * 6.28, far = Math.sqrt(Math.random()) * H * 0.3
      x[i] = W / 2 + Math.cos(turn) * far
      y[i] = H / 2 + Math.sin(turn) * far
      vx[i] = Math.cos(turn + 1.6) * 120 * scale
      vy[i] = Math.sin(turn + 1.6) * 120 * scale
    }
  }
  reset()
  pen.fillStyle = '#14131c'
  pen.fillRect(0, 0, W, H)
  return {
    touch({ x: at, y: up }) {
      scare = { x: at * W, y: (1 - up) * H, left: 0.35 }
    },
    step(dt, t, { loud, tone, breath, colour }, close) {
      first.fill(-1)
      for (let i = 0; i < COUNT; i++) {
        const cell = Math.min(down - 1, Math.max(0, (y[i] / see) | 0)) * across + Math.min(across - 1, Math.max(0, (x[i] / see) | 0))
        after[i] = first[cell]
        first[cell] = i
      }
      scare.left -= dt
      // The flock circles a slow point. A loud voice startles it, a soft one draws it together.
      const homeX = W * (0.5 + 0.26 * Math.sin(t * 0.37)), homeY = H * (0.5 + 0.2 * Math.sin(t * 0.61) - 0.16 * tone * loud)
      const fright = breath ? 0 : Math.max(0, loud - 0.45) * 2.2,
        top = (150 + 230 * loud) * scale
      for (let i = 0; i < COUNT; i++) {
        let n = 0, sx = 0, sy = 0, ax = 0, ay = 0, cx = 0, cy = 0
        const col = (x[i] / see) | 0, row = (y[i] / see) | 0
        for (let r = Math.max(0, row - 1); r <= Math.min(down - 1, row + 1) && n < 14; r++)
          for (let c = Math.max(0, col - 1); c <= Math.min(across - 1, col + 1) && n < 14; c++)
            for (let j = first[r * across + c]; j >= 0 && n < 14; j = after[j]) {
              if (j === i) continue
              const dx = x[j] - x[i], dy = y[j] - y[i], d = dx * dx + dy * dy
              if (d > see * see || d === 0) continue
              n++
              cx += dx; cy += dy; ax += vx[j]; ay += vy[j]
              if (d < see * see * 0.3) { const k = 1 / Math.sqrt(d); sx -= dx * k; sy -= dy * k }
            }
        let fx = (homeX - x[i]) * 0.32, fy = (homeY - y[i]) * 0.5
        if (n) {
          fx += sx * 170 * scale + (ax / n - vx[i]) * (1 + 3 * close) + (cx / n) * (0.6 + 5 * close)
          fy += sy * 170 * scale + (ay / n - vy[i]) * (1 + 3 * close) + (cy / n) * (0.6 + 5 * close)
        }
        const flee = (fromX, fromY, force) => {
          const dx = x[i] - fromX, dy = y[i] - fromY, d = Math.hypot(dx, dy) + 20
          fx += (dx / d) * force * scale * Math.exp(-d / (260 * scale)); fy += (dy / d) * force * scale * Math.exp(-d / (260 * scale))
        }
        if (fright) flee(homeX, homeY, 2600 * fright)
        if (scare.left > 0) flee(scare.x, scare.y, 3200)
        // They turn away before a wall, harder the closer it is.
        const edge = 90 * scale, wall = 1500 * scale
        fx += wall * (Math.max(0, 1 - x[i] / edge) - Math.max(0, 1 - (W - x[i]) / edge))
        fy += wall * (Math.max(0, 1 - y[i] / edge) - Math.max(0, 1 - (H - y[i]) / edge))
        vx[i] += fx * dt; vy[i] += fy * dt
        const v = Math.hypot(vx[i], vy[i]) || 1, want = Math.min(top, Math.max(80 * scale, v))
        vx[i] *= want / v; vy[i] *= want / v
        x[i] = Math.min(W - 1, Math.max(0, x[i] + vx[i] * dt)); y[i] = Math.min(H - 1, Math.max(0, y[i] + vy[i] * dt))
      }
      // The picture before fades instead of going at once, which leaves short trails.
      pen.fillStyle = 'rgb(20 19 28 / .36)'
      pen.fillRect(0, 0, W, H)
      const [r, g, b] = colour.map((c) => Math.round(Math.min(1, 0.32 + c * 0.75) * 255))
      pen.fillStyle = `rgb(${r} ${g} ${b})`
      pen.beginPath()
      for (let i = 0; i < COUNT; i++) {
        const v = Math.hypot(vx[i], vy[i]) || 1, dx = (vx[i] / v) * 8.5 * scale, dy = (vy[i] / v) * 8.5 * scale
        pen.moveTo(x[i] + dx, y[i] + dy)
        pen.lineTo(x[i] - dx * 0.7 - dy * 0.42, y[i] - dy * 0.7 + dx * 0.42)
        pen.lineTo(x[i] - dx * 0.7 + dy * 0.42, y[i] - dy * 0.7 - dx * 0.42)
      }
      pen.fill()
    },
    reset,
  }
}
