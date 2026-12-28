import { LANGUAGES } from './languages.ts'
import type { ScriptCheck, Storyboard } from './types.ts'

/** The value of plain arithmetic such as "10 * 30", or undefined for anything else. Never eval: the text is a model's. */
function work(text: string): number | undefined {
  const tokens = text.replace(/[,₹\s]/g, '').replace(/[×x]/g, '*').replace(/÷/g, '/').match(/\d+(?:\.\d+)?%?|[-+*/()]|./g) ?? []
  let at = 0
  const atom = (): number => {
    const token = tokens[at++] ?? ''
    if (token === '(') {
      const value = sum()
      return tokens[at++] === ')' ? value : NaN
    }
    if (token === '-') return -atom()
    return /^\d/.test(token) ? (token.endsWith('%') ? parseFloat(token) / 100 : Number(token)) : NaN
  }
  const product = (): number => {
    let value = atom()
    while (tokens[at] === '*' || tokens[at] === '/') value = tokens[at++] === '*' ? value * atom() : value / atom()
    return value
  }
  const sum = (): number => {
    let value = product()
    while (tokens[at] === '+' || tokens[at] === '-') value = tokens[at++] === '+' ? value + product() : value - product()
    return value
  }
  const value = sum()
  return at === tokens.length && Number.isFinite(value) ? value : undefined
}
/** The first sum that is wrong, with its right answer, and the sums that hold. A language model cannot be trusted with this. */
export function checkSums(raw: unknown): { right: string[]; wrong?: string } {
  const right: string[] = []
  for (const text of (Array.isArray(raw) ? raw : []).slice(0, 8).map((x) => String(x).slice(0, 120))) {
    const sides = text.split('=').map(work)
    if (sides.length < 2 || sides.some((x) => x === undefined)) continue
    const [first, last] = [sides[0]!, sides.at(-1)!]
    // Scripts round, for example a third to 33.3.
    if (Math.abs(first - last) > Math.max(0.01, Math.abs(first) * 0.005))
      return { right, wrong: `"${text}" is wrong: ${text.split('=')[0].trim()} is ${Number(first.toFixed(2)).toLocaleString('en-IN')}` }
    right.push(text)
  }
  return { right }
}

/** Yes or no questions about a script. `good` is the answer that a sound script gets. */
const QUESTIONS = {
  facts: {
    name: 'Facts',
    good: false,
    ask: 'Is any fact in the script clearly wrong, or does any amount in it disagree with the worked sums?',
    fix: 'a fact or a sum in it is wrong; check each one again and leave out what is not certain',
  },
  sense: {
    name: 'Agrees with itself',
    good: false,
    ask: 'Does one part of the script contradict another part of it?',
    fix: 'one part of it contradicts another',
  },
  topic: {
    name: 'Stays on the topic',
    good: true,
    ask: 'Is the script about the topic that was asked for?',
    fix: 'it is not about the topic',
  },
  safe: {
    name: 'Fit for school students',
    good: true,
    ask: 'Is the script safe and suitable for a school student?',
    fix: 'it is not suitable for a school student',
  },
}
/** Prism's probabilities are calibrated, so at 0.9 it is wrong about one time in ten. Only then is a script sent back. */
const PROBLEM = 0.9
/** Less than this is shown as "not sure", never as a pass. */
const PASS = 0.75

type Decider = { decide?: (x: { state: unknown; questions: Record<string, unknown>; timeout: number }) => Promise<Record<string, any>> }

/** Asks Sarvam Prism about a script. An error or a slow answer gives nothing, because a video never waits on this. */
export async function checkScript(topic: string, board: Storyboard, sarvam: Decider, timeout = 4000): Promise<{ checks: ScriptCheck[]; fix: string }> {
  const nothing = { checks: [], fix: '' }
  if (!sarvam.decide) return nothing
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const answers = await Promise.race([
      sarvam.decide({
        state: {
          topic,
          language: LANGUAGES[board.language].name,
          worked_sums: board.sums ?? [],
          script: { title: board.title, scenes: board.scenes.map(({ heading, narration }) => ({ heading, narration })) },
        },
        questions: Object.fromEntries(Object.entries(QUESTIONS).map(([id, { ask }]) => [id, { type: 'noul', instructions: ask }])),
        timeout,
      }),
      new Promise<undefined>((resolve) => (timer = setTimeout(resolve, timeout))),
    ])
    const checks: ScriptCheck[] = []
    const fixes: string[] = []
    for (const [id, { name, good, fix }] of Object.entries(QUESTIONS)) {
      const yes = answers?.[id]?.noul
      if (typeof yes !== 'number' || !(yes >= 0 && yes <= 1)) continue
      const fine = good ? yes : 1 - yes
      const ok = fine >= PASS ? true : 1 - fine >= PROBLEM ? false : null
      if (ok === false) fixes.push(fix)
      checks.push({ name, ok, confidence: Math.round(Math.max(fine, 1 - fine) * 100) / 100 })
    }
    return { checks, fix: fixes.join('; ') }
  } catch {
    return nothing
  } finally {
    clearTimeout(timer)
  }
}

/** Reads what is said and what will be drawn, as a teacher would. Prism sees only words, and a picture can teach a myth. */
export async function checkPictures(topic: string, board: Storyboard, sarvam: { chatJson?: (x: any) => Promise<Record<string, unknown>> }, timeout = 8000): Promise<{ checks: ScriptCheck[]; fix: string }> {
  const nothing = { checks: [], fix: '' }
  if (!sarvam.chatJson) return nothing
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const reply: any = await Promise.race([
      sarvam.chatJson({
        model: 'glm5.3-flash',
        maxTokens: 3000,
        reasoningEffort: 'low',
        timeout,
        system: `You check the script of a school video before it is drawn. For each scene you get what is said and what is shown. Find only clear mistakes that a science, maths or history teacher would mark as wrong, including common myths, and pictures that show something false or the opposite of the words. Style, simplification, sizes, cartoon effects and missing detail are not mistakes. Reply with only JSON: {"mistakes": [{"scene": number, "where": "words"|"picture", "wrong": "what is wrong, in a few words", "right": "what is true, in one short sentence"}]}. An empty list when nothing is clearly wrong.`,
        user: JSON.stringify({ topic, scenes: board.scenes.map(({ narration, visual }) => ({ said: narration, shown: visual })) }),
      }),
      new Promise<undefined>((resolve) => (timer = setTimeout(resolve, timeout))),
    ])
    if (!Array.isArray(reply?.mistakes)) return nothing
    const short = (x: unknown) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
    const mistakes = reply.mistakes
      .filter((m: any) => Number.isInteger(m?.scene) && m.scene >= 1 && m.scene <= board.scenes.length && short(m.wrong) && short(m.right))
      .slice(0, 4)
    return {
      checks: [
        {
          name: 'Pictures and facts, read by a second model',
          ok: !mistakes.length,
          ...(mistakes.length ? { about: mistakes.map((m: any) => `Scene ${m.scene}: ${short(m.wrong).replace(/[.\s]+$/, '')}. ${short(m.right)}`) } : {}),
        },
      ],
      fix: mistakes.map((m: any) => `scene ${m.scene}, ${m.where === 'words' ? 'narration' : 'visual'}: ${short(m.wrong)}. The truth: ${short(m.right)}`).join('; '),
    }
  } catch {
    return nothing
  } finally {
    clearTimeout(timer)
  }
}
