import { LANGUAGES, codeOf } from './languages.js'
import { sentences } from './words.js'

/** One film told by two voices in turn: who says what and when, and which moment of the picture belongs to it. No page here, so tests can use it. */

/** Silence between two turns, and a longer breath before the next scene, in seconds. */
export const GAP = 0.15
export const SCENE_GAP = 0.3
/** Some voices begin right with the scene, so a slice starts a little before it, in the silence after the last one. */
const LEAD = 0.08

/** Only films whose translations have the same sentences as the original. */
export const FILMS = ['bees', 'seed-story']
export const SHORTS = Object.values(LANGUAGES).map(({ lang }) => lang)
export const DEFAULT = { film: 'bees', a: 'ta', b: 'en', left: 'kabir', right: 'tara' }

// ---------- The choice ----------

/** What an address asks for. Anything unknown becomes the default. `people` are the ids of the presenters. */
export function readChoice(search, people) {
  const asked = new URLSearchParams(search)
  const allowed = { film: FILMS, a: SHORTS, b: SHORTS, left: people, right: people }
  const choice = Object.fromEntries(Object.entries(DEFAULT).map(([key, usual]) => [key, allowed[key].includes(asked.get(key)) ? asked.get(key) : usual]))
  // Two voices are never the same. The second one gives way.
  if (choice.a === choice.b) choice.b = choice.a === DEFAULT.b ? DEFAULT.a : DEFAULT.b
  if (choice.left === choice.right) choice.right = choice.left === DEFAULT.right ? DEFAULT.left : DEFAULT.right
  return choice
}
export const addressOf = (choice) => `?${new URLSearchParams(Object.keys(DEFAULT).map((key) => [key, choice[key]]))}`

const OTHER = { a: 'b', b: 'a', left: 'right', right: 'left' }
/** The choice after one change. Whoever is chosen twice changes places with the other. */
export function changed(choice, key, value) {
  const next = { ...choice, [key]: value },
    other = OTHER[key]
  if (other && next[other] === value) next[other] = choice[key]
  return next
}
export const swapped = ({ film, a, b, left, right }) => ({ film, a: b, b: a, left: right, right: left })

/** The line under the title. */
export const introduce = (name, short) => `${name} says it in ${LANGUAGES[codeOf(short)].name}.`

// ---------- The timeline ----------

/** The number of the sentence each word belongs to, starting at 0. */
function sentenceOf(words) {
  const counts = sentences(words.map(({ text }) => text).join(' ')).map((text) => text.split(' ').length)
  return counts.flatMap((count, n) => Array(count).fill(n))
}

/** A recording scene by scene: where it starts in the file, and the parts it may be cut into. */
function partsOf({ lang, scenes }, cuts) {
  let at = 0
  return scenes.map(({ words, length }, i) => {
    const { cuts: inner, end, starts } = cuts[lang][i],
      numbers = sentenceOf(words),
      offset = at
    at += length
    const count = numbers.at(-1) + 1
    const edges = inner?.length === count - 1 ? [-LEAD, ...inner, end] : undefined
    // Some recordings came without real word times. The cuts bring better ones.
    const timed = words.map(({ text, start }, n) => ({ text, start: starts?.[n] ?? start, sentence: numbers[n] }))
    return { offset, end, count, edges, words: timed }
  })
}

/**
 * `a` and `b` are { lang, scenes: [{ words, length, pictureLength }] } of one film; `cuts` is that film's part of cuts.json.
 * A turn plays the seconds `from` to `to` of its own recording. Its `start`, `end` and words are on the clock of the duet.
 * The picture goes from `pictureFrom` to `pictureTo` between a turn's start and the start of the next one.
 */
export function planDuet(a, b, cuts) {
  const sides = [partsOf(a, cuts), partsOf(b, cuts)]
  // The pictures were written for the English voice, so its pauses say best which part belongs to a sentence.
  const guide = cuts.en ?? cuts[a.lang]
  const turns = []
  let clock = 0
  a.scenes.forEach((scene, i) => {
    const [one, two] = [sides[0][i], sides[1][i]]
    const picture = scene.pictureLength ?? scene.length
    // Both must have a clear pause after every sentence. If not, each says the whole scene.
    const split = !!one.edges && !!two.edges && one.count === two.count
    const parts = split ? one.count : 1
    const marks = guide[i].cuts?.length === parts - 1 ? guide[i].cuts.map((t) => (t * picture) / guide[i].end) : Array.from({ length: parts - 1 }, (_, n) => ((n + 1) * picture) / parts)
    const edges = [0, ...marks, picture]
    for (let part = 0; part < parts; part++) {
      const pieces = [one, two].map((side) => (split ? [side.edges[part], side.edges[part + 1]] : [-LEAD, side.end]))
      const lengths = pieces.map(([from, to]) => to - from)
      const middle = edges[part] + ((edges[part + 1] - edges[part]) * lengths[0]) / (lengths[0] + lengths[1])
      const shown = [edges[part], middle, edges[part + 1]]
      pieces.forEach(([from, to], side) => {
        const { offset, words } = sides[side][i]
        if (turns.length) clock += turns.at(-1).scene === i ? GAP : SCENE_GAP
        const start = clock,
          end = start + to - from
        const mine = words.filter(({ sentence }) => !split || sentence === part)
        // A word is never lit outside the turn it is said in.
        const begins = mine.map((word) => start + Math.min(Math.max(0, word.start - from), to - from - 0.02))
        turns.push({
          side,
          scene: i,
          sentence: part,
          from: offset + from,
          to: offset + to,
          start,
          end,
          words: mine.map(({ text, sentence }, n) => ({ text, sentence, start: begins[n], end: Math.max(begins[n], begins[n + 1] ?? end) })),
          pictureFrom: shown[side],
          pictureTo: shown[side + 1],
        })
        clock = end
      })
    }
  })
  return { length: clock, turns }
}

/** Where each scene starts on the clock of the duet. */
export const scenesOf = ({ turns }) => turns.filter(({ scene }, i) => scene !== turns[i - 1]?.scene).map(({ scene, start }) => ({ scene, start }))

/** The turn at a moment, whether its voice is heard, the word that is being said and the moment of the scene's picture. */
export function momentOf({ length, turns }, t) {
  // A player that was sent to the start of a turn may stop a hair before it.
  const index = Math.max(0, turns.findLastIndex(({ start }) => start <= t + 0.002))
  const turn = turns[index],
    next = turns[index + 1]
  const until = next?.start ?? length
  const word = turn.words.findLastIndex(({ start }) => start <= t)
  const along = Math.min(1, Math.max(0, (t - turn.start) / (until - turn.start)))
  return {
    index,
    turn,
    speaking: t < turn.end,
    word,
    sentence: turn.words[Math.max(0, word)].sentence,
    picture: turn.pictureFrom + (turn.pictureTo - turn.pictureFrom) * along,
  }
}

/**
 * The moment of `next` that belongs to the moment `t` of `plan`. `langs` and `nextLangs` name the two voices of each.
 * If the voice that is speaking stays, it goes on in the middle of its word, also from the other side. A new voice starts the sentence again.
 */
export function carryOver(plan, langs, t, next, nextLangs) {
  const { turn, sentence } = momentOf(plan, t)
  const stays = nextLangs.indexOf(langs[turn.side])
  const side = stays < 0 ? turn.side : stays
  const same = next.turns.find((other) => other.side === side && other.scene === turn.scene && other.words.some((word) => word.sentence === sentence))
  const heard = turn.from + t - turn.start
  if (stays >= 0 && heard >= same.from && heard <= same.to) return same.start + heard - same.from
  return same.words[0].sentence === sentence ? same.start : same.words.find((word) => word.sentence === sentence).start
}

// ---------- Sound ----------

/** Seconds in which a slice comes and goes, so that its edges never click. */
const FADE = 0.01

/** Both recordings, cut and laid one after the other. `voices` are two lists of samples at the same rate. */
export function mixDuet({ length, turns }, voices, rate) {
  const out = new Float32Array(Math.round(length * rate))
  const fade = Math.round(FADE * rate)
  for (const { side, from, to, start } of turns) {
    const voice = voices[side],
      first = Math.round(from * rate),
      count = Math.round((to - from) * rate),
      at = Math.round(start * rate)
    for (let i = 0; i < count && at + i < out.length; i++) out[at + i] = (voice[first + i] ?? 0) * Math.min(1, i / fade, (count - 1 - i) / fade)
  }
  return out
}

/** Mono samples as a WAV file. */
export function wav(samples, rate) {
  const file = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const word = (at, text) => [...text].forEach((c, i) => file.setUint8(at + i, c.charCodeAt(0)))
  word(0, 'RIFF')
  file.setUint32(4, 36 + samples.length * 2, true)
  word(8, 'WAVEfmt ')
  file.setUint32(16, 16, true)
  file.setUint16(20, 1, true)
  file.setUint16(22, 1, true)
  file.setUint32(24, rate, true)
  file.setUint32(28, rate * 2, true)
  file.setUint16(32, 2, true)
  file.setUint16(34, 16, true)
  word(36, 'data')
  file.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => file.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true))
  return file.buffer
}

/** The mouth of one side through the whole duet: its own turns from its own recording, and shut lips while it listens. */
export function sideTrack({ length, turns }, side, { hop, open, shape }) {
  const count = Math.ceil(length / hop)
  const track = { hop, open: Array(count).fill(0), shape: Array(count).fill(0) }
  for (const turn of turns)
    if (turn.side === side)
      for (let n = Math.ceil(turn.start / hop - 0.5); (n + 0.5) * hop < turn.end; n++) {
        const at = Math.floor((turn.from + (n + 0.5) * hop - turn.start) / hop)
        track.open[n] = open[at] ?? 0
        track.shape[n] = shape[at] ?? 0
      }
  return track
}
