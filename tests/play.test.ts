import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { problemsIn, stopAt } from '../web/play-spec.js'

const json = async (name: string) => JSON.parse(await readFile(new URL(`../web/${name}.json`, import.meta.url), 'utf8'))
const heart = await json('plays/heart')
const files = { sample: await json('samples/heart-play'), sim: await json('sims/heart') }
/** The problems after one change to the heart. */
const after = (change: (play: any, files: any) => void) => {
  const play = structuredClone(heart), given = structuredClone(files)
  change(play, given)
  return problemsIn(play, given).join('\n')
}

test('every playable video on the page can be played', async () => {
  const list = await json('plays/index')
  assert.ok(list.length)
  for (const { id, title } of list) {
    const play = await json(`plays/${id}`)
    assert.equal(play.id, id)
    assert.equal(play.title, title)
    assert.deepEqual(problemsIn(play, { sample: await json(`samples/${play.sample}`), sim: await json(`sims/${play.sim}`) }), [])
  }
})

test('a playable video that cannot work is refused, with the reason', () => {
  assert.match(after((p) => (p.moments[0].control = 'speed')), /moment 1: there is no control "speed"; there are rate, strength, narrow/)
  assert.match(after((p) => (p.moments[0].control = 'rate')), /changes narrow, but the slider is "rate"/)
  assert.match(after((p) => (p.moments[1].experiment = 3)), /moment 2: there is no experiment 3; they are 0 to 2/)
  assert.match(after((p) => (p.moments[1].after = 4)), /"after" has to be a scene from 0 to 3/)
  assert.match(after((p) => (p.moments[1].after = 1.5)), /"after" has to be a scene/)
  assert.match(after((p) => (p.moments[1].after = 2)), /later scene/)
  assert.match(after((p) => (p.moments[0].ask = ' ')), /"ask" needs/)
  assert.match(after((p) => (p.moments[0].from = [20, 140])), /"from" needs/)
  assert.match(after((p) => (p.moments[0].asks = 'x')), /"asks" is not a field/)
  assert.match(after((p) => (p.moments = [])), /1 to 5 moments/)
  assert.match(after((p) => (p.sample = '../secret')), /"sample" needs/)
  assert.match(after((_, f) => (f.sim.design.experiments[1].meter = 'colour')), /"colour", which is not a meter/)
  assert.match(after((_, f) => (f.sim.design.experiments[1].set.rate = 90)), /changes narrow and rate/)
  assert.match(after((_, f) => (f.sim.design.experiments[1].set.narrow = 60)), /cannot reach 60/)
  assert.match(after((_, f) => (f.sim.design.experiments[1].set.narrow = 14.5)), /cannot stop at 14.5/)
  assert.match(after((_, f) => (f.sample.board.language = 'hi-IN')), /the video is in hi-IN/)
  assert.deepEqual(problemsIn(undefined, files), ['a playable video is an object'])
})

test('the film stops inside its scene, after the last word', () => {
  let start = 0
  const scenes = files.sample.scenes.map(({ length, words }: any) => ({ start: (start += length) - length, length, words }))
  for (const moment of heart.moments) {
    const scene = scenes[moment.after], at = stopAt(moment, scenes)
    assert.ok(at < scene.start + scene.length && at > scene.start + scene.words.at(-1).end)
  }
})
