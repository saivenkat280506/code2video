import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BIO, bioDrawing } from '../src/bio.ts'
import { PART, partsOf, symbolFrom } from '../src/coder.ts'

test('ids are plain words, and no id or synonym names two drawings', () => {
  assert.equal(BIO.length, 30)
  // letters only, since partsOf does not read a part whose id has a digit
  for (const { id } of BIO) assert.match(id, /^[a-z][a-z-]*$/)
  const words = BIO.flatMap((x) => [x.id, ...x.also])
  assert.deepEqual(words.filter((w, i) => words.indexOf(w) !== i), [])
  for (const w of words) assert.equal(w, w.toLowerCase())
})

test('every drawing passes symbolFrom unchanged in shape, with its parts', () => {
  for (const { id, svg } of BIO) {
    const symbol = symbolFrom(id, svg)
    assert.ok(symbol, `${id} is refused (${svg.length} characters)`)
    assert.doesNotMatch(svg, /undefined|NaN|<(text|defs)\b|\s(id|class)=/, id)
    assert.ok(svg.startsWith('<') && svg.endsWith('>'), id)
    const inner = svg.replace(/ data-part="([a-z-]+)"/g, ` class="${id}-$1"`)
    assert.equal(symbol, `<symbol id="${id}" viewBox="0 0 400 400" overflow="visible">${inner}</symbol>`, id)
    const names = [...new Set([...svg.matchAll(/data-part="([^"]*)"/g)].map((x) => x[1]))]
    for (const name of names) assert.match(name, PART, `${id}: ${name}`)
    assert.ok(names.length >= 3 && names.length <= 8, `${id} has ${names.length} parts`)
    assert.deepEqual(partsOf(id, symbol), names, id)
  }
})

test('bioDrawing finds a drawing by its id or a synonym', () => {
  assert.equal(bioDrawing('heart')?.id, 'heart')
  assert.equal(bioDrawing('erythrocyte')?.id, 'red-blood-cell')
  assert.equal(bioDrawing(' Mitochondria ')?.id, 'mitochondrion')
  assert.equal(bioDrawing('teapot'), undefined)
})
