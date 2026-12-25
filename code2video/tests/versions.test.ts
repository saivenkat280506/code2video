import assert from 'node:assert/strict'
import test from 'node:test'
import { LANGUAGES as SERVER } from '../src/languages.ts'
import { LANGUAGES, codeOf } from '../web/languages.js'
import { checkLine, pictureTime, relabel, reword, variantFile, variantOf } from '../web/versions.js'

const board = (language: string, title: string, items: string[][]) => ({
  title,
  language,
  look: { style: 'paper' },
  scenes: items.map((x, i) => ({ narration: `n${i}`, heading: `h${i}`, items: x, visual: `v${i}`, layout: 'left' })),
})
const from = board('en-IN', 'Sun', [['Solar Panel', 'R&D'], ['Fan']])
const to = board('hi-IN', 'सूरज', [['सोलर पैनल', 'खोज <1>'], ['पंखा']])
const code = (stage: string) => ({ style: '.a{}', stage, animation: "tl.from('.tag',{x:1},0)" })

test('labels change, whatever their case and spaces, and nothing else does', () => {
  const stage = `<svg><text>Other</text></svg><div class="tag" data-for=".a > .b" data-means="solar panel"> SOLAR
    panel. </div><b class="i0">R&amp;D</b><div class="tag">Fan</div><p>Solar Panels</p>`
  const made = relabel(code(stage), from, to, 0)
  assert.equal(
    made.stage,
    `<svg><text>Other</text></svg><div class="tag" data-for=".a > .b" data-means="solar panel">सोलर पैनल</div><b class="i0">खोज &#60;1&#62;</b><div class="tag">पंखा</div><p>Solar Panels</p>`,
  )
  assert.equal(made.animation, code('').animation)
})

test('a scene prefers its own translation of a label that two scenes share', () => {
  const a = board('en-IN', 'T', [['Coin'], ['Coin']])
  const b = board('hi-IN', 'T', [['सिक्का'], ['कॉइन']])
  assert.match(relabel(code('<i>Coin</i>'), a, b, 1).stage, /कॉइन/)
  assert.match(relabel(code('<i>Coin</i>'), a, b, 0).stage, /सिक्का/)
})

test('new words keep the pictures, and drop the ticket and the script check', () => {
  const made: any = reword({ ...from, ticket: 't', checks: [{}] }, to)
  assert.equal(made.language, 'hi-IN')
  assert.equal(made.scenes[1].visual, 'v1')
  assert.deepEqual(made.scenes[1].items, ['पंखा'])
  assert.ok(!('ticket' in made) && !('checks' in made))
})

test('a saved variant is small and comes back the same', () => {
  const original = {
    board: from,
    symbols: '<symbol/>',
    scenes: from.scenes.map(() => ({ words: [], length: 6, code: code('<div class="tag">Fan</div>'), log: ['x'], note: 'n' })),
  }
  const scenes = original.scenes.map((s) => ({ ...s, length: 9, pictureLength: 6, code: code('<div class="tag">पंखा</div>'), log: [], note: 'n' }))
  const file = JSON.parse(JSON.stringify(variantFile({ board: to, scenes })))
  assert.doesNotMatch(JSON.stringify(file), /symbol|tl\.from|visual/)
  assert.deepEqual(variantOf(original, file), { board: to, symbols: '<symbol/>', scenes })
  delete file.scenes[0].pictureLength
  assert.equal(variantOf(original, file).scenes[0].pictureLength, 6)
})

test('the picture runs slower under a longer voice', () => {
  assert.equal(pictureTime({ length: 9, pictureLength: 6 }, 9), 6)
  assert.equal(pictureTime({ length: 9, pictureLength: 6 }, 3), 2)
})

test('the page and the server know the same languages', () => {
  assert.deepEqual(Object.keys(LANGUAGES).sort(), Object.keys(SERVER).sort())
  assert.equal(codeOf('or'), 'od-IN')
  assert.equal(codeOf('xx'), undefined)
  for (const [code, { own }] of Object.entries(LANGUAGES)) assert.ok(own.match(SERVER[code as 'en-IN'].script), code)
})

test('the script check line does not promise more than Prism said', () => {
  const check = (name: string, ok: boolean | null) => ({ name, ok, confidence: 0.9 })
  assert.equal(checkLine([check('Facts and sums', true)]), 'no problems found')
  assert.match(checkLine([check('Facts and sums', null)]), /not sure about facts and sums/)
  assert.match(checkLine([check('Facts and sums', false), check('Topic', null)]), /possible problem with facts and sums/)
})
