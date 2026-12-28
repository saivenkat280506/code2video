import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT, FILMS, GAP, SCENE_GAP, SHORTS, addressOf, carryOver, changed, introduce, mixDuet, momentOf, planDuet, readChoice, scenesOf, sideTrack, swapped, wav } from '../web/duet-plan.js'
import { variantOf } from '../web/versions.js'

const web = new URL('../web/', import.meta.url)
const json = async (name: string) => JSON.parse(await readFile(new URL(name, web), 'utf8'))
const cuts = await json('duet/cuts.json')
const films: Record<string, Record<string, any>> = {}
for (const film of FILMS) {
  const original = await json(`samples/${film}.json`)
  films[film] = {}
  for (const lang of SHORTS) films[film][lang] = { lang, scenes: (lang === 'en' ? original : variantOf(original, await json(`samples/${film}.${lang}.json`))).scenes }
}
const pairs = FILMS.flatMap((film) => SHORTS.flatMap((a) => SHORTS.filter((b) => b !== a).map((b) => ({ film, a, b, plan: planDuet(films[film][a], films[film][b], cuts[film]) }))))
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-6, `${what}: ${a} is not ${b}`)

test('all 220 pairs of voices say every word once, in turns, without an overlap', () => {
  assert.equal(pairs.length, 220)
  for (const { film, a, b, plan } of pairs) {
    const name = `${film} ${a} ${b}`
    for (const [side, lang] of [a, b].entries())
      assert.deepEqual(
        plan.turns.filter((turn) => turn.side === side).flatMap(({ words }) => words.map(({ text }) => text)),
        films[film][lang].scenes.flatMap(({ words }: any) => words.map(({ text }: any) => text)),
        `${name}: the words of ${lang}`,
      )
    let sum = 0
    plan.turns.forEach((turn, i) => {
      const before = plan.turns[i - 1]
      assert.equal(turn.side, i % 2, `${name}: the turns alternate`)
      assert.ok(turn.to > turn.from)
      near(turn.end - turn.start, turn.to - turn.from, `${name}: a turn is as long as its slice`)
      sum += turn.to - turn.from
      if (before) {
        const gap = before.scene === turn.scene ? GAP : SCENE_GAP
        near(turn.start - before.end, gap, `${name}: the pause before turn ${i}`)
        sum += gap
      }
      const own = plan.turns.slice(0, i).findLast(({ side }) => side === turn.side)
      if (own) assert.ok(turn.from >= own.to - 1e-9, `${name}: no part of a recording is heard twice`)
      turn.words.forEach((word, n) => {
        assert.ok(word.start >= turn.start && word.end <= turn.end + 1e-9 && word.end >= word.start, `${name}: "${word.text}" is lit inside its turn`)
        if (n) assert.ok(word.start >= turn.words[n - 1].start, `${name}: the words stay in order`)
      })
    })
    near(plan.length, sum, `${name}: the whole length`)
  }
})

test('both voices say the same sentence before the film goes on', () => {
  for (const { plan } of pairs)
    for (let i = 0; i < plan.turns.length; i += 2) {
      const [one, two] = [plan.turns[i], plan.turns[i + 1]]
      assert.equal(one.scene, two.scene)
      assert.deepEqual([...new Set(one.words.map(({ sentence }) => sentence))], [...new Set(two.words.map(({ sentence }) => sentence))])
    }
})

test('the picture never goes back or stands still, and each scene is shown to its end', () => {
  for (const { film, a, plan } of pairs) {
    const { scenes } = films[film][a]
    scenes.forEach((scene: any, i: number) => {
      const turns = plan.turns.filter((turn) => turn.scene === i)
      assert.equal(turns[0].pictureFrom, 0)
      near(turns.at(-1)!.pictureTo, scene.pictureLength ?? scene.length, 'the end of the picture')
      turns.forEach((turn, n) => {
        assert.ok(turn.pictureTo > turn.pictureFrom)
        if (n) near(turn.pictureFrom, turns[n - 1].pictureTo, 'the picture goes on where it was')
      })
    })
    let last = { scene: 0, picture: -1 }
    for (let t = 0; t < plan.length; t += 0.25) {
      const { turn, picture } = momentOf(plan, t)
      assert.ok(turn.scene > last.scene || (turn.scene === last.scene && picture > last.picture))
      last = { scene: turn.scene, picture }
    }
  }
})

test('a scene without a clear pause in one language is spoken as a whole by both', () => {
  const whole = pairs.filter(({ plan }) => plan.turns.some(({ words }) => words[0].sentence !== words.at(-1)!.sentence))
  assert.ok(whole.length > 0 && whole.length < pairs.length)
  for (const { film, a, b, plan } of whole)
    for (const turn of plan.turns)
      if (turn.words[0].sentence !== turn.words.at(-1)!.sentence) assert.ok(!cuts[film][a][turn.scene].cuts || !cuts[film][b][turn.scene].cuts)
})

test('every cut lies inside its scene, and there is one between each two sentences', () => {
  for (const film of FILMS)
    for (const lang of SHORTS)
      films[film][lang].scenes.forEach(({ words, length }: any, i: number) => {
        const { cuts: inner, end, starts } = cuts[film][lang][i]
        const sentences = words.filter(({ text }: any) => /[.!?।…]["'”’)]*$/.test(text)).length
        assert.ok(end <= length)
        if (inner) {
          assert.equal(inner.length, sentences - 1)
          assert.deepEqual([...inner, end], [...inner, end].sort((x, y) => x - y))
        }
        if (starts) assert.equal(starts.length, words.length)
      })
})

test('a change while it plays keeps the sentence, and a voice that stays is not interrupted', () => {
  const plan = (a: string, b: string) => planDuet(films.bees[a], films.bees[b], cuts.bees)
  const now = plan('ta', 'en'),
    t = now.turns[3].start + 1
  const turned = plan('en', 'ta'),
    there = carryOver(now, ['ta', 'en'], t, turned, ['en', 'ta'])
  const { turn } = momentOf(turned, there)
  assert.equal(turn.side, 0)
  near(turn.from + there - turn.start, now.turns[3].from + 1, 'the same place in the English recording')
  const other = plan('ta', 'hi')
  assert.equal(carryOver(now, ['ta', 'en'], t, other, ['ta', 'hi']), other.turns[3].start)
  for (const { film, a, b, plan } of pairs.filter(({ film }) => film === 'seed-story'))
    for (const turn of plan.turns) {
      const next = planDuet(films[film].ml, films[film][b === 'ml' ? a : b], cuts[film])
      const at = carryOver(plan, [a, b], turn.start + 0.5, next, ['ml', b === 'ml' ? a : b])
      const from = momentOf(plan, turn.start + 0.5),
        to = momentOf(next, at)
      assert.deepEqual([to.turn.scene, to.sentence], [from.turn.scene, from.sentence])
    }
})

test('the address says the choice, and bad values fall back', () => {
  const people = ['tara', 'kabir', 'gajju']
  assert.deepEqual(readChoice('', people), DEFAULT)
  assert.deepEqual(readChoice('?film=save100&a=xx&b=<b>&left=nobody&right=', people), DEFAULT)
  const choice = { film: 'seed-story', a: 'or', b: 'hi', left: 'gajju', right: 'kabir' }
  assert.deepEqual(readChoice(addressOf(choice), people), choice)
  for (const lang of SHORTS) {
    const { a, b } = readChoice(`?a=${lang}&b=${lang}`, people)
    assert.equal(a, lang)
    assert.notEqual(a, b)
  }
  for (const id of people) assert.notEqual(readChoice(`?left=${id}&right=${id}`, people).right, id)
  assert.deepEqual(changed(DEFAULT, 'a', 'en'), { ...DEFAULT, a: 'en', b: 'ta' })
  assert.deepEqual(changed(DEFAULT, 'right', 'kabir'), { ...DEFAULT, left: 'tara', right: 'kabir' })
  assert.deepEqual(changed(DEFAULT, 'film', 'seed-story'), { ...DEFAULT, film: 'seed-story' })
  assert.deepEqual(swapped(swapped(DEFAULT)), DEFAULT)
  assert.equal(introduce('Kabir', 'ta'), 'Kabir says it in Tamil.')
})

test('the sound holds the two recordings in turn, soft at every edge, and the lips of the listener stay shut', () => {
  const plan = planDuet(films.bees.ta, films.bees.en, cuts.bees),
    rate = 1000
  const voices = [0.25, 0.75].map((level) => new Float32Array(40 * rate).fill(level))
  const sound = mixDuet(plan, voices, rate)
  assert.equal(sound.length, Math.round(plan.length * rate))
  const tracks = [0, 1].map((side) => sideTrack(plan, side, { hop: 0.025, open: Array(1600).fill(1), shape: Array(1600).fill(0.5) }))
  for (const { side, start, end } of plan.turns) {
    assert.equal(sound[Math.round(start * rate)], 0)
    assert.equal(sound[Math.round(((start + end) / 2) * rate)], [0.25, 0.75][side])
    const n = Math.floor((start + end) / 2 / 0.025)
    assert.deepEqual([tracks[side].open[n], tracks[1 - side].open[n]], [1, 0])
  }
  const file = new DataView(wav(sound, rate))
  assert.equal(file.byteLength, 44 + sound.length * 2)
  assert.equal(file.getUint32(24, true), rate)
  assert.equal(scenesOf(plan).length, 4)
})
