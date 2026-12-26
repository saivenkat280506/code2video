import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'
import { handleApi } from '../src/api.ts'
import { memoryCounters } from '../src/limits.ts'
import { handlePublic } from '../src/public.ts'
import { checkSimulation, codeSimulation, designFrom, designSimulation, spoken } from '../src/simulate.ts'

const web = new URL('../web/', import.meta.url)
const read = (name: string) => readFile(new URL(name, web), 'utf8')
const ready = JSON.parse(await read('sims/index.json')) as { id: string; title: string }[]
const load = async (id: string) => JSON.parse(await read(`sims/${id}.json`))
const { design, code } = await load('satellite')
const copy = (change: (d: any) => void) => {
  const next = structuredClone(design)
  change(next)
  return next
}

/** Self Review as the page runs it, with a pen that draws nothing. Pictures cannot be judged here, but numbers can. */
async function review(design: any, code: string) {
  let said: any, turn = 0
  const pen = new Proxy({} as any, {
    get: (t, k) =>
      k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(160 * 90 * 4).fill(40 + (turn++ % 5) * 40) })
      : k === 'measureText' ? (s: string) => ({ width: s.length * 13 })
      : k in t ? t[k]
      : /Gradient/.test(String(k)) ? () => ({ addColorStop() {} })
      : () => {},
    set: (t, k, v) => ((t[k] = v), true),
  })
  const place: any = { performance, OffscreenCanvas: class { getContext() { return pen } }, postMessage: (m: any) => (said = m), addEventListener() {}, requestAnimationFrame() {} }
  const context = vm.createContext(place)
  const source = (await read('sim-worker.js')).replace('SETTINGS', () => JSON.stringify({ words: design.words, design })).replace('/*CODE*/', () => code)
  vm.runInContext(`${source}\n;globalThis.onmessage = onmessage`, context)
  place.onmessage({ data: { type: 'review' } })
  return said
}

for (const { id, title } of ready)
  test(`the ready simulation "${id}" is a valid plan, and its experiments come out as they are told`, async () => {
    const sample = await load(id)
    assert.deepEqual(designFrom(sample.design, sample.design.language), sample.design)
    assert.equal(sample.design.title, title)
    assert.deepEqual(checkSimulation(sample.code), [])
    const { problems, experiments } = await review(sample.design, sample.code)
    assert.deepEqual([...problems], [])
    assert.ok(experiments.length === 3 && experiments.every((e: any) => e.ok))
  })

test('Self Review catches a wrong lesson, a dead control and a number that is none', async () => {
  const wrong = await review(copy((d) => (d.experiments[1].goes = 'up')), code)
  assert.equal(wrong.experiments[1].ok, false)
  assert.match(wrong.problems.join(), /experiment 2 .*"height" goes up/)
  const plain = 'function step(s) { s.t++ } function draw() {}'
  const dead = await review(design, `function setup() { return { t: 0 } } ${plain} function read() { return { height: 5, speed: 5 } }`)
  assert.equal(dead.experiments[0].ok, false)
  const none = await review(design, `function setup() { return { t: 0 } } ${plain} function read() { return { height: 0 / 0, speed: 1 } }`)
  assert.match(none.problems.join(), /"height" is not a number/)
})

test('a plan is refused in words the model can act on', () => {
  const refused = (change: (d: any) => void, message: RegExp) => assert.throws(() => designFrom(copy(change), 'en-IN'), message)
  refused((d) => (d.controls = [d.controls[0]]), /at least 2 controls/)
  refused((d) => (d.controls[0].start = 99), /start between them/)
  refused((d) => (d.controls[0].id = 'constructor'), /short English id/)
  refused((d) => (d.meters[0].id = 'push'), /used twice/)
  refused((d) => (d.experiments[0].set = { wind: 3 }), /not a control/)
  refused((d) => (d.experiments[0].set = { push: 1 }), /move a control/)
  refused((d) => (d.experiments[0].goes = 'sideways'), /up, down or same/)
  assert.throws(() => designFrom(design, 'te-IN'), /Telugu/)
  // A value outside the slider is moved onto it.
  assert.equal(designFrom(copy((d) => (d.experiments[0].set = { push: 50 })), 'en-IN').experiments[0].set.push, 1.18)
})

test('a plan that writes a little too much is cut at a whole sentence, not refused', () => {
  const long = designFrom(copy((d) => {
    d.idea = 'One short sentence that is worth reading here. '.repeat(12)
    d.controls[0].min = String(d.controls[0].min)
  }), 'en-IN')
  assert.ok(long.idea.length <= 420 && long.idea.endsWith('.'))
  assert.equal(typeof long.controls[0].min, 'number')
})

test('code that reaches for the page or a network is refused', () => {
  assert.deepEqual(checkSimulation(code), [])
  for (const bad of ['fetch("x")', 'self.close()', 'new Function("x")', 'setTimeout(f)', 'Math.random()', 'while (true) {}', 'for (;;) {}', 'postMessage(1)', '[].constructor'])
    assert.notDeepEqual(checkSimulation(`${code}\nfunction more() { ${bad} }`), [], bad)
  assert.deepEqual(checkSimulation(`${code}\n// fetch and window are only named here\nconst t = 'document'`), [])
  assert.match(checkSimulation('function setup() {}').join(), /step is missing/)
})

test('a refused plan or program is asked for again with the reason', async () => {
  const asked: string[] = []
  const plans = [copy((d) => (d.meters = [])), design]
  const made = await designSimulation({ topic: 'satellites', language: 'en-IN' }, { chatJson: async ({ user }) => (asked.push(user), plans.shift()) })
  assert.deepEqual(made, design)
  assert.match(asked[1], /at least 1 meter/)
  const programs = ['function setup() { fetch() }', code]
  const done = await codeSimulation({ design }, { chatJson: async ({ user }) => (asked.push(user), { js: programs.shift() }) })
  assert.equal(done.code, code)
  assert.match(asked[3], /Remove fetch/)
})

test('the public site makes only the simulation it planned, three times at most, and reads only its words', async () => {
  let calls = 0
  const sarvam = { chatJson: async ({ model }: any) => (calls++, model.startsWith('sarvam') ? design : { js: code }) }
  const options = { sarvam, counters: memoryCounters(), secret: 's', limits: { visitor: 1 } }
  const send = (path: string, body: any) => handlePublic(path, body, { ip: '1.1.1.1' }, options) as Promise<any>
  const first = await send('/api/simulate', { topic: 'satellites', language: 'en-IN' })
  assert.equal(first.status, 200)
  const { ticket } = first.body
  assert.equal((await send('/api/simulate', { topic: 'satellites', language: 'en-IN' })).status, 429)
  assert.equal((await send('/api/simulate-code', { design })).status, 401)
  assert.equal((await send('/api/simulate-code', { design: copy((d) => (d.physics = 'Something else that the visitor would like to have written for free.')), ticket })).status, 403)
  for (let i = 0; i < 3; i++) assert.equal((await send('/api/simulate-code', { design, ticket })).body.code, code)
  assert.equal((await send('/api/simulate-code', { design, ticket })).status, 429)
  assert.equal((await send('/api/voice', { text: 'Read my own text', language: 'en-IN', ticket })).status, 403)
  assert.ok(spoken(design).includes(design.experiments[0].answer))
  assert.equal(calls, 4)
})

test('the page is told what was wrong with a request', async () => {
  const sarvam = { chatJson: async () => assert.fail('nothing should be asked') }
  assert.equal((await handleApi('/api/simulate', { topic: 'x', language: 'en-IN' }, sarvam)).status, 400)
  assert.equal((await handleApi('/api/simulate-code', { design: { language: 'en-IN' } }, sarvam)).status, 400)
  assert.equal((await handleApi('/api/simulate-code', { design, previous: code }, sarvam)).status, 400)
})
