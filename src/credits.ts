/**
 * Remembers that Sarvam said the credits have run out, so that a page can say so before anyone types,
 * and notices by itself when there are credits again.
 */
export const CREDITS_OUT = 'New ones are paused, because this project’s Sarvam credits have run out. Everything that is ready still plays.'

export type Note = {
  read(): Promise<string | null>
  write(value: string): Promise<void>
  clear(): Promise<void>
}

/** How long a "no" is believed before Sarvam is asked again. */
const RECHECK = 3 * 60_000

export function memoryNote(): Note {
  let value: string | null = null
  return {
    read: async () => value,
    write: async (next) => void (value = next),
    clear: async () => void (value = null),
  }
}

/** Written when a call was refused for want of credits. A store that fails changes nothing for the visitor. */
export const markEmpty = (note: Note, now = Date.now()) => note.write(String(now)).catch(() => {})

/**
 * Whether the credits are gone. `ask` makes the smallest possible call and answers true when Sarvam has credits,
 * false when it has none, and undefined when nobody can tell. It is only made after a refusal, and not more often than every 3 minutes.
 */
export async function creditsGone(note: Note, ask: () => Promise<boolean | undefined>, now = Date.now()): Promise<boolean> {
  try {
    const seen = await note.read()
    // Only a time that was written here counts.
    if (!/^\d{13}$/.test(String(seen))) return false
    if (now - Number(seen) < RECHECK) return true
    // Written first, so that visitors who come at the same moment do not all ask.
    await note.write(String(now))
    if ((await ask()) !== true) return true
    await note.clear()
    return false
  } catch {
    return false
  }
}

/** One tiny question to Sarvam. Any answer means that there are credits, also one that is not good JSON. */
export async function hasCredits(sarvam: { chatJson: (input: any) => Promise<unknown> }): Promise<boolean | undefined> {
  try {
    await sarvam.chatJson({ model: 'sarvam-105b-conversations', system: 'Reply with only {"ok":1}', user: 'ok', maxTokens: 12, timeout: 4000, retry: false })
    return true
  } catch (error) {
    if ((error as { status?: number }).status === 402) return false
    return /^Sarvam returned/.test((error as Error).message) ? true : undefined
  }
}
