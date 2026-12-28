import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

/** stage.js is a classic script for the scene's frame, so the functions under test are taken out of its text. */
const stage = await readFile(new URL('../web/stage.js', import.meta.url), 'utf8')
const part = (pattern: RegExp) => stage.match(pattern)![0]
const fn = (name: string) => part(new RegExp(`\\n  function ${name}\\([\\s\\S]*?\\n  }`))
const line = (name: string) => part(new RegExp(`\\n  const ${name} = .*`))
class SVGElement {}
const load = (camera: object[] = []) =>
  runInNewContext(
    [line('REST'), line('mix'), line('progress'), line('POINTS'), line('distance'), line('outline'), fn('viewAt'), fn('align'), fn('wipeClip'), ';({ viewAt, align, outline, wipeClip })'].join(';'),
    { camera, SVGElement },
  )
const plain = (x: unknown) => JSON.parse(JSON.stringify(x))

test('the camera starts each move from where it has got to, whatever order the moments are asked in', () => {
  const move = (start: number, to: object) => ({ start, duration: 2, ease: (p: number) => p, to })
  const { viewAt } = load([move(1, { k: 3, x: -100, y: -40 }), move(2, { k: 1, x: 0, y: 0 })])
  const times = [0, 1, 1.5, 2, 3, 4, 9]
  const forward = times.map((t) => plain(viewAt(t)))
  assert.deepEqual([...times].reverse().map((t) => plain(viewAt(t))).reverse(), forward)
  assert.deepEqual(forward[0], { k: 1, x: 0, y: 0 })
  assert.deepEqual(forward[2], { k: 1.5, x: -25, y: -10 })
  // Half way back, from a first move that has itself only just finished.
  assert.deepEqual(forward[4], { k: 2, x: -50, y: -20 })
  assert.deepEqual(forward[6], { k: 1, x: 0, y: 0 })
})

test('an outline that is only turned round or started elsewhere has no way to travel', () => {
  const { align, outline } = load()
  const points = Array.from({ length: 96 }, (_, i) => ({ x: Math.round(100 * Math.cos(i / 15.28)), y: Math.round(60 * Math.sin(i / 15.28)) }))
  const other = [...points.slice(30), ...points.slice(0, 30)].reverse()
  assert.deepEqual(plain(align({ points, closed: true }, { points: other, closed: true })), plain(points))
  assert.deepEqual(plain(align({ points, closed: false }, { points: [...points].reverse(), closed: false })), plain(points))
  assert.equal(outline([{ x: 0, y: 0 }, { x: 5, y: 1 }], true), 'M0.0 0.0L5.0 1.0Z')
})

test('a reveal hides everything at first and opens from the side that was asked for', () => {
  const { wipeClip } = load()
  const svg = new SVGElement()
  const edges = (clip: string) => clip.slice(6, clip.lastIndexOf(')')).match(/calc\(\(.*?\) \* [\d.]+ - 24px\)|-24px/g)!
  // The edge that still moves is the one opposite to where the reveal starts.
  for (const [from, moving] of [['left', 1], ['right', 3], ['top', 2], ['bottom', 0]] as const) {
    const found = edges(wipeClip(svg, from, 0))
    assert.deepEqual(found.map((x) => x !== '-24px'), [0, 1, 2, 3].map((i) => i === moving), from)
    assert.match(found[moving], /\* 1\.0000/)
  }
  assert.equal(wipeClip(svg, 'centre', 0), 'circle(calc(0.00% + 0.0px) at 50% 50%) fill-box')
  assert.doesNotMatch(wipeClip({}, 'left', 0.5), /fill-box/)
})

test('Self Review holds the large numbers of a picture against the narration', () => {
  const figure = (textContent: string) => ({ textContent })
  const check = (said: string, counters: any[], figures = counters.map(({ el }) => el)) => {
    const found = new Set<string>()
    const { reviewNumbers } = runInNewContext([fn('numbersIn'), fn('reviewNumbers'), ';({ reviewNumbers })'].join(';'), {
      counters, shown: () => 1, document: { querySelectorAll: () => figures },
    })
    reviewNumbers(found, said)
    return [...found]
  }
  const count = (el: object, to: number) => ({ el, to, prefix: '', suffix: '' })
  const said = 'ಬೆಳಕು 3,00,000 ಕಿಲೋಮೀಟರ್. ಶಬ್ದ 340 ಮೀಟರ್.'
  const [light, sound] = [figure('3,00,000 km'), figure('340 m')]
  assert.deepEqual(check(said, [count(light, 300000), count(sound, 340)]), [])
  assert.match(check(said, [count(figure('310'), 310)])[0], /"310" does not match the narration/)
  assert.match(check(said, [count(sound, 300000), count(sound, 340)])[0], /two tl\.count calls change the same number/)
  // Digits of another script are the same numbers, and one inside a name is not a number.
  assert.deepEqual(check('ಹಂತ ೫. It is 3.5.', [], [figure('5'), figure('3.5'), figure('CO2')]), [])
})
test('a wrong number is serious enough to have a scene made again, and the frame is told what the whole video says', async () => {
  const [app, scene] = await Promise.all(['app.js', 'scene.js'].map((name) => readFile(new URL(`../web/${name}`, import.meta.url), 'utf8')))
  assert.match(app, /const serious = .*match the narration/)
  assert.equal(app.match(/said: saidIn\(board\)/g)?.length, 4)
  assert.match(scene, /said: \(said \?\? scene\.narration\)/)
})
