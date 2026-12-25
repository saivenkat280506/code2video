/** Which file the work panel is showing: one module store, so any part of a chat can open a file. */
import { useSyncExternalStore } from 'react'
import { parseAddress } from './browser-url.ts'

let opened: string | undefined
const listeners = new Set<() => void>()
const emit = () => { for (const listener of listeners) listener() }
const set = (path: string | undefined) => { opened = path; emit() }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

export const openFile = (path: string) => set(path)
export const closeFile = () => set(undefined)
export const useOpenedFile = () => useSyncExternalStore(subscribe, () => opened)

/** A web address waiting for the Browser tab; the nonce makes a repeated click navigate again. */
export interface BrowserRequest { url: string; nonce: number }
let requested: BrowserRequest | undefined
let nonce = 0

/** Ask the work panel to show a web page. False when the address may not be embedded. */
export function openUrl(url: string): boolean {
  const parsed = parseAddress(url, window.location.origin)
  if (!parsed.ok) return false
  requested = { url: parsed.target.url, nonce: ++nonce }
  opened = undefined
  emit()
  return true
}
export const clearUrlRequest = () => { if (requested === undefined) return; requested = undefined; emit() }
export const useUrlRequest = () => useSyncExternalStore(subscribe, () => requested)

/** Join a relative path to a folder; absolute paths are kept. The Host does the real resolution. */
export function inFolder(folder: string, path: string): string {
  if (!folder || /^(\/|\\|~|[a-z]:)/i.test(path)) return path
  return `${folder.replace(/[/\\]+$/, '')}/${path.replace(/^\.\//, '')}`
}

/** The local file a link's `href` names, or undefined for web addresses and in-page anchors. */
export function fileOfHref(href: string, base?: string): string | undefined {
  if (!href || href.startsWith('#') || href.startsWith('//')) return undefined
  // A one-letter scheme is a Windows drive.
  if (/^[a-z][a-z\d+.-]+:/i.test(href) && !/^file:/i.test(href)) return undefined
  let path = href.replace(/^file:\/\/(localhost)?/i, '').replace(/[?#].*$/, '')
  try { path = decodeURIComponent(path) } catch { /* A literal % stays as written. */ }
  // Line suffixes such as "app.ts:12" are not part of the name.
  path = path.replace(/^\/([a-z]:)/i, '$1').replace(/(:\d+)+$/, '')
  return path ? inFolder(base?.replace(/[^/\\]*$/, '') ?? '', path) : undefined
}

const NAMED = /\.(png|jpe?g|gif|webp|svg|bmp|avif|mp4|m4v|mov|webm|ogv|mp3|wav|m4a|aac|ogg|flac|pdf|md|txt|csv|docx?|xlsx?|pptx?|zip)$/i
const CODE = /\.(tsx?|jsx?|mjs|cjs|json|ya?ml|toml|py|rs|go|java|kt|swift|c|cc|cpp|h|hpp|rb|php|sh|css|scss|html|sql|xml|ini|lock|log)$/i

/** Whether inline code reads as a file path: a known document or media name, or a code file with a folder. */
export const looksLikeFile = (text: string) => text.length < 300 && !/[\n*?<>|"]|:\/\//.test(text)
  && (NAMED.test(text) || (CODE.test(text) && /[/\\]/.test(text) && !/\s/.test(text)))
