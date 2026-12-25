/** Which addresses the Browser tab may show: the Sidebar browser's HTTP(S) allowlist, plus dev-server defaults. */
import { parseBrowserAddress, type BrowserAddressResult } from '../../../../packages/client/ui-sidebar-browser/src/client/browser/url.ts'

const BARE_LOCAL = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?([/?#]|$)/i
const isLoopback = (host: string) => /^(([^.]+\.)*localhost\.?|127(\.\d+){3}|0\.0\.0\.0|\[::1?\]|\[::ffff:7f[\da-f:]*\])$/i.test(host)
const port = (url: URL) => url.port || (url.protocol === 'https:' ? '443' : '80')

/** Whether text is the URL of a server on this computer, as dev servers print it. */
export const isDevServerUrl = (text: string) => /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?([/?#]\S*)?$/i.test(text)

/**
 * @param input - address-bar text or a clicked link; a bare local address means http.
 * @param appOrigin - this page's origin, never embedded under any of its loopback names.
 */
export function parseAddress(input: string, appOrigin: string): BrowserAddressResult {
  const trimmed = input.trim()
  // 0.0.0.0 is where a server listens, not an address to visit.
  const candidate = (BARE_LOCAL.test(trimmed) ? `http://${trimmed}` : trimmed).replace(/^(https?:\/\/)0\.0\.0\.0(?=[:/?#]|$)/i, '$1localhost')
  const result = parseBrowserAddress(candidate, appOrigin)
  if (!result.ok || !/^https?:/i.test(appOrigin)) return result
  const app = new URL(appOrigin)
  const target = new URL(result.target.url)
  const sameHost = target.hostname === app.hostname || (isLoopback(target.hostname) && isLoopback(app.hostname))
  return sameHost && port(target) === port(app) ? { ok: false, reason: 'application-origin' } : result
}
