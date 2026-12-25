/*
 * Runs a simulation that a model wrote. This file is not loaded by itself: sim-frame.js puts the code in place of the
 * line below and starts the whole as a worker, inside a frame that has no origin and no network. A worker that hangs can be ended.
 */
const W = 1280, H = 720, TAU = Math.PI * 2
const look = { bg: '#12111c', ink: '#f4efe6', soft: '#2a2940', accent: '#ff7a2f', second: '#5b7bff', third: '#ffc24a' }
const { words, design } = SETTINGS
let seed = 1
/** The same numbers every time, so that two runs differ only by their controls. */
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const clamp = (v, low, high) => Math.min(high, Math.max(low, v))
const lerp = (a, b, k) => a + (b - a) * k
/** The labels of one picture, for the review. */
let labels = []
function label(p, text, x, y, size = 26, colour = look.ink, align = 'center') {
  p.save()
  p.globalAlpha = 1
  p.font = `650 ${size}px system-ui, "Kohinoor Devanagari", "Noto Sans Devanagari", "Noto Sans Telugu", sans-serif`
  p.textAlign = align
  p.textBaseline = 'middle'
  const wide = p.measureText(String(text)).width
  p.lineWidth = size / 5
  p.lineJoin = 'round'
  p.strokeStyle = look.bg
  p.strokeText(String(text), x, y)
  p.fillStyle = colour
  p.fillText(String(text), x, y)
  p.restore()
  labels.push({ text: String(text), size, left: x - (align === 'center' ? wide / 2 : align === 'right' ? wide : 0), top: y - size / 2, wide })
}
function arrow(p, x1, y1, x2, y2, colour, width = 5) {
  const long = Math.hypot(x2 - x1, y2 - y1)
  if (!(long > 2)) return
  const ux = (x2 - x1) / long, uy = (y2 - y1) / long, head = Math.min(long, width * 3.4)
  p.save()
  p.strokeStyle = p.fillStyle = colour
  p.lineWidth = width
  p.lineCap = 'round'
  p.beginPath()
  p.moveTo(x1, y1)
  p.lineTo(x2 - ux * head * 0.8, y2 - uy * head * 0.8)
  p.stroke()
  p.beginPath()
  p.moveTo(x2, y2)
  p.lineTo(x2 - ux * head - uy * head * 0.55, y2 - uy * head + ux * head * 0.55)
  p.lineTo(x2 - ux * head + uy * head * 0.55, y2 - uy * head - ux * head * 0.55)
  p.fill()
  p.restore()
}
function ball(p, x, y, r, colour) {
  if (!(r > 0)) return
  p.save()
  p.fillStyle = colour
  p.beginPath()
  p.arc(x, y, r, 0, TAU)
  p.fill()
  const light = p.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r)
  light.addColorStop(0, 'rgb(255 255 255 / .5)')
  light.addColorStop(0.45, 'rgb(255 255 255 / 0)')
  light.addColorStop(1, 'rgb(0 0 0 / .35)')
  p.fillStyle = light
  p.fill()
  p.restore()
}
function glow(p, x, y, r, colour) {
  if (!(r > 0)) return
  p.save()
  const light = p.createRadialGradient(x, y, 0, x, y, r)
  light.addColorStop(0, colour)
  light.addColorStop(1, 'rgb(0 0 0 / 0)')
  p.globalAlpha *= 0.55
  p.fillStyle = light
  p.fillRect(x - r, y - r, r * 2, r * 2)
  p.restore()
}

const program = (() => {
  'use strict'
  /*CODE*/
  return { setup, step, draw, read }
})()

// ---------- Running ----------

const DT = 1 / 60
const START = Object.fromEntries(design.controls.map(({ id, start }) => [id, start]))
const send = postMessage.bind(globalThis)
const meters = (s, c) => {
  const read = program.read(s, c) ?? {}
  return Object.fromEntries(design.meters.map(({ id }) => [id, Number(read[id])]))
}
function begin(c) {
  seed = 1
  return program.setup({ ...c })
}
function paint(p, s, c, scale) {
  labels = []
  p.setTransform(scale, 0, 0, scale, 0, 0)
  p.globalAlpha = 1
  p.globalCompositeOperation = 'source-over'
  p.shadowBlur = 0
  p.setLineDash([])
  p.fillStyle = look.bg
  p.fillRect(0, 0, W, H)
  p.save()
  program.draw(p, s, c)
  p.restore()
}
let controls = { ...START }, state, pen, moving = false, last = 0, owed = 0, told = 0
function frame(now) {
  if (!moving) return
  owed = Math.min(0.1, owed + (last ? (now - last) / 1000 : DT))
  last = now
  while (owed >= DT) {
    program.step(state, controls, DT)
    owed -= DT
  }
  paint(pen, state, controls, pen.canvas.width / W)
  if (now - told > 150) {
    told = now
    send({ type: 'beat', meters: meters(state, controls) })
  }
  requestAnimationFrame(frame)
}

// ---------- Self Review ----------

const SMALL = { width: 160, height: 90 }
const look2 = (p) => p.getImageData(0, 0, SMALL.width, SMALL.height).data
/** How much of the picture differs, from 0 to 1. */
function apart(a, b) {
  let n = 0
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 36) n++
  return n / (a.length / 4)
}
/** Runs from the start for some seconds. Answers the average of each meter, and pictures at the asked moments. */
function trial(c, seconds, moments, p) {
  const s = begin(c), sums = {}, pictures = []
  let count = 0, bad
  const began = performance.now()
  for (let i = 1; i <= seconds * 60; i++) {
    program.step(s, c, DT)
    if (i % 6 === 0) {
      const now = meters(s, c)
      for (const [id, value] of Object.entries(now)) {
        if (!Number.isFinite(value)) bad ??= id
        sums[id] = (sums[id] ?? 0) + value
      }
      count++
    }
    if (moments.includes(i)) {
      paint(p, s, c, SMALL.width / W)
      pictures.push(look2(p))
    }
  }
  const mean = Object.fromEntries(Object.entries(sums).map(([id, sum]) => [id, sum / count]))
  return { mean, pictures, bad, cost: (performance.now() - began) / (seconds * 60) }
}
const way = (from, to) => {
  const change = (to - from) / Math.max(Math.abs(from), Math.abs(to), 1e-9)
  return Math.abs(to - from) < 1e-9 ? 'same' : change > 0.04 ? 'up' : change < -0.04 ? 'down' : 'same'
}
function review() {
  const problems = []
  const p = new OffscreenCanvas(SMALL.width, SMALL.height).getContext('2d', { willReadFrequently: true })
  const base = trial(START, 10, [12, 120, 210], p)
  if (base.bad) problems.push(`the meter "${base.bad}" is not a number`)
  if (base.cost > 6) problems.push(`it is too slow: ${base.cost.toFixed(1)} ms for one step`)
  const [first, second, third] = base.pictures
  const empty = first.map((_, i) => [18, 17, 28, 255][i % 4])
  if (apart(first, empty) < 0.03 && apart(third, empty) < 0.03) problems.push('the stage is almost blank; draw larger things and their setting')
  if (apart(second, third) < 0.0015) problems.push('nothing moves')
  for (const { text, left, top, wide, size } of labels) {
    if (left < 8 || left + wide > W - 8 || top < 8 || top + size > H - 8) problems.push(`the label "${text}" leaves the stage`)
    if (size < 18) problems.push(`the label "${text}" is too small`)
  }
  for (const [i, a] of labels.entries())
    for (const b of labels.slice(i + 1))
      if (a.left < b.left + b.wide && b.left < a.left + a.wide && a.top < b.top + b.size && b.top < a.top + a.size) problems.push(`the labels "${a.text}" and "${b.text}" overlap`)
  // Each control has to do something that can be seen or measured.
  for (const { id, min, max } of design.controls) {
    const low = trial({ ...START, [id]: min }, 4, [120, 240], p), high = trial({ ...START, [id]: max }, 4, [120, 240], p)
    const seen = Math.max(...low.pictures.map((x, i) => apart(x, high.pictures[i])))
    if (low.bad || high.bad) problems.push(`the meter "${low.bad ?? high.bad}" is not a number when "${id}" is at ${low.bad ? min : max}`)
    else if (seen < 0.004 && design.meters.every((m) => way(low.mean[m.id], high.mean[m.id]) === 'same')) problems.push(`the control "${id}" changes nothing`)
  }
  // What the student is told must be what the simulation does.
  const experiments = design.experiments.map(({ set, meter, goes }, i) => {
    const { mean } = trial({ ...START, ...set }, 10, [], p)
    const from = base.mean[meter], to = mean[meter], went = way(from, to)
    if (went !== goes) problems.push(`experiment ${i + 1} (${JSON.stringify(set)}) says that "${meter}" goes ${goes}, but over 10 seconds its average went from ${from.toPrecision(3)} to ${to.toPrecision(3)}; correct the physics or how the meter is computed`)
    return { from, to, ok: went === goes }
  })
  return { problems: [...new Set(problems)].slice(0, 8), experiments }
}

onmessage = ({ data }) => {
  try {
    if (data.type === 'review') send({ type: 'reviewed', ...review() })
    if (data.type === 'start') {
      pen = data.canvas.getContext('2d', { alpha: false })
      state = begin(controls)
      paint(pen, state, controls, pen.canvas.width / W)
      send({ type: 'beat', meters: meters(state, controls) })
    }
    if (data.type === 'set') controls = { ...controls, ...data.controls }
    if (data.type === 'again') state = begin(controls)
    if (data.type === 'move' && moving !== data.on) {
      moving = data.on
      last = 0
      if (moving) requestAnimationFrame(frame)
      else if (pen) paint(pen, state, controls, pen.canvas.width / W)
    }
  } catch (error) {
    moving = false
    send({ type: 'failed', message: String(error?.message ?? error).slice(0, 300) })
  }
}
addEventListener('error', (event) => {
  event.preventDefault()
  moving = false
  send({ type: 'failed', message: String(event.message).slice(0, 300) })
})
send({ type: 'ready' })
