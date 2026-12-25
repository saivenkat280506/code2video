import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { flock } from '../web/sim-flock.js'

const web = new URL('../web/', import.meta.url)
const read = (name: string) => readFile(new URL(name, web), 'utf8')

test('the lab offers the simulations it has, and every feeling of the voice clips', async () => {
  const page = await read('simulations/index.html'), code = await read('simulations.js')
  const buttons = [...page.matchAll(/data-kind="(\w+)"/g)].map((x) => x[1])
  assert.deepEqual(buttons, [...code.matchAll(/^  (\w+): \{\n    make:/gm)].map((x) => x[1]))
  const moods = code.match(/const MOODS = \{([\s\S]+?)\n\}/)![1]
  assert.deepEqual([...moods.matchAll(/(\w+): \[/g)].map((x) => x[1]).sort(), JSON.parse(await read('lab/lab.json')).moods.sort())
})

test('the birds stay in the picture and keep moving, through a shout and a tap', () => {
  const at: number[][] = []
  const pen: any = { fillRect() {}, beginPath() {}, fill() {}, lineTo() {}, moveTo: (x: number, y: number) => at.push([x, y]) }
  const birds = flock({ width: 1280, height: 720, getContext: () => pen } as any)
  const voice = (loud: number) => ({ loud, tone: 0.6, breath: false, colour: [1, 0.4, 0.1] })
  for (let i = 0; i < 240; i++) {
    if (i === 100) birds.touch({ x: 0.5, y: 0.5 })
    at.length = 0
    birds.step(1 / 60, i / 60, voice(i > 60 && i < 120 ? 1 : 0.2), 0.4)
  }
  assert.equal(at.length, 850)
  // A beak may reach a little past the edge.
  assert.ok(at.every(([x, y]) => x > -12 && x < 1292 && y > -12 && y < 732), 'a bird left the picture')
  assert.ok(at.filter(([x, y]) => x < 12 || x > 1268 || y < 12 || y > 708).length < 40, 'birds stick to the walls')
})
