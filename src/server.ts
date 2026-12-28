import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createSarvam } from './sarvam.ts'
import { guess, guesses } from './guesses.ts'
import { memoryTally } from './limits.ts'
import { handleApi } from './api.ts'
import { TEACHES, createTeacher, startTalk } from './teacher.ts'
import { checkLocalLesson, createLessonAgent, startLocalLesson } from './lesson.ts'
import { bodyLimit, handleInputs, isInputPath } from './inputs.ts' // inputs hook
import { checkTeach, TEACH_PAUSED } from './teach.ts'
import { direct as directFilm, DIRECT_PAUSED } from './direct.ts'

const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
}
function send(res: any, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, {
    ...(typeof body === 'string' || Buffer.isBuffer(body) ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-cache',
    ...headers,
  })
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body))
}
export function requestOriginAllowed(host: string, origin: string | undefined, expectedPort: string): boolean {
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) || host.split(':').pop() !== expectedPort) return false
  if (!origin) return true
  try {
    const value = new URL(origin)
    return (value.hostname === 'localhost' || value.hostname === '127.0.0.1') && value.port === expectedPort
  } catch {
    return false
  }
}
export function createAppServer(options: { apiKey?: string; expressive?: string; webRoot?: string; port?: number } = {}) {
  const apiKey = options.apiKey ?? process.env.SARVAM_API_KEY
  const expressive = options.expressive ?? process.env.SARVAM_EXPRESSIVE_MODEL
  const sarvam = apiKey ? createSarvam({ apiKey, expressive }) : null
  const teacher = createTeacher({ key: process.env.SARVAM_AGENT_KEY, agent: process.env.SARVAM_AGENT })
  // Its own key, falling back to the general one, and a secret for lesson tickets that lasts as long as this server.
  const lesson = createLessonAgent({ key: process.env.SARVAM_LESSON_KEY?.trim() || apiKey?.trim(), agent: process.env.SARVAM_LESSON_AGENT })
  const lessonSecret = randomBytes(32)
  const tally = memoryTally()
  const webRoot = resolve(options.webRoot ?? fileURLToPath(new URL('../web/', import.meta.url)))
  const notFound = async (res: any) => {
    try {
      return send(res, 404, await readFile(resolve(webRoot, '404.html')), { 'Content-Type': 'text/html; charset=utf-8' })
    } catch {
      return send(res, 404, 'Not found')
    }
  }
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
      if (url.pathname.startsWith('/api/')) {
        if (req.method === 'GET' && url.pathname === '/api/status')
          return send(res, 200, { making: !!sarvam, chat: !!sarvam, ...(sarvam && expressive ? { expressive: true } : {}), ...(teacher ? { teacher: TEACHES } : {}), ...(lesson ? { lesson: true } : {}) }, { 'Content-Type': 'application/json; charset=utf-8' })
        if (req.method === 'GET' && url.pathname === '/api/guesses') return send(res, 200, (await guesses(tally)).body, { 'Content-Type': 'application/json; charset=utf-8' })
        if (req.method !== 'POST') return send(res, 405, { error: 'Use POST for API requests.' })
        const expectedPort = String(options.port ?? process.env.PORT ?? 4848)
        if (!requestOriginAllowed(req.headers.host ?? '', req.headers.origin, expectedPort))
          return send(res, 403, { error: 'Request host or origin is not allowed.' })
        if (
          !String(req.headers['content-type'] ?? '')
            .toLowerCase()
            .startsWith('application/json')
        )
          return send(res, 415, { error: 'Content-Type must be application/json.' })
        const chunks: Buffer[] = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > bodyLimit(url.pathname)) {
            send(res, 413, { error: 'Request body is too large.' })
            req.destroy()
            return
          }
          chunks.push(chunk)
        }
        let body: any
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {
          return send(res, 400, { error: 'Request body must be valid JSON.' })
        }
        if (url.pathname === '/api/guess') {
          const { status, body: answer } = await guess(body, tally, async () => true)
          return send(res, status, answer, { 'Content-Type': 'application/json; charset=utf-8' })
        }
        if (url.pathname === '/api/teacher') {
          // Your own computer and your own key, so talks are not counted, as with videos.
          const { status, body: answer } = await startTalk(body, teacher, async () => ({ giveBack: async () => {} }))
          return send(res, status, answer, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        }
        if (url.pathname === '/api/lesson' || url.pathname === '/api/lesson-status') {
          // Your own computer and your own key, so lesson packs are not counted.
          const answer = url.pathname === '/api/lesson' ? await startLocalLesson(body, lesson, lessonSecret) : await checkLocalLesson(body, lesson, lessonSecret)
          return send(res, answer.status, answer.body, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        }
        if (url.pathname === '/api/teach') {
          if (!sarvam) return send(res, 503, { error: TEACH_PAUSED })
          const answer = await checkTeach(body, sarvam)
          return send(res, answer.status, answer.body, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        }
        if (url.pathname === '/api/direct') {
          if (!sarvam) return send(res, 503, { error: DIRECT_PAUSED })
          const answer = await directFilm(body, sarvam)
          return send(res, answer.status, answer.body, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
        }
        if (!sarvam) return send(res, 503, { error: 'SARVAM_API_KEY is not configured.' })
        const result = await (isInputPath(url.pathname) ? handleInputs : handleApi)(url.pathname, body, sarvam) // inputs hook
        return send(res, result.status, result.body, { 'Content-Type': 'application/json; charset=utf-8' })
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed')
      let decoded: string
      try {
        decoded = decodeURIComponent(url.pathname)
      } catch {
        return notFound(res)
      }
      const path = decoded.replace(/^\/+|\/+$/g, '')
      // Vercel opens a folder's index.html by its name alone, so /demo works here too.
      const rel = !path ? 'index.html' : extname(path) ? path : `${path}/index.html`
      const target = resolve(webRoot, rel)
      if (target !== webRoot && !target.startsWith(webRoot + sep)) return notFound(res)
      const type = mime[extname(target).toLowerCase()]
      if (!type) return notFound(res)
      try {
        const data = await readFile(target)
        const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes' }
        const range = req.headers.range
        if (range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
          let start: number, end: number
          if (!match || (!match[1] && !match[2]) || data.length === 0) {
            return send(res, 416, '', { ...base, 'Content-Range': `bytes */${data.length}`, 'Content-Length': '0' })
          }
          if (!match[1]) {
            const suffix = Number(match[2])
            if (!Number.isSafeInteger(suffix) || suffix <= 0) return send(res, 416, '', { ...base, 'Content-Range': `bytes */${data.length}`, 'Content-Length': '0' })
            start = Math.max(0, data.length - suffix)
            end = data.length - 1
          } else {
            start = Number(match[1])
            end = match[2] ? Number(match[2]) : data.length - 1
          }
          if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= data.length)
            return send(res, 416, '', { ...base, 'Content-Range': `bytes */${data.length}`, 'Content-Length': '0' })
          end = Math.min(end, data.length - 1)
          const part = data.subarray(start, end + 1)
          return send(res, 206, req.method === 'HEAD' ? '' : part, { ...base, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': String(part.length) })
        }
        return send(res, 200, req.method === 'HEAD' ? '' : data, { ...base, 'Content-Length': String(data.length) })
      } catch {
        return notFound(res)
      }
    } catch (error) {
      console.error('Request failed:', error instanceof Error ? error.message : 'unknown error')
      return send(res, 500, { error: 'Request failed.' })
    }
  })
}
const direct = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (direct) {
  const port = Number(process.env.PORT ?? 4848)
  createAppServer({ port }).listen(port, '127.0.0.1', () => console.log(`Code2Video listening on http://127.0.0.1:${port}`))
}
