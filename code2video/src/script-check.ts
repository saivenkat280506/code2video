import { LANGUAGES } from './languages.ts'
import type { ScriptCheck, Storyboard } from './types.ts'

/** Yes or no questions about a script. `good` is the answer that a sound script gets. */
const QUESTIONS = {
  facts: {
    name: 'Facts and sums',
    good: false,
    ask: 'Is any fact, number or sum in the script clearly wrong?',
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
