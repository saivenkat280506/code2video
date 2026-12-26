import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { LENGTHS, MOTIONS, pose, stopsFor } from '../web/showcase-motion.js'
import { LIMITS, checkShowcase } from '../web/showcase-spec.js'

const web = new URL('../web/', import.meta.url)
const read = (name: string) => readFile(new URL(name, web), 'utf8')
const page = await read('showcase/index.html')
const ready = [...page.match(/<div id="products"[\s\S]+?<\/div>/)![0].matchAll(/data-value="(\w+)"/g)].map((x) => x[1])

test('the five ready showcases pass the check with nothing to report', async () => {
  assert.equal(ready.length, 5)
  assert.deepEqual(ready, (await read('showcase.js')).match(/const READY = \[(.+)\]/)![1].match(/\w+/g))
  for (const name of ready) {
    const { ok, spec, problems } = checkShowcase(await read(`showcases/${name}.json`))
    assert.deepEqual(problems, [], name)
    assert.ok(ok && spec!.title && spec!.line && spec!.points.length >= 3, name)
    assert.equal(spec!.parts.length, JSON.parse(await read(`showcases/${name}.json`)).parts.length, name)
  }
})

test('a poor showcase is repaired where it can be, and each problem is named', () => {
  for (const bad of ['{', 'null', '[]', 7]) assert.equal(checkShowcase(bad as any).ok, false)
  const { ok, spec, problems } = checkShowcase({
    title: 'x'.repeat(100),
    backdrop: { from: 'red', to: '#abc' },
    parts: [
      { shape: 'box', size: [1e9, 1, 1], color: 'url(x)', finish: 'chrome' },
      { shape: 'teapot' },
      { shape: 'lathe', profile: [[1, 'a']] },
      { shape: 'sphere', ring: { count: 1e6 } },
    ],
    points: [{ at: [0, 0, 0] }],
  })
  assert.ok(ok)
  assert.equal(spec!.parts.length, 2)
  assert.equal(spec!.title.length, LIMITS.title)
  assert.equal(spec!.backdrop.to, '#aabbcc')
  assert.equal(spec!.parts[0].size![0], LIMITS.reach)
  assert.equal(spec!.parts[1].ring!.count, LIMITS.ring)
  assert.equal(spec!.points.length, 0)
  for (const word of ['title', 'backdrop.from', 'size', 'colour', 'finish', 'unknown shape', 'profile', 'ring.count', 'point 1']) assert.ok(problems.some((p) => p.includes(word)), word)
})

test('the limits hold for parts, copies and points', () => {
  const part = { shape: 'sphere' }
  assert.equal(checkShowcase({ parts: Array(500).fill(part) }).spec!.parts.length, LIMITS.parts)
  const many = checkShowcase({ parts: Array(20).fill({ ...part, ring: { count: 36 }, mirror: 'xyz' }) })
  assert.equal(many.ok, false)
  const long = checkShowcase({ parts: [{ shape: 'tube', path: Array.from({ length: 900 }, (_, i) => [i % 2, 0, 0]) }], points: Array(20).fill({ label: 'a', at: [0, 0, 0] }) })
  assert.equal(long.spec!.parts[0].path!.length, LIMITS.path)
  assert.equal(long.spec!.points.length, LIMITS.points)
})

const points = [{ at: [1, 1, 0] }, { at: [0, 2, 0] }, { at: [-0.5, 0.2, -0.8] }, { at: [0, 1, 1] }]
const near = (a: any, b: any, give: number, what: string) => {
  for (const key of ['height', 'distance', 'focus', 'title', 'label']) assert.ok(Math.abs(a[key] - b[key]) <= give, `${what}: ${key}`)
  const turn = Math.atan2(Math.sin(a.turn - b.turn), Math.cos(a.turn - b.turn))
  assert.ok(Math.abs(turn) <= give, `${what}: turn`)
}

test('a moment is the same whenever it is asked for, and the film loops without a jump', () => {
  for (const motion of MOTIONS) {
    for (const length of LENGTHS) {
      const times = Array.from({ length: length * 30 }, (_, n) => n / 30)
      const forward = times.map((t) => pose(motion, length, points, t))
      for (const n of [...times.keys()].reverse()) assert.deepEqual(pose(motion, length, points, times[n]), forward[n])
      assert.deepEqual(pose(motion, length, points, length), forward[0])
      // From the last frame back to the first is no bigger a step than any other.
      for (let n = 0; n < times.length; n++) near(forward[n], forward[(n + 1) % times.length], 0.3, `${motion} ${length} s, frame ${n}`)
    }
  }
})

test('the details film stops at each point, and the hero film ends on the title', () => {
  for (const length of LENGTHS) {
    const stops = stopsFor(length, points)
    const seen = new Set<number>()
    for (let t = 0; t < length; t += 1 / 30) {
      const frame = pose('details', length, points, t)
      if (frame.label > 0.99) seen.add(frame.shown)
    }
    assert.equal(seen.size, stops.length)
    assert.equal(pose('hero', length, points, length - 0.001).title, 1)
    assert.equal(pose('hero', length, points, length / 2).title, 0)
  }
})

test('the title leaves once and returns once, and the camera changes its mind only while at rest', () => {
  for (const length of LENGTHS) {
    const frames = Array.from({ length: length * 30 }, (_, n) => pose('details', length, points, n / 30))
    const named = frames.flatMap((f, n) => (f.focus > 0.99 ? [n] : []))
    for (const frame of frames.slice(named[0], named.at(-1)! + 1)) assert.ok(frame.title < 0.01)
    for (let n = 1; n < frames.length; n++) if (frames[n].shown !== frames[n - 1].shown) assert.ok(frames[n].focus < 0.02 && frames[n - 1].focus < 0.02, `${length} s, frame ${n}`)
  }
})

test('shapes with no extent are refused, doubled points dropped and a profile turned the right way', () => {
  const flat = checkShowcase({
    parts: [
      { shape: 'tube', path: Array(9).fill([1, 1, 1]) },
      { shape: 'extrude', outline: [[0, 0], [1, 1], [2, 2]] },
      { shape: 'lathe', profile: [[0, 0], [0, 1]] },
      { shape: 'tube', path: [[0, 0, 0], [0, 0, 0], [0, 1, 0]] },
      { shape: 'lathe', profile: [[0, 1], [0.5, 1], [0.5, 0], [0, 0]] },
    ],
  })
  assert.equal(flat.spec!.parts.length, 2)
  assert.equal(flat.spec!.parts[0].path!.length, 2)
  assert.deepEqual(flat.spec!.parts[1].profile, [[0, 0], [0.5, 0], [0.5, 1], [0, 1]])
  assert.equal(flat.problems.filter((p) => /different points|no area|on the axis/.test(p)).length, 3)
})

test('the page loads three.js from this site only', async () => {
  const map = JSON.parse(page.match(/<script type="importmap">(.+?)<\/script>/)![1])
  assert.equal(map.imports.three, '/vendor/three/build/three.module.js')
  assert.ok(page.indexOf('importmap') < page.indexOf('type="module"'))
  for (const file of ['showcase.js', 'showcase-stage.js', 'showcase-shapes.js', 'showcase-model.js']) assert.doesNotMatch(await read(file), /from ['"]https?:/)
})
