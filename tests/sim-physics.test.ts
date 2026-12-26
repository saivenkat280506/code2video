import assert from 'node:assert/strict'
import test from 'node:test'
import { info as ink } from '../web/sim-fluid.js'
import { info as poolInfo, pool } from '../web/sim-water.js'
import { BODIES, info as windInfo, tunnel } from '../web/sim-wind.js'

const calm = { depth: 0.7, gravity: 9.81, density: 450 }
const finite = (list: Float32Array | Float64Array) => list.every(Number.isFinite)
const near = (value: number, wanted: number, part: number) => assert.ok(Math.abs(value - wanted) <= wanted * part, `${value} is not near ${wanted}`)

test('the controls follow the contract of the page', () => {
  for (const { name, about, science, controls } of [ink, poolInfo, windInfo] as any[]) {
    assert.ok(name && about && science && controls.length >= 2 && controls.length <= 3)
    for (const { min, max, start, options } of controls) {
      assert.ok(min <= start && start <= max)
      if (options) assert.ok(options.some(({ value }: any) => value === start))
    }
  }
})

test('a wave runs with the speed the depth gives it', () => {
  for (const depth of [0.25, 0.7, 1.2]) {
    const water = pool(256, 160), wanted = Math.sqrt(9.81 * depth)
    water.ball.y = 50
    water.drop(-1.2, 0, -0.04, 0.08)
    let best = 0, when = 0
    for (let t = 0; t < 2.6 / wanted; t += 1 / 240) {
      water.step(1 / 240, { ...calm, depth })
      const height = water.h[water.at(0.8, 0)]
      if (height > best) [best, when] = [height, t]
    }
    near(2 / when, wanted, 0.03)
  }
})

test('the ball floats as deep as its weight asks, and a heavy one sinks', () => {
  for (const [density, under] of [[200, 0.2], [450, 0.45], [800, 0.8], [1400, 1]]) {
    const water = pool(160, 100)
    let sum = 0
    for (let i = 0; i < 1500; i++) {
      water.step(1 / 60, { ...calm, density })
      if (i >= 1000) sum += water.ball.under / 500
    }
    near(sum, under, 0.06)
    if (density > 1000) near(-water.ball.y, 0.5, 0.01)
  }
})

test('the pool keeps its water and stays calm enough, whatever is chosen', () => {
  for (const depth of [0.25, 1.2])
    for (const gravity of [1.62, 9.81])
      for (const density of [100, 1500]) {
        const water = pool(160, 100)
        for (let i = 0; i < 700; i++) {
          if (i % 40 === 0) water.drop(Math.sin(i) * 1.6, Math.cos(i), 0.095, 0.06)
          water.ball.held = i % 300 < 100 ? { x: Math.sin(i / 9), z: Math.cos(i / 7) * 0.7 } : undefined
          water.step(1 / 30, { depth, gravity, density }, i % 350 < 150 ? { strength: 0.05, pitch: 7.8 } : undefined)
        }
        assert.ok(finite(water.h) && Math.abs(water.ball.y) < 1.5)
        const level = water.h.reduce((sum, h) => sum + h, 0) / water.h.length
        assert.ok(Math.abs(level) < 0.012, `the level went to ${level}`)
      }
})

/** The average push on a body, after the wake has formed. */
function push(body: number, angle = 0, nx = 170, ny = 87) {
  const air = tunnel(nx, ny)
  air.place(BODIES[body].line, BODIES[body].at as any, angle)
  air.reset()
  let drag = 0, lift = 0
  for (let i = 0; i < 1000; i++) {
    air.step()
    if (i >= 400) {
      drag += air.drag / 600
      lift += air.lift / 600
    }
  }
  assert.ok(finite(air.u) && finite(air.v) && finite(air.p))
  return { drag, lift }
}

test('the wind pushes a blunt body more than a smooth one, and lifts a tilted wing', () => {
  const [ball, flat, wing, car, truck] = [push(0), push(1), push(1, 0.2), push(2), push(3)]
  near(ball.drag, 0.384, 0.15)
  assert.ok(Math.abs(ball.lift) < 0.15 * ball.drag)
  assert.ok(flat.drag < 0.2 * ball.drag, `wing ${flat.drag}, ball ${ball.drag}`)
  assert.ok(car.drag < 0.6 * truck.drag, `car ${car.drag}, truck ${truck.drag}`)
  assert.ok(Math.abs(flat.lift) < 0.1 && wing.lift > 0.2, `lift ${flat.lift} and ${wing.lift}`)
  assert.ok(push(1, -0.2).lift < -0.2)
})

test('the air that flows in also flows out', () => {
  const air = tunnel(170, 87)
  air.place(BODIES[3].line, BODIES[3].at as any)
  for (let i = 0; i < 300; i++) air.step()
  let into = 0, out = 0
  for (let j = 0; j < 87; j++) {
    into += air.u[j * 171]
    out += air.u[170 + j * 171]
  }
  near(out, into, 0.06)
})
