import { bioDrawing } from './bio.ts'
import { SARVAM_CODER, artGuide, stageGuide } from './stage-guide.ts'
import type { Art, ArtRequest, SceneCode, SceneRequest } from './types.ts'
export function checkCode(code: SceneCode): string[] {
  const problems: string[] = []
  if (
    !code ||
    typeof code !== 'object' ||
    !['style', 'stage', 'animation'].every((k) => typeof (code as any)[k] === 'string' && (code as any)[k].trim())
  )
    return ['All three code parts (style, stage, animation) must be non-empty.']
  if (!/\{[^}]*:[^}]*\}/.test(code.style)) problems.push('css must contain CSS rules, not a description.')
  const total = code.style.length + code.stage.length + code.animation.length
  if (total > 20000) problems.push('Combined code must be 20,000 characters or fewer.')
  const markup = code.style + '\n' + code.stage
  const tags = /<\s*(script|iframe|object|embed|link|meta|form|img|video|audio)\b/i
  if (tags.test(markup)) problems.push('Remove blocked HTML elements.')
  if (/\bon[a-z]+\s*=/i.test(markup)) problems.push('Remove event handler attributes.')
  if (/javascript\s*:/i.test(markup)) problems.push('Remove javascript URLs.')
  if (/@import\b/i.test(code.style)) problems.push('Remove @import.')
  if (/url\s*\(\s*(?!['"]?#)/i.test(code.style)) problems.push('Use local SVG fragment URLs only.')
  const namespaces = ['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink']
  const links = [...markup.matchAll(/https?:\/\/[^\s"')>]+/gi)].map((x) => x[0])
  if (links.some((x) => !namespaces.includes(x.replace(/\/$/, '')))) problems.push('Remove external HTTP links.')
  const forbidden = [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'eval',
    'Function',
    'import',
    'parent',
    'top',
    'opener',
    'postMessage',
    'location',
    'cookie',
    'localStorage',
    'setTimeout',
    'setInterval',
    'requestAnimationFrame',
    'gsap',
  ]
  // Names inside strings are selectors or labels. The sandboxed frame is what actually contains the code.
  const anim = code.animation.replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, "''")
  for (const name of forbidden)
    if (new RegExp(`(^|[^\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w$])(?!\\s*:)`).test(anim))
      problems.push(`Remove ${name} from animation.`)
  // A frame cannot be stopped once it is stuck in a loop, so the code may only use tl calls and array methods.
  if (/(^|[^\w$.])(while|for|do)\s*[({]/.test(anim)) problems.push('Remove loops from js; write the tl calls out or use forEach.')
  if (/\bdocument\s*\.\s*write\b/.test(anim)) problems.push('Remove document.write from animation.')
  if (!/\btl\s*\.\s*(?:from|to|fromTo|draw|count|along|camera|stream|morph|wipe|burst)\s*\(/.test(anim)) problems.push('Animation must use the tl timeline.')
  return problems
}
type Coder = { chatJson: (x: any) => Promise<Record<string, unknown>> }

/** "0.0 Did, 0.4 you, 0.5 know": what lets the picture move on the word that names it. */
function cues(narration: string, times?: number[]) {
  const words = narration.trim().split(/\s+/)
  if (times?.length !== words.length) return undefined
  return words.map((word, i) => `${times[i].toFixed(1)} ${word}`).join(', ')
}

export async function codeScene(request: SceneRequest, sarvam: Coder): Promise<SceneCode> {
  const { scene, look, cast, duration } = request
  const system = `${stageGuide(look, scene.layout, cast, request.parts)}

REPLY
Only a JSON object with three strings of source code:
- "css": CSS rules for your own classes. Never a description of the look.
- "html": the markup, usually one <svg> and the labels.
- "js": the tl calls, separated by semicolons. Every selector must exist in "html".`
  const task = JSON.stringify({
    picture: scene.visual,
    narration: scene.narration,
    words: cues(scene.narration, request.times),
    labels: scene.items,
    heading: scene.heading,
    seconds: Number(duration.toFixed(1)),
  })
  let prior: SceneCode | undefined = request.previous,
    issues: string[] = request.problems ?? []
  const began = Date.now()
  // A second pass only when it can still end within the public site's 60 seconds.
  for (let i = 0; i < 2 && Date.now() - began < 20_000; i++) {
    const user = prior
      ? `Fix this scene. Keep what works, solve every problem, and reply with the whole scene again.\nProblems: ${JSON.stringify(issues)}\nScene: ${task}\nCode: ${JSON.stringify({ css: prior.style, html: prior.stage, js: prior.animation })}`
      : `Scene: ${task}`
    const result = await sarvam.chatJson({ ...SARVAM_CODER, system, user })
    const candidate = {
      style: typeof result.css === 'string' ? result.css : '',
      stage: typeof result.html === 'string' ? result.html : '',
      animation: typeof result.js === 'string' ? result.js : '',
    }
    // A scene may be drawn with attributes alone.
    if (!candidate.style.trim() && candidate.stage.trim()) candidate.style = '.none{top:0}'
    issues = checkCode(candidate)
    if (!issues.length) return candidate
    prior = candidate
  }
  throw new Error(`Scene code remains unsafe: ${issues.join(' ')}`)
}

const SHAPES = /^(?:g|path|circle|ellipse|rect|line|polyline|polygon)$/
/** What a part of a drawing may be called. */
export const PART = /^[a-z][a-z-]{0,19}$/
/** The parts that a drawing names, in order. */
export function partsOf(id: string, symbol: string) {
  const names = [...symbol.matchAll(/ class="([a-z-]+)"/g)].map((x) => x[1].slice(id.length + 1))
  return [...new Set(names)].slice(0, 8)
}
/** One prop's drawing as a symbol, or nothing when it holds anything but plain shapes. */
export function symbolFrom(id: string, svg: unknown): string | undefined {
  if (typeof svg !== 'string') return
  const inner = svg
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^\s*<(svg|symbol)\b[^>]*>/i, '')
    .replace(/<\/(svg|symbol)>\s*$/i, '')
    .replace(/\s+(?:id|class)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    // A named part becomes a class, so that labels and motion can reach it: .boat-hull
    .replace(/\s+data-part\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (_, a, b) => {
      const part = String(a ?? b).trim().toLowerCase().replace(/[\s_]+/g, '-')
      return PART.test(part) ? ` class="${id}-${part}"` : ''
    })
    .trim()
  if (inner.length < 150 || inner.length > 9000) return
  const tags = [...inner.matchAll(/<\s*\/?\s*([a-z][\w:-]*)/gi)].map((x) => x[1])
  if (!tags.length || !tags.every((x) => SHAPES.test(x))) return
  if (/\bon[a-z]+\s*=|href|javascript\s*:|https?:|<\s*!|<\s*\?/i.test(inner)) return
  if (/url\s*\(\s*(?!#g-)/i.test(inner)) return
  return `<symbol id="${id}" viewBox="0 0 400 400" overflow="visible">${inner}</symbol>`
}

/** The library's drawing with exactly this id. A synonym is left to the model, which was told what to draw. */
export function readyDrawing(id: string, library: typeof bioDrawing = bioDrawing) {
  const drawing = library(id)
  return drawing?.id === id ? drawing : undefined
}

/**
 * Draws the video's objects once. A video still works when some, or all, of them fail.
 * Objects in the library of scientific drawings are taken from it, and only the rest are drawn by the model.
 */
export async function drawCast({ cast, look }: ArtRequest, sarvam: Coder, library: typeof bioDrawing = bioDrawing): Promise<Art> {
  const ready = new Map(
    cast.flatMap(({ id }) => {
      const symbol = symbolFrom(id, readyDrawing(id, library)?.svg)
      return symbol ? [[id, symbol] as const] : []
    }),
  )
  const rest = cast.filter(({ id }) => !ready.has(id))
  let result: Record<string, unknown> = {}
  if (rest.length)
    try {
      result = await sarvam.chatJson({ ...SARVAM_CODER, system: artGuide(look), user: `Draw these objects: ${JSON.stringify(rest)}` })
    } catch (error) {
      if (!ready.size) throw error
      console.error('Drawings failed:', error instanceof Error ? error.message : error)
    }
  const symbols = cast.flatMap(({ id }) => {
    const symbol = ready.get(id) ?? symbolFrom(id, result[id])
    return symbol ? [{ id, symbol }] : []
  })
  if (!symbols.length) throw new Error('The drawings did not come out right.')
  return { symbols: symbols.map((x) => x.symbol).join(''), drawn: symbols.map((x) => x.id), parts: Object.fromEntries(symbols.map((x) => [x.id, partsOf(x.id, x.symbol)])) }
}
