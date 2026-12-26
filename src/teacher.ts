/** "Ask the teacher": a talk with one voice agent on Sarvam Voice Agents. The browser gets a link that works once, never the key. */
import { isLanguage } from './languages.ts'
import type { Language } from './types.ts'

/** The playable videos the agent can talk about. */
export const TEACHES = ['heart']
/** How long the page lets a talk last. The agent itself stops at two minutes. */
export const TALK_SECONDS = 110
/** The names Sarvam Voice Agents has for the languages. */
const NAMES: Record<Language, string> = {
  'en-IN': 'English', 'hi-IN': 'Hindi', 'te-IN': 'Telugu', 'ta-IN': 'Tamil', 'kn-IN': 'Kannada', 'ml-IN': 'Malayalam',
  'mr-IN': 'Marathi', 'gu-IN': 'Gujarati', 'bn-IN': 'Bengali', 'pa-IN': 'Punjabi', 'od-IN': 'Odia',
}
const RUNTIME = 'https://apps.sarvam.ai/api/app-runtime/'
const AWAY = 'The teacher is not available now. The film still works.'
const json = (status: number, body: unknown) => ({ status, body })

export type Link = { url: string; reference_id: string }
export type Teacher = { link(): Promise<Link | undefined> }

/** Sarvam gives an https page a wss address. The other kind is for tests on this computer. */
function isLink(value: unknown) {
  if (typeof value !== 'string' || value.length > 8000) return false
  try {
    const { protocol, hostname } = new URL(value)
    return protocol === 'wss:' || (protocol === 'ws:' && (hostname === '127.0.0.1' || hostname === 'localhost'))
  } catch {
    return false
  }
}

/** The one agent of this site, or nothing when its two settings are not there. `agent` is "org/workspace/app". */
export function createTeacher(options: { key?: string; agent?: string; fetch?: typeof fetch; timeout?: number }): Teacher | undefined {
  const key = options.key?.trim()
  const parts = options.agent?.trim().split('/') ?? []
  if (!key || !/^[\x21-\x7e]+$/.test(key) || parts.length !== 3 || !parts.every((part) => /^[\w-][\w.-]*$/.test(part))) return undefined
  const [org, workspace, app] = parts
  const address = `${RUNTIME}orgs/${org}/workspaces/${workspace}/apps/${app}/url?interaction_type=call`
  return {
    async link() {
      try {
        const response = await (options.fetch ?? fetch)(address, {
          headers: { 'X-API-Key': key },
          // The key must not follow a redirect to another place.
          redirect: 'error',
          signal: AbortSignal.timeout(options.timeout ?? 8000),
        })
        if (!response.ok) {
          const hint = response.status === 401 || response.status === 403 ? ' Check SARVAM_AGENT_KEY, and that it belongs to the workspace in SARVAM_AGENT.'
            : response.status === 404 ? ' Check SARVAM_AGENT, and that the agent has a committed version.' : ''
          console.error(`Ask the teacher: Sarvam answered ${response.status}.${hint}`)
          return undefined
        }
        const data = (await response.json()) as any
        if (isLink(data?.url) && typeof data.reference_id === 'string' && data.reference_id) return { url: data.url, reference_id: data.reference_id }
        console.error('Ask the teacher: Sarvam answered without a link.')
      } catch (error) {
        // Only the kind of error: its words could hold what was sent.
        console.error(`Ask the teacher: no answer from Sarvam (${error instanceof Error ? error.name : 'unknown'}).`)
      }
      return undefined
    },
  }
}

/** One talk. `reserve` counts it and says how to give it back; it is given back whenever there is no link, because then nothing was paid. */
export async function startTalk(
  body: any,
  teacher: Teacher | undefined,
  reserve: () => Promise<{ giveBack: () => Promise<void> } | { response: ReturnType<typeof json> }>,
) {
  if (!teacher) return json(503, { error: AWAY })
  if (!body || typeof body !== 'object' || !TEACHES.includes(body.play)) return json(400, { error: 'The teacher does not know this video.' })
  if (!isLanguage(body.language)) return json(400, { error: 'The teacher does not speak this language.' })
  const talk = await reserve()
  if ('response' in talk) return talk.response
  const link = await teacher.link()
  if (!link) {
    await talk.giveBack()
    return json(503, { error: AWAY })
  }
  return json(200, { ...link, language: NAMES[body.language as Language], seconds: TALK_SECONDS })
}
