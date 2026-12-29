import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { info as flockInfo, murmuration } from '../web/sim-flock.js'
import { info as fluidInfo } from '../web/sim-fluid.js'
import { info as waterInfo } from '../web/sim-water.js'
import { info as windInfo } from '../web/sim-wind.js'

const web = new URL('../web/', import.meta.url)
const read = (name: string) => readFile(new URL(name, web), 'utf8')

test('the lab offers the simulations it has, and every feeling of the voice clips', async () => {
  const page = await read('simulations/index.html'), code = await read('simulations.js')
  const buttons = [...page.matchAll(/data-kind="(\w+)"/g)].map((x) => x[1])
  assert.deepEqual(buttons, ['water', 'wind', 'fluid', 'flock'])
  assert.deepEqual(buttons, [...code.matchAll(/^  (\w+): \{ make:/gm)].map((x) => x[1]))
  const moods = code.match(/const MOODS = \{([\s\S]+?)\n\}/)![1]
  assert.deepEqual([...moods.matchAll(/(\w+): \[/g)].map((x) => x[1]).sort(), JSON.parse(await read('lab/lab.json')).moods.sort())
})

test('the ball is set by its density, with a mark at fresh water', () => {
  const density: any = waterInfo.controls.find(({ id }: any) => id === 'density')
  assert.deepEqual([density.label, density.unit, density.mark.value], ['Ball density', 'kg/m³', 1000])
})

test('every simulation says what it is and what can be changed', () => {
  for (const info of [waterInfo, windInfo, fluidInfo, flockInfo] as any[]) {
    for (const word of [info.name, info.about, info.science]) assert.ok(word.length > 3)
    assert.ok(info.controls.length, info.name)
    for (const { id, label, min, max, step, start, options, mark } of info.controls) {
      assert.ok(id && label && min < max && step > 0 && start >= min && start <= max, `${info.name}: ${id}`)
      if (options) assert.ok(options.some((o: any) => o.value === start), `${info.name}: ${id} starts on no choice`)
      if (mark) assert.ok(mark.label && mark.value > min && mark.value < max && (mark.value - min) % step === 0, `${info.name}: ${id} cannot be set to its mark`)
    }
  }
})

const quiet = { loud: 0, tone: 0, breath: false, voice: false }
const fly = (birds: any, seconds: number, values: object, sound: object = quiet, from = 0) => {
  for (let i = 0; i < seconds * 60; i++) birds.step(1 / 60, from + i / 60, sound, values)
}
/** How far the birds are from their middle, on average. */
const spread = ({ x, y, z, count, centre }: any) => {
  let sum = 0
  for (let i = 0; i < count; i++) sum += Math.hypot(x[i] - centre[0], y[i] - centre[1], z[i] - centre[2])
  return sum / count
}

test('birds that start in every direction come to fly together, more if they follow closely, and stay in their air', () => {
  const birds = murmuration()
  for (let i = 0; i < birds.count; i++) {
    birds.vx[i] = Math.random() * 40 - 20; birds.vy[i] = Math.random() * 40 - 20; birds.vz[i] = Math.random() * 40 - 20
  }
  const before = birds.measure().aligned
  fly(birds, 6, { birds: 3000, follow: 100, falcon: 0 })
  const { aligned, speed, apart } = birds.measure()
  const loose = murmuration()
  fly(loose, 6, { birds: 3000, follow: 0, falcon: 0 })
  assert.ok(loose.measure().aligned < aligned - 10, 'the slider changes nothing')
  assert.equal(birds.count, 3000)
  assert.ok(before < 40 && aligned > 85, `aligned went from ${before} to ${aligned}`)
  assert.ok(speed >= 11.9 && speed <= 23.1 && apart > 0.4 && apart < 4)
  for (let i = 0; i < birds.count; i++)
    assert.ok(Math.abs(birds.x[i]) <= 90 && birds.y[i] >= -24 && birds.y[i] <= 46 && Math.abs(birds.z[i]) <= 50, 'a bird left its air')
})

test('the flock opens round the falcon, stays one flock, scatters at a shout and takes more birds', () => {
  const birds = murmuration(), values = { birds: 4000, follow: 60, falcon: 1 }
  fly(birds, 2, values)
  const near = (at: number[]) => {
    let n = 0
    for (let i = 0; i < birds.count; i++) if (Math.hypot(birds.x[i] - at[0], birds.y[i] - at[1], birds.z[i] - at[2]) < 8) n++
    return n
  }
  // The falcon is sent into the middle of the flock and follows it there. About 300 birds are that close to the middle without it.
  let beside = 0
  for (let i = 0; i < 90; i++) {
    birds.send([...birds.centre])
    birds.step(1 / 60, 2 + i / 60, quiet, values)
    if (i >= 30) beside += near([birds.falcon.x, birds.falcon.y, birds.falcon.z]) / 60
  }
  assert.ok(beside < 120, `${beside} birds stayed beside the falcon`)
  // Once it has gone, they are still one flock.
  const away = { ...values, falcon: 0 }
  fly(birds, 3, away, quiet, 3.5)
  const calm = spread(birds)
  assert.ok(calm < 30, `the flock broke up: ${calm}`)
  // Without the falcon, a press startles the birds round it.
  const at = [...birds.centre], unpressed = near(at)
  birds.send(at)
  fly(birds, 0.4, away, quiet, 6.5)
  assert.ok(near(at) < unpressed / 2, `a press left ${near(at)} of ${unpressed} birds`)
  fly(birds, 1, { ...values, falcon: 0 }, { loud: 1, tone: 0.6, breath: false, voice: true }, 7)
  assert.ok(spread(birds) > calm * 1.05, 'a shout did not scatter them')
  fly(birds, 1 / 60, { ...values, birds: 7000 })
  assert.equal(birds.count, 7000)
  assert.ok(birds.x.slice(0, 7000).every(Number.isFinite))
})
