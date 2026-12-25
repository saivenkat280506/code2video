import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createSarvam, SarvamError } from './sarvam.ts'
import { plan } from './director.ts'
import { voiceover } from './voice.ts'
import { codeScene, checkCode } from './coder.ts'
import type { Language, Look, Scene, SceneCode, SceneRequest } from './types.ts'

const languages: Language[] = ['te-IN', 'hi-IN', 'en-IN']
const json = (status: number, body: unknown) => ({ status, body })
const obj = (v: any): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
function text(v: unknown, min: number, max: number, name: string) {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max)
    throw new Error(`${name} must be ${min}-${max} characters.`)
  return v.trim()
}
function validLook(v: any): Look {
  if (!obj(v)) throw new Error('look must be an object.')
  for (const k of ['bg', 'ink', 'accent', 'soft'])
    if (typeof v[k] !== 'string' || v[k].length > 20) throw new Error('look has invalid colours.')
  return v as Look
}
function validCode(v: any): SceneCode {
  if (!obj(v)) throw new Error('previous must be an object.')
  for (const k of ['style', 'stage', 'animation'])
    if (typeof v[k] !== 'string' || v[k].length > 20000) throw new Error('previous code is invalid.')
  return v as SceneCode
}
export async function handleApi(path: string, body: unknown, sarvam: any) {
  try {
    if (!obj(body)) return json(400, { error: 'Request body must be a JSON object.' })
    if (path === '/api/plan') {
      const topic = text(body.topic, 3, 1500, 'topic')
      if (!languages.includes(body.language)) throw new Error('language must be te-IN, hi-IN, or en-IN.')
      return json(200, await plan({ topic, language: body.language }, sarvam))
    }
    if (path === '/api/voice') {
      const value = text(body.text, 1, 600, 'text')
      if (!languages.includes(body.language)) throw new Error('language must be te-IN, hi-IN, or en-IN.')
      return json(200, await voiceover({ text: value, language: body.language }, sarvam))
    }
    if (path === '/api/scene') {
      if (!languages.includes(body.language)) throw new Error('language must be te-IN, hi-IN, or en-IN.')
      if (typeof body.duration !== 'number' || body.duration < 1 || body.duration > 30)
        throw new Error('duration must be from 1 to 30 seconds.')
      const s = body.scene
      if (!obj(s)) throw new Error('scene must be an object.')
      const scene: Scene = {
        id: text(s.id, 1, 30, 'scene id'),
        narration: text(s.narration, 1, 600, 'narration'),
        heading: text(s.heading, 1, 100, 'heading'),
        visual: text(s.visual, 1, 1000, 'visual'),
        items: Array.isArray(s.items) ? s.items.slice(0, 4).map((x: unknown) => text(x, 1, 100, 'item')) : [],
      }
      if (!Array.isArray(s.items) || s.items.length > 4) throw new Error('scene items must contain at most four items.')
      const look = validLook(body.look)
      const req: SceneRequest = { scene, look, language: body.language, duration: body.duration }
      if (body.previous !== undefined) req.previous = validCode(body.previous)
      if (body.problems !== undefined) {
        if (!Array.isArray(body.problems) || body.problems.length > 30) throw new Error('problems must be a short list.')
        req.problems = body.problems.map((x: unknown) => text(x, 1, 500, 'problem'))
      }
      if ((req.previous === undefined) !== (req.problems === undefined))
        throw new Error('previous and problems must be supplied together.')
      if (req.previous && req.previous.style.length + req.previous.stage.length + req.previous.animation.length > 20000)
        throw new Error('previous code must be 20,000 characters or fewer.')
      return json(200, await codeScene(req, sarvam))
    }
    return json(404, { error: 'API endpoint not found.' })
  } catch (e) {
    // Our own errors are plain Error or SarvamError and are worded for people. Anything else is a fault: log it, do not show it.
    const known = e instanceof SarvamError || (e instanceof Error && e.constructor === Error)
    if (!known) console.error('Unexpected failure:', e)
    const message = known ? (e as Error).message : 'Something went wrong on the server. Try again.'
    const status =
      /^topic |^text |^language |^duration |^scene |^look |^previous |^problems |^heading |^visual |^narration |^item /.test(
        message,
      )
        ? 400
        : 500
    return json(status, { error: message })
  }
}
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
}
function send(res: any, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, {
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
export function createAppServer(options: { apiKey?: string; webRoot?: string; port?: number } = {}) {
  const apiKey = options.apiKey ?? process.env.SARVAM_API_KEY
  const sarvam = apiKey ? createSarvam({ apiKey }) : null
  const webRoot = resolve(options.webRoot ?? fileURLToPath(new URL('../web/', import.meta.url)))
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
      if (url.pathname.startsWith('/api/')) {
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
          if (size > 200 * 1024) {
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
        if (!sarvam) return send(res, 503, { error: 'SARVAM_API_KEY is not configured.' })
        const result = await handleApi(url.pathname, body, sarvam)
        return send(res, result.status, result.body, { 'Content-Type': 'application/json; charset=utf-8' })
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed')
      let decoded: string
      try {
        decoded = decodeURIComponent(url.pathname)
      } catch {
        return send(res, 404, 'Not found')
      }
      const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '')
      const target = resolve(webRoot, rel)
      if (target !== webRoot && !target.startsWith(webRoot + sep)) return send(res, 404, 'Not found')
      const type = mime[extname(target).toLowerCase()]
      if (!type) return send(res, 404, 'Not found')
      try {
        const data = await readFile(target)
        return send(res, 200, req.method === 'HEAD' ? '' : data, { 'Content-Type': type })
      } catch {
        return send(res, 404, 'Not found')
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
export { checkCode }
