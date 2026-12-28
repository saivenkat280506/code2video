import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import { secondLine, sentences, wordAt } from '../web/words.js'
import { panelRows } from '../web/comic.js'

const timed = (text: string) => text.split(' ').map((word, i) => ({ text: word, start: i, end: i + 0.9 }))

test('a text is cut into sentences in every script, and a number stays whole', () => {
  assert.deepEqual(sentences('It is 3.5 metres. Really? Yes!'), ['It is 3.5 metres.', 'Really?', 'Yes!'])
  assert.deepEqual(sentences('मधुमक्खी उड़ती है। वह लौटती है।'), ['मधुमक्खी उड़ती है।', 'वह लौटती है।'])
  assert.deepEqual(sentences('no end'), ['no end'])
  assert.deepEqual(sentences(' '), [])
})
test('the second captions follow the sentence that is said', () => {
  const words = timed('The bee drinks. It flies home.')
  const other = 'మొదటిది ఇక్కడ. రెండవది ఇక్కడ.'
  const at = (t: number) => secondLine('The bee drinks. It flies home.', words, other, t)
  assert.equal(at(-1), 'మొదటిది ఇక్కడ.')
  assert.equal(at(2.5), 'మొదటిది ఇక్కడ.')
  assert.equal(at(3), 'రెండవది ఇక్కడ.')
  assert.equal(at(99), 'రెండవది ఇక్కడ.')
  // Another number of sentences: the whole text, never a wrong sentence.
  assert.equal(secondLine('The bee drinks. It flies home.', words, 'ఒకే వాక్యం.', 0), 'ఒకే వాక్యం.')
})
test('the word at a moment is found, and none is before the first', () => {
  const words = timed('one two three')
  assert.deepEqual([-0.1, 0, 1.95, 50].map((t) => wordAt(words, t)), [-1, 0, 1, 2])
})
test('the words of every sample are its narration, so that each one can be chosen in the script', async () => {
  const folder = new URL('../web/samples/', import.meta.url)
  const wrong: string[] = []
  for (const name of (await readdir(folder)).filter((x) => x.endsWith('.json') && x !== 'index.json' && !x.includes('lesson'))) {
    const { board, scenes } = JSON.parse(await readFile(new URL(name, folder), 'utf8'))
    scenes.forEach(({ words }: any, i: number) => {
      if (words.map((w: any) => w.text).join(' ') !== board.scenes[i].narration.replace(/\s+/g, ' ').trim()) wrong.push(`${name} ${i + 1}`)
    })
  }
  // Its voice was recorded from numbers in words, so its script stays plain text.
  assert.deepEqual(wrong, ['save100.json 1', 'save100.json 2', 'save100.json 4'])
})
test('the pictures of a comic page fit on it, whatever their number', () => {
  for (const n of [3, 4, 5]) {
    const rows = panelRows(n)
    assert.equal(rows.length, n)
    for (const [i, row] of rows.entries()) {
      assert.ok(Math.abs(row.width / row.height - 16 / 9) < 0.01)
      assert.ok(row.x >= 130 && row.x + row.width <= 2350)
      assert.ok(row.text.x >= 130 && row.text.x + row.text.width <= 2350 && row.text.width > 700)
      assert.ok(row.text.x >= row.x + row.width || row.text.x + row.text.width <= row.x)
      if (i) assert.ok(row.y >= rows[i - 1].y + rows[i - 1].height)
    }
    assert.ok(rows.at(-1)!.y + rows.at(-1)!.height <= 3340)
  }
})
