import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { PAGE_IDS, normaliseStoryboard, plan } from '../src/director.ts'
import { BIO } from '../src/bio.ts'
import { readyDrawing } from '../src/coder.ts'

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
  const board = await plan({ topic: 'x', language: 'te-IN' }, { chatJson: async (x: any): Promise<any> => (x.model === 'glm5.3-flash' || x.maxTokens === 600 ? {} : (calls++, structuredClone(reply))) })
  assert.equal(calls, 3)
  assert.match(board.scenes[1].narration, /phone/)
})

test('the last try also keeps a script that is short or has a plain heading', async () => {
  const reply = { ...board([fresh(6), fresh(6), fresh(6), fresh(6)], { heading: 'Takeaway' }) }
  const made = await plan({ topic: 'x', language: 'en-IN' }, { chatJson: async () => structuredClone(reply) })
  assert.equal(made.scenes.length, 4)
})

test('a cast object from the library of scientific drawings takes the library description', () => {
  const cast = [{ id: 'Animal Cell', draw: 'my own cell' }, { id: 'red-blood-cell', draw: '' }, { id: 'needle', draw: 'a sewing needle' }]
  const made = normaliseStoryboard({ ...english(), cast }, 'en-IN').cast
  assert.deepEqual(made.map(({ id }) => id), ['animal-cell', 'red-blood-cell', 'needle'])
  assert.equal(made[0].draw, readyDrawing('animal-cell')!.draw)
  assert.equal(made[1].draw, readyDrawing('red-blood-cell')!.draw)
  // A synonym is not the library's id, so this stays what the Director described.
  assert.equal(made[2].draw, 'a sewing needle')
})

test('the Director is told the ids of the ready drawings and when to use the science look', async () => {
  let system = ''
  await plan({ topic: 'x', language: 'en-IN' }, { chatJson: async (x: any) => ((system ||= x.system), structuredClone(english())) })
  for (const { id } of BIO) assert.ok(system.includes(id), id)
  assert.match(system, /science \([^)]*biology, medicine, chemistry[^)]*\): "science\/journal"/)
  assert.doesNotMatch(system, /glow \([^)]*body/)
})

/** Tells the Director's calls apart: a script, a few words in another script, or a second opinion. */
const kind = (x: any) => (x.model === 'glm5.3-flash' ? 'check' : x.maxTokens === 600 ? 'words' : 'script')

test('English words are written in the script of the video, without a new script', async () => {
  const asked: string[] = []
  const reply = telugu()
  reply.scenes[1].narration += ' seller km UPI'
  const made = await plan(
    { topic: 'x', language: 'te-IN' },
    {
      chatJson: async (x: any): Promise<any> => {
        asked.push(kind(x))
        if (kind(x) === 'words') assert.deepEqual(JSON.parse(x.user), ['seller', 'km'])
        return kind(x) === 'script' ? structuredClone(reply) : kind(x) === 'words' ? { seller: 'సెల్లర్', km: 'కి.మీ' } : {}
      },
    },
  )
  assert.deepEqual(asked.filter((x) => x !== 'check'), ['script', 'words'])
  assert.match(made.scenes[1].narration, /సెల్లర్ కి\.మీ UPI$/)
})

test('an odd answer about a word is not used', async () => {
  const reply = telugu()
  reply.scenes[1].narration += ' phone'
  for (const phone of ['phone', 'ఫోన్ <b>', 'फ़ोन', 7, 'ఫ'.repeat(41)]) {
    const made = await plan(
      { topic: 'x', language: 'te-IN' },
      { chatJson: async (x: any): Promise<any> => (kind(x) === 'script' ? structuredClone(reply) : kind(x) === 'words' ? { phone } : {}) },
    )
    assert.match(made.scenes[1].narration, / phone$/)
  }
})

test('a slow server still gives a video when the scripts were only untidy', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] })
  let calls = 0
  const reply = telugu({ heading: 'Takeaway' })
  const slow = {
    chatJson: async (x: any): Promise<any> => {
      if (kind(x) !== 'script') return {}
      calls++
      t.mock.timers.tick(16_000)
      return structuredClone(reply)
    },
  }
  const made = await plan({ topic: 'x', language: 'te-IN' }, slow)
  assert.equal(calls, 2)
  assert.equal(made.scenes.length, 4)
})

test('three scenes are used only when nothing better comes, and a wrong sum never is', async () => {
  let calls = 0
  const three = board([fresh(20), fresh(20), fresh(20)])
  const four = english()
  const first = await plan({ topic: 'x', language: 'en-IN' }, { chatJson: async (x: any): Promise<any> => (kind(x) === 'check' ? {} : structuredClone(calls++ ? four : three)) })
  assert.equal(first.scenes.length, 4)
  const only = await plan({ topic: 'x', language: 'en-IN' }, { chatJson: async (x: any): Promise<any> => (kind(x) === 'check' ? {} : structuredClone(three)) })
  assert.equal(only.scenes.length, 3)
  await assert.rejects(plan({ topic: 'x', language: 'en-IN' }, { chatJson: async (): Promise<any> => ({ ...structuredClone(three), sums: ['10 * 30 = 500'] }) }), /did not come out right/)
})
