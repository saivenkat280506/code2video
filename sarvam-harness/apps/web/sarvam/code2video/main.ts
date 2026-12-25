/**
 * Code2Video inside Sarvam Harness. The engine and the page are the ones in the repository's code2video folder;
 * this file only gives them the harness's authenticated Sarvam routes, so the key never reaches the browser.
 */
import page from '../../../../../code2video/web/video.html?raw'
import stageScript from '../../../../../code2video/web/stage.js?raw'
import '../../../../../code2video/web/style.css'
import { handleApi } from '../../../../../code2video/src/api.ts'
import { createSarvam } from '../../../../../code2video/src/sarvam.ts'

/** The letters of every language, as files the harness serves itself. */
const fonts = import.meta.glob<string>('../../../../../code2video/web/fonts/anek-*.woff2', { query: '?url', import: 'default', eager: true })
const font = (name: string): string => new URL(fonts[`../../../../../code2video/web/fonts/${name}.woff2`] ?? '', document.baseURI).href

async function relay(step: string, body: unknown, signal?: AbortSignal | null): Promise<Response> {
  const response = await fetch(new URL(`../studio/sarvam/video/${step}`, document.baseURI), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: signal ?? null,
  })
  if (response.ok) return response
  const { message = '' } = await response.json().catch(() => ({})) as { message?: string }
  // The host reports every Sarvam failure as 502; the engine needs the original status to decide whether to retry.
  const original = /^Sarvam returned (\d{3})/.exec(message)?.[1]
  // 409 is the host saying that no key is saved.
  return new Response(null, { status: original ? Number(original) : response.status === 409 ? 401 : response.status })
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => { resolve(String(reader.result).split(',')[1] ?? '') }
    reader.onerror = () => { reject(new Error('The narration could not be read.')) }
    reader.readAsDataURL(blob)
  })
}

const sarvam = createSarvam({
  apiKey: '',
  fetch: async (input, init) => {
    const path = new URL(String(input)).pathname
    if (init?.body instanceof FormData) {
      return relay('words', { data: await base64(init.body.get('file') as File), name: 'voice.wav', type: 'audio/wav', language_code: init.body.get('language_code') }, init.signal)
    }
    const body = JSON.parse(String(init?.body))
    if (path === '/text-to-speech') return relay('speak', body, init?.signal)
    const { messages, ...rest } = body
    return relay('chat', { ...rest, system: messages[0].content, user: messages[1].content }, init?.signal)
  },
})

Object.assign(globalThis, { code2videoHost: { stageScript, font, call: (path: string, body: unknown) => handleApi(path, body, sarvam) } })
const parsed = new DOMParser().parseFromString(page, 'text/html')
document.body.replaceChildren(parsed.querySelector('main')!)

/** The page's colour names, and the harness theme colours they follow. */
const COLOURS = {
  'paper': 'sheet', 'card': 'raise', 'ink': 'ink', 'quiet': 'soft', 'line': 'line', 'line-strong': 'line-strong', 'red': 'danger',
  'solid': 'solid', 'on-solid': 'on-solid', 'accent': 'accent', 'accent-soft': 'accent-soft',
}
const outer = window.parent.document.documentElement
function followTheme() {
  const theme = window.parent.getComputedStyle(outer)
  for (const [own, name] of Object.entries(COLOURS)) document.documentElement.style.setProperty(`--${own}`, theme.getPropertyValue(`--${name}`))
  document.documentElement.style.colorScheme = theme.colorScheme
}
if (window.parent !== window) {
  followTheme()
  new MutationObserver(followTheme).observe(outer, { attributes: true, attributeFilter: ['data-theme'] })
}
await import('../../../../../code2video/web/app.js')
