import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { exaggerate, fit, knobsOf, turn } from '../web/knobs.js'

const code = "tl.from('.a',{y:120,scale:.7,duration:1},0.1);tl.count('.n',{from:100,to:36500,prefix:'₹'},4.7)"

test('only the numbers that move something can be changed', () => {
  assert.deepEqual(knobsOf(code).map(({ name, value }) => [name, value]), [['y', 120], ['scale', 0.7], ['to', 36500]])
})
test('one number is replaced and the rest of the code stays', () => {
  assert.equal(turn(code, 2, 500), code.replace('36500', '500'))
  assert.equal(turn(code, 1, 99), code.replace('.7', '4'))
})
test('nothing but a number gets into the code', () => {
  for (const bad of ['1);alert(1', NaN, Infinity, null, {}, undefined]) assert.equal(turn(code, 0, bad as number), undefined)
  for (const bad of [9, -1, 0.5, '0', undefined]) assert.equal(turn(code, bad as number, 1), undefined)
  assert.equal(fit('to', 1e12), 9_999_999)
})
test('every scene of the films on the home page has something to change', async () => {
  for (const film of ['heart-play', 'seed-story', 'bees']) {
    const { scenes } = JSON.parse(await readFile(new URL(`../web/samples/${film}.json`, import.meta.url), 'utf8'))
    for (const scene of scenes) assert.ok(exaggerate(scene.code.animation).length, film)
  }
})
test('only movements that go on are exaggerated', () => {
  assert.deepEqual(exaggerate("tl.from('.a',{y:50},0);tl.sway('.b',{scale:1.03,rotation:2,period:3})"), [[1, 1.21], [2, 12]])
})
