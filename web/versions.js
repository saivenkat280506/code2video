/** One video in several languages: the scenes' code stays, and the words in it and around it change. No page here, so tests can use it. */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const plain = (html) =>
  html
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/g, (whole, name) => ENTITIES[name] ?? whole)
/** How a label is compared: without case, extra spaces or a full stop at the end. */
const key = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase().replace(/\s*[.:!।]$/, '')
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** A scene's code with its labels in another language. `from` and `to` are the boards; the labels of the scene itself go first. */
export function relabel(code, from, to, index) {
  const names = new Map()
  for (const i of [index, ...from.scenes.keys()])
    from.scenes[i].items.forEach((item, n) => {
      const other = to.scenes[i]?.items[n]
      if (other && !names.has(key(item))) names.set(key(item), other)
    })
  const stage = code.stage.replace(/>([^<>]+)(?=<)/g, (whole, text) => {
    const other = names.get(key(plain(text)))
    return other ? `>${escape(other)}` : whole
  })
  return { ...code, stage }
}

/** A board with the words of another one and its own pictures. The ticket and the script check belong to the old words. */
export const reword = ({ ticket: _, checks: __, ...board }, words) => ({
  ...board,
  title: words.title,
  language: words.language,
  scenes: board.scenes.map(({ delivery: _, ...scene }, i) => {
    const { narration, heading, items, delivery } = words.scenes[i]
    // Moods belong to the sentences, so those of the other words never stay.
    return { ...scene, narration, heading, items, ...(delivery ? { delivery } : {}) }
  }),
})

/**
 * A ready translation of a sample. Its file may leave out everything that is the same as in the original.
 * `length` is how long a scene is heard; `pictureLength` is how long its code was written to last.
 */
export function variantOf(original, file) {
  const board = reword(original.board, file.board)
  return {
    board,
    symbols: file.symbols ?? original.symbols,
    scenes: file.scenes.map((scene, i) => ({
      ...scene,
      code: scene.code ?? relabel(original.scenes[i].code, original.board, board, i),
      pictureLength: scene.pictureLength ?? (scene.code ? scene.length : original.scenes[i].length),
      log: scene.log ?? [],
      note: scene.note ?? '',
    })),
  }
}

/** What has to be saved of a translated video: web/samples/<id>.<lang>.json, or <id>.x-<lang>.json for the expressive voice. */
export const variantFile = ({ board, scenes }) => ({
  board: {
    title: board.title,
    language: board.language,
    scenes: board.scenes.map(({ narration, heading, items, delivery }) => ({ narration, heading, items, ...(delivery ? { delivery } : {}) })),
  },
  scenes: scenes.map(({ words, length, pictureLength, note, voice }) => ({ words, length, pictureLength, note, ...(voice === 'usual' ? { voice } : {}) })),
})

/** Which voice a video was made for. */
export const voiceOf = ({ board }) => (board.scenes.some(({ delivery }) => delivery) ? 'expressive' : 'natural')
/** For whoever saves the video: its voice, and the numbers of the scenes where the usual voice had to stand in. */
export const voiceDetail = (version) => ({
  voice: voiceOf(version),
  usual: version.scenes.flatMap(({ voice }, i) => (voice === 'usual' ? [i + 1] : [])),
})

const MOODS = { fear: 'afraid', whisper: 'a whisper', shout: 'a shout' }
/** How a scene is said, such as "happy, then a whisper". */
export function moodLine(delivery) {
  const parts = delivery.map(({ mood, sound }) => `${MOODS[mood] ?? mood}${sound ? ` with a ${sound}` : ''}`)
  return parts.filter((part, i) => part !== parts[i - 1]).join(', then ')
}

/** The moment of the picture that belongs to a moment of the voice. */
export const pictureTime = (scene, t) => (t * scene.pictureLength) / scene.length

const list = (names) => names.join(', ').toLowerCase()
/** One line about the script check, for the page. */
export function checkLine(checks) {
  const wrong = checks.filter(({ ok }) => ok === false).map(({ name }) => name)
  const unsure = checks.filter(({ ok }) => ok === null).map(({ name }) => name)
  if (wrong.length) return `possible problem with ${list(wrong)}`
  if (unsure.length) return `no clear problem, not sure about ${list(unsure)}`
  return 'no problems found'
}
