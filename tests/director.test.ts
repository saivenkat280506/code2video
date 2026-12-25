import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { PAGE_IDS, normaliseStoryboard, plan } from '../src/director.ts'

/** Words no other call shares, so only the rule under test can reject a board. */
let next = 0
const fresh = (n: number, letter = 'w') => Array.from({ length: n }, () => `${letter}${next++}`).join(' ')
const board = (narrations: string[], scene: object = {}) => ({
  title: 'T',
  scenes: narrations.map((narration) => ({ narration, heading: 'Saving money', items: [], visual: 'v', ...scene })),
})
const english = (scene?: object) => board([fresh(12), fresh(12), fresh(12), fresh(12)], scene)
const telugu = (scene?: object) => board(['క', 'గ', 'చ', 'జ'].map((letter) => fresh(8, letter)), scene)

test('labels are in the script of the video, and English ones start with a capital', () => {
  const items = ['phone', 'Book', 'ఫోన్', 'UPI']
  assert.deepEqual(normaliseStoryboard(telugu({ items }), 'te-IN').scenes[0].items, ['ఫోన్', 'UPI'])
  assert.deepEqual(normaliseStoryboard(telugu({ items: ['3,650', '₹500', 'QR', 'బుక్', 'బస్సు'] }), 'te-IN').scenes[0].items, [
    '3,650',
    '₹500',
    'QR',
    'బుక్',
  ])
  assert.deepEqual(normaliseStoryboard(english({ items: ['phone', 'UPI'] }), 'en-IN').scenes[0].items, ['Phone', 'UPI'])
})

test('a heading may not be just the role of its scene', () => {
  for (const heading of ['Takeaway', 'The hook is fine', 'Conclusion:', 'टेकअवे', 'निष्कर्ष', 'టేక్\u200cఅవే', 'ముగింపు']) {
    const make = () => normaliseStoryboard(english({ heading }), 'en-IN')
    if (heading === 'The hook is fine') assert.doesNotThrow(make)
    else assert.throws(make, /heading of scene 1 only says its role/)
  }
})

test('two scenes may not say the same thing', () => {
  const same = 'Your money grows faster when you start saving early in life.'
  assert.throws(
    () => normaliseStoryboard(board([fresh(20), same, fresh(20), same.toUpperCase()]), 'en-IN'),
    /scene 4 says almost the same as scene 2; say something new in scene 4/,
  )
  // Under five words there is too little to compare.
  assert.doesNotThrow(() => normaliseStoryboard(board([fresh(30), 'Start saving now.', fresh(30), 'Start saving now.']), 'en-IN'))
})

test('the narration must be long enough, counting long words for more', () => {
  const english = (last: number) => board([fresh(11), fresh(11), fresh(11), fresh(last)])
  assert.throws(() => normaliseStoryboard(english(11), 'en-IN'), /too short; write 60 to 75 words/)
  assert.doesNotThrow(() => normaliseStoryboard(english(12), 'en-IN'))
  const telugu = (last: number) => board([8, 8, 8, last].map((n, i) => fresh(n, 'కగచజ'[i])))
  assert.throws(() => normaliseStoryboard(telugu(7), 'te-IN'), /too short; write 45 to 55 words/)
  assert.doesNotThrow(() => normaliseStoryboard(telugu(8), 'te-IN'))
})

test('a drawing never takes the name of a part of the page', () => {
  const cast = [{ id: 'panel', draw: 'a solar panel' }, { id: 'Stage', draw: 'a rocket stage' }, { id: 'sun', draw: 'the sun' }]
  const ids = normaliseStoryboard({ ...english(), cast }, 'en-IN').cast.map(({ id }) => id)
  assert.deepEqual(ids, ['the-panel', 'the-stage', 'sun'])
})

test('every id that the page uses around a scene is reserved', async () => {
  const read = (file: string) => readFile(new URL(`../web/${file}`, import.meta.url), 'utf8')
  const used = [...((await read('scene.js')) + (await read('kit.js'))).matchAll(/ id="([a-z]+)"/g)].map((x) => x[1])
  assert.ok(used.length >= 6)
  for (const id of used) assert.ok(PAGE_IDS.includes(id), `${id} must be in PAGE_IDS`)
})

test('English letters in the narration of another language are sent back', () => {
  const scenes = telugu()
  scenes.scenes[1].narration += ' phone'
  assert.throws(() => normaliseStoryboard(scenes, 'te-IN'), /"phone" in the narration is in English letters/)
  scenes.scenes[1].narration = scenes.scenes[1].narration.replace('phone', 'UPI')
  assert.doesNotThrow(() => normaliseStoryboard(scenes, 'te-IN'))
})

test('the last try keeps a script that is only untidy', async () => {
  let calls = 0
  const reply = telugu()
  reply.scenes[1].narration += ' phone'
  const board = await plan({ topic: 'x', language: 'te-IN' }, { chatJson: async (x: any): Promise<any> => (x.model === 'glm5.3-flash' ? {} : (calls++, structuredClone(reply))) })
  assert.equal(calls, 3)
  assert.match(board.scenes[1].narration, /phone/)
})

test('the last try also keeps a script that is short or has a plain heading', async () => {
  const reply = { ...board([fresh(6), fresh(6), fresh(6), fresh(6)], { heading: 'Takeaway' }) }
  const made = await plan({ topic: 'x', language: 'en-IN' }, { chatJson: async () => structuredClone(reply) })
  assert.equal(made.scenes.length, 4)
})
