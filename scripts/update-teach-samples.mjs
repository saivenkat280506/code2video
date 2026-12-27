import { createHmac } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object')
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  return JSON.stringify(value)
}

export async function sampleDigests(at = root) {
  const index = JSON.parse(await readFile(resolve(at, 'web/samples/index.json'), 'utf8'))
  const entries = await Promise.all(index.map(async ({ id }) => {
    const saved = JSON.parse(await readFile(resolve(at, `web/samples/${id}.json`), 'utf8'))
    const board = saved.board
    const script = { title: board.title, language: board.language, narrations: board.scenes.map(({ narration }) => narration) }
    const digest = createHmac('sha256', 'code2video-ticket-hash').update(canonical(script)).digest('hex')
    return [id, digest]
  }))
  return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)))
}

if (process.argv[1] && import.meta.url === new URL(`file://${resolve(process.argv[1])}`).href) {
  const value = await sampleDigests()
  await writeFile(resolve(root, 'src/teach-sample-digests.json'), `${JSON.stringify(value, null, 2)}\n`)
}
