import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { GUESS_LANGUAGES, guess, guesses } from '../src/guesses.ts'
import { MOOD_NAMES } from '../src/delivery.ts'
import { createTally, memoryCounters, memoryTally } from '../src/limits.ts'
import { handlePublic } from '../src/public.ts'

const answer = (heard: string, mood = 'fear', lang = 'te') => ({ lang, mood, heard })

test('the game knows the languages and feelings of the lab', async () => {
  const lab = JSON.parse(await readFile(new URL('../web/lab/lab.json', import.meta.url), 'utf8'))
  assert.deepEqual([...GUESS_LANGUAGES].sort(), Object.keys(lab.languages).sort())
  assert.deepEqual([...MOOD_NAMES].sort(), [...lab.moods].sort())
  const page = await readFile(new URL('../web/guess.js', import.meta.url), 'utf8')
  assert.deepEqual([...page.match(/const MOODS = \[(.+)\]/)![1].matchAll(/'(\w+)'/g)].map((x) => x[1]).sort(), [...MOOD_NAMES].sort())
})

test('an answer is counted, and says how others heard the clip', async () => {
  const tally = memoryTally()
  for (const heard of ['fear', 'sad', 'fear']) await guess(answer(heard), tally, async () => true)
  const { status, body } = await guess(answer('fear'), tally, async () => false)
  assert.deepEqual([status, body], [200, { counted: false, all: 3, right: 2 }])
  assert.deepEqual((await guesses(tally)).body, { counts: { 'te:fear:fear': 2, 'te:fear:sad': 1 } })
})

test('nothing but known languages and feelings is stored', async () => {
  const tally = memoryTally()
  for (const bad of [null, {}, answer('joy'), answer('fear', 'constructor'), answer('fear', 'fear', 'xx'), answer(['fear'] as any)])
    assert.equal((await guess(bad, tally, async () => true)).status, 400)
  assert.deepEqual(await tally.all(), {})
})

test('a visitor counts once a day for a clip, and another site cannot send answers', async () => {
  const options = { sarvam: {}, counters: memoryCounters(), tally: memoryTally(), secret: 's' }
  const send = (ip: string, heard: string, origin = 'https://a.app') => handlePublic('/api/guess', answer(heard), { ip, origin, host: 'a.app' }, options)
  assert.deepEqual((await send('1.1.1.1', 'fear')).body, { counted: true, all: 1, right: 1 })
  assert.deepEqual((await send('1.1.1.1', 'sad')).body, { counted: false, all: 1, right: 1 })
  assert.deepEqual((await send('2.2.2.2', 'sad')).body, { counted: true, all: 2, right: 1 })
  assert.equal((await send('3.3.3.3', 'sad', 'https://b.app')).status, 403)
})

test('the store keeps one hash of counts', async () => {
  const sent: string[][] = []
  const tally = createTally({
    url: 'https://store', token: 't',
    fetch: (async (_: string, init: any) => {
      sent.push(JSON.parse(init.body))
      return Response.json({ result: sent.length === 1 ? 1 : ['te:fear:fear', '4', 'odd', 'x'] })
    }) as any,
  })
  await tally.add('te:fear:fear')
  assert.deepEqual((await guesses(tally)).body, { counts: { 'te:fear:fear': 4 } })
  assert.deepEqual(sent, [['HINCRBY', 'public:guesses', 'te:fear:fear', '1'], ['HGETALL', 'public:guesses']])
})
