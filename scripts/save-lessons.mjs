/**
 * Asks the real "Lesson pack" agent for the packs that come with the samples, and saves them checked.
 * It uses your Sarvam credits: one agent turn for each pack that is not saved yet.
 *
 * Run: node --env-file-if-exists=.env scripts/save-lessons.mjs bees:en,hi,te upi-hindi:hi
 * Each sample gets web/samples/<id>.lesson.json, by language. List those languages under "lessons" in samples/index.json.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { createLessonAgent, lessonScript } from '../src/lesson.ts'

const samples = new URL('../web/samples/', import.meta.url)
const read = async (name) => JSON.parse(await readFile(new URL(name, samples), 'utf8'))
const agent = createLessonAgent({ key: process.env.SARVAM_LESSON_KEY?.trim() || process.env.SARVAM_API_KEY, agent: process.env.SARVAM_LESSON_AGENT })
if (!agent) throw new Error('Set SARVAM_LESSON_AGENT, and SARVAM_LESSON_KEY or SARVAM_API_KEY.')
const index = await read('index.json')

async function make(id, lang) {
  const own = index.find((sample) => sample.id === id)?.lang === lang
  const { board } = await read(own ? `${id}.json` : `${id}.${lang}.json`)
  const job = await agent.start(lessonScript({ board }))
  if (!job) throw new Error('the agent did not start')
  for (const until = Date.now() + 120_000; Date.now() < until; ) {
    await new Promise((done) => setTimeout(done, 2000))
    const seen = await agent.check(job)
    if (seen.state === 'done') return seen.lesson
    if (seen.state === 'failed' || seen.state === 'shape') throw new Error(`the agent answered: ${seen.state}`)
  }
  throw new Error('the agent took too long')
}

const wanted = process.argv.slice(2).map((arg) => arg.split(':')).map(([id, langs]) => ({ id, langs: langs.split(',') }))
const packs = new Map()
for (const { id } of wanted) packs.set(id, await read(`${id}.lesson.json`).catch(() => ({})))
const jobs = wanted.flatMap(({ id, langs }) => langs.filter((lang) => !packs.get(id)[lang]).map((lang) => ({ id, lang })))
const work = async () => {
  for (let job; (job = jobs.shift()); )
    try {
      packs.get(job.id)[job.lang] = await make(job.id, job.lang)
      console.log(`${job.id} ${job.lang}: saved`)
    } catch (error) {
      console.error(`${job.id} ${job.lang}: ${error.message}`)
      process.exitCode = 1
    }
}
await Promise.all(Array.from({ length: 4 }, work))
for (const [id, byLang] of packs) await writeFile(new URL(`${id}.lesson.json`, samples), `${JSON.stringify(byLang, null, 1)}\n`)
