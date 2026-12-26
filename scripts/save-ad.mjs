/**
 * Turns an ad that was made on the site into a ready one, which everybody can play without a key or credits.
 * It needs ffmpeg. This folder is not served.
 *
 * 1. Open /showcase, choose a ready product, and paste this into the browser's console:
 *
 *    addEventListener('code2video:ad', async ({ detail: { audio, ...ad } }) => {
 *      const sound = await new Promise((done) => Object.assign(new FileReader(), { onload() { done(this.result) } }).readAsDataURL(audio))
 *      const file = new Blob([JSON.stringify({ ...ad, sound })], { type: 'application/json' })
 *      Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: `${ad.showcase}.${ad.language}.ad.json` }).click()
 *    })
 *
 * 2. Choose a language and click "Write and speak the ad". The file is saved when the ad is ready. Listen to it, too.
 * 3. node scripts/save-ad.mjs ~/Downloads/watch.hi-IN.ad.json
 *
 * It writes web/ads/watch.hi.json and web/ads/watch.hi.mp3 and adds them to web/ads/index.json. The JSON is
 * { language, lines: [{ text, point, words, duration }] }: each line fills exactly `duration` seconds of the sound,
 * silence included, so nothing lies between two lines. web/showcase-ad-spec.js explains it.
 */
import { spawnSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { LANGUAGES } from '../web/languages.js'
import { problemsInAd } from '../web/showcase-ad-spec.js'
import { checkShowcase } from '../web/showcase-spec.js'

/** Checks a recorded ad against its product. Answers { showcase, lang, ad, wav }, or throws the reason. */
export function readRecording(recording, spec) {
  const { showcase, title, line, language, lines, sound } = recording ?? {}
  const lang = LANGUAGES[language]?.lang
  if (!lang) throw new Error(`Unknown language: ${language}`)
  if (title !== spec.title || line !== spec.line) throw new Error('The name or tagline was changed before this ad was made, so it does not fit the ready product.')
  const wav = Buffer.from(String(sound).replace(/^data:audio\/wav;base64,/, ''), 'base64')
  if (wav.length < 44 || wav.toString('latin1', 0, 4) !== 'RIFF') throw new Error('The recording has no sound.')
  const ad = { language, lines: lines?.map(({ text, point, words, duration }) => ({ text, point, words: words.map(({ text, start, end }) => ({ text, start, end })), duration })) }
  const problems = problemsInAd(ad, { points: spec.points.length, sound: (wav.length - 44) / wav.readUInt32LE(28) })
  if (problems.length) throw new Error(problems.join('\n'))
  return { showcase, lang, ad, wav }
}

/** The list with this ad in it, once. */
export function listed(list, showcase, lang) {
  const languages = [...new Set([...(list.find((each) => each.showcase === showcase)?.languages ?? []), lang])]
  const order = Object.values(LANGUAGES).map((each) => each.lang)
  languages.sort((a, b) => order.indexOf(a) - order.indexOf(b))
  return [...list.filter((each) => each.showcase !== showcase), { id: showcase, showcase, languages }].sort((a, b) => a.id.localeCompare(b.id))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const files = process.argv.slice(2)
  if (!files.length) throw new Error('Usage: node scripts/save-ad.mjs <file.ad.json> ...')
  // ADS_FOLDER is for trying it out somewhere else.
  const web = new URL('../web/', import.meta.url), folder = resolve(process.env.ADS_FOLDER ?? new URL('ads', web).pathname)
  for (const file of files) {
    const recording = JSON.parse(await readFile(file, 'utf8'))
    if (!/^[a-z0-9-]+$/.test(recording.showcase)) throw new Error('This ad was not made for a ready product.')
    const { spec } = checkShowcase(await readFile(new URL(`showcases/${recording.showcase}.json`, web), 'utf8'))
    const { showcase, lang, ad, wav } = readRecording(recording, spec)
    const name = `${folder}/${showcase}.${lang}`
    // The header that LAME writes tells a player how much silence the format itself added, so the timing stays exact.
    const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', 'pipe:0', '-c:a', 'libmp3lame', '-b:a', '96k', '-ar', '48000', '-ac', '1', '-write_xing', '1', `${name}.mp3`], { input: wav })
    if (made.error || made.status) throw new Error(`ffmpeg failed: ${made.error?.message ?? made.stderr}`)
    await writeFile(`${name}.json`, `${JSON.stringify(ad)}\n`)
    const index = `${folder}/index.json`
    const list = JSON.parse(await readFile(index, 'utf8').catch(() => '[]'))
    await writeFile(index, `${JSON.stringify(listed(list, showcase, lang), null, 2)}\n`)
    console.log(`${name}.json and .mp3`)
  }
}
