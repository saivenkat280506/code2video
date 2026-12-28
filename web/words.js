/** The words of a narration: which sentence is being said, and which word. No page here, so tests can use it. */

const ENDS = /[.!?।…]["'”’)]*$/

/** A text cut after each full stop, question or exclamation mark. 3.5 stays whole. */
export function sentences(text) {
  const out = []
  let open = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    open.push(word)
    if (!ENDS.test(word)) continue
    out.push(open.join(' '))
    open = []
  }
  if (open.length) out.push(open.join(' '))
  return out
}

/** The place in `words` of the one that is said at `t`, or -1 before the first. */
export const wordAt = (words, t) => words.findLastIndex(({ start }) => start <= t)

/**
 * What the second captions show at `t`: the same sentence in the other language. A translator may join or split
 * sentences. Then nobody can tell which one belongs, so the whole text of the scene is shown.
 */
export function secondLine(narration, words, other, t) {
  const theirs = sentences(other)
  if (theirs.length !== sentences(narration).length) return other
  const said = words.slice(0, Math.max(0, wordAt(words, t))).filter(({ text }) => ENDS.test(text)).length
  return theirs[Math.min(said, theirs.length - 1)] ?? ''
}
