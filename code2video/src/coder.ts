import { STAGE_GUIDE } from './stage-guide.ts'
import type { SceneCode, SceneRequest } from './types.ts'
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
  if (!/\btl\s*\.\s*(?:from|to|fromTo|draw|count)\s*\(/.test(anim)) problems.push('Animation must use the tl timeline.')
  return problems
}
export async function codeScene(
  request: SceneRequest,
  sarvam: { chatJson: (x: any) => Promise<Record<string, unknown>> },
): Promise<SceneCode> {
  const system = `${STAGE_GUIDE}

REPLY
Only a JSON object with three strings of source code:
- "css": CSS rules for your classes, such as ".bar { position: absolute; left: 100px }". Never a description of the look.
- "html": the markup inside #stage, using those classes.
- "js": the tl calls, separated by semicolons. Every selector must exist in "html".`
  let prior: SceneCode | undefined = request.previous,
    issues: string[] = request.problems ?? []
  for (let i = 0; i < 2; i++) {
    const user = prior
      ? `Create the whole corrected scene. Previous code: ${JSON.stringify({ css: prior.style, html: prior.stage, js: prior.animation })}\nProblems: ${JSON.stringify(issues)}\nRequest: ${JSON.stringify({ scene: request.scene, look: request.look, language: request.language, duration: request.duration })}`
      : `Scene request: ${JSON.stringify(request)}`
    const result = await sarvam.chatJson({ model: 'glm5.3-flash', system, user, maxTokens: 6000, reasoningEffort: 'low' })
    const candidate = {
      style: typeof result.css === 'string' ? result.css : '',
      stage: typeof result.html === 'string' ? result.html : '',
      animation: typeof result.js === 'string' ? result.js : '',
    }
    issues = checkCode(candidate)
    if (!issues.length) return candidate
    prior = candidate
  }
  throw new Error(`Scene code remains unsafe: ${issues.join(' ')}`)
}
