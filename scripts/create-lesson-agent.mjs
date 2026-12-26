/**
 * Makes the Cowork (Managed Agents) agent behind "Lesson pack", once for a Sarvam workspace.
 *
 * 1. Set SARVAM_LESSON_KEY (or SARVAM_API_KEY) in your shell, or in .env.
 * 2. Run: node --env-file-if-exists=.env scripts/create-lesson-agent.mjs
 *
 * It reads agents/lesson-pack.json, creates the agent, commits its first version and deploys that version.
 * It prints only the new agent id, which goes in SARVAM_LESSON_AGENT. Failures print the reason and exit nonzero.
 * The key is never printed. This folder is not served.
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const BASE = 'https://chat.sarvamclaw.sarvam.ai'
const FILE = fileURLToPath(new URL('../agents/lesson-pack.json', import.meta.url))

/** The lesson key, or the general Sarvam key when it is empty. */
export const keyOf = (env) => (env.SARVAM_LESSON_KEY ?? '').trim() || (env.SARVAM_API_KEY ?? '').trim()

async function post(fetch, key, path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'X-Panja-Origin': 'managed_agents', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    // The key must not follow a redirect to another place, and a stuck request must not hang the script.
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  })
  const text = await response.text()
  let data
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = undefined
  }
  if (!response.ok) {
    // Only the status and Sarvam's own message; the request, which holds the key, is never printed.
    const said = [data?.error?.message, data?.message, data?.error, data?.detail].find((value) => typeof value === 'string' && value)
    throw new Error(`${path}: Sarvam answered ${response.status}${said ? `: ${said.slice(0, 300)}` : '.'}`)
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`${path}: Sarvam answered with something that is not a JSON object.`)
  return data
}

/** Creates, versions and deploys the lesson pack agent. Answers its id. */
export async function createLessonAgent({ key, fetch = globalThis.fetch }) {
  if (typeof key !== 'string' || !/^[\x21-\x7e]+$/.test(key)) throw new Error('No Sarvam key. Set SARVAM_LESSON_KEY, or SARVAM_API_KEY.')
  const { name, instructions, output_schema } = JSON.parse(await readFile(FILE, 'utf8'))
  if (!name || !instructions || !output_schema) throw new Error('agents/lesson-pack.json needs name, instructions and output_schema.')
  const made = await post(fetch, key, '/v2/agents', { name, instructions, settings: { version: 1, output_schema } })
  const id = made.id ?? made.agent_id ?? made.agent?.id
  if (typeof id !== 'string' || !id) throw new Error('/v2/agents: Sarvam answered without an agent id.')
  const where = `/v2/agents/${encodeURIComponent(id)}`
  await post(fetch, key, `${where}/versions`, { note: 'First version' })
  await post(fetch, key, `${where}/deploy`, { version: 1 })
  return id
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const key = keyOf(process.env)
  try {
    if (!key) throw new Error('No Sarvam key. Set SARVAM_LESSON_KEY, or SARVAM_API_KEY.')
    console.log(await createLessonAgent({ key }))
  } catch (error) {
    const said = error instanceof Error ? error.message : 'unknown error'
    console.error(key ? said.split(key).join('***') : said)
    process.exitCode = 1
  }
}
