/**
 * The work panel's Browser tab. Desktop reuses the Sidebar browser's isolated webview guests, whose policy the
 * main process enforces (apps/desktop/src/browser-guests.ts); a web page can only offer a sandboxed iframe.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import type { DesktopBrowserBridge } from '../../../../packages/client/ui-sidebar-browser/src/types.ts'
import { createElectronPage } from '../../../../packages/client/ui-sidebar-browser/src/client/electron/pages.ts'
import { browserWorkspace } from '../../../../packages/client/ui-sidebar-browser/src/client/electron/workspace.ts'
import type { BrowserPage } from '../../../../packages/client/ui-sidebar-browser/src/client/browser/BrowserPage.ts'
import type { BrowserTarget } from '../../../../packages/client/ui-sidebar-browser/src/client/browser/url.ts'
import type { Harness } from './harness.ts'
import { Icon } from './icons.tsx'
import { parseAddress } from './browser-url.ts'
import { clearUrlRequest, useUrlRequest } from './viewer-store.ts'
import './browser-pane.css'

/** No top navigation, downloads or modals; popups stay sandboxed. */
const SANDBOX = 'allow-scripts allow-forms allow-same-origin allow-popups'
const REFUSED: Record<string, string> = {
  invalid: 'That is not a web address.',
  protocol: 'Only http and https addresses can be opened.',
  credentials: 'Addresses with a user name or password are not opened.',
  'application-origin': 'Sarvam Harness cannot be opened inside itself.',
}
/** Each chat's last address, restored when its panel is opened again. */
const lastUrl = new Map<string, string>()

interface View {
  url: string | undefined
  canGoBack: boolean
  canGoForward: boolean
  load(target: BrowserTarget): void
  back(): void
  forward(): void
  reload(): void
}

/** The address bar over either kind of page. */
function Bar({ view, sessionId, loading }: { view: View; sessionId: string; loading?: boolean }) {
  const [draft, setDraft] = useState<string>()
  const [refused, setRefused] = useState<string>()
  const request = useUrlRequest()
  const open = (input: string) => {
    const parsed = parseAddress(input, window.location.origin)
    setRefused(parsed.ok || parsed.reason === 'empty' ? undefined : REFUSED[parsed.reason])
    if (!parsed.ok) return
    setDraft(undefined)
    view.load(parsed.target)
  }
  useEffect(() => {
    if (request) { open(request.url); clearUrlRequest() }
    else { const last = lastUrl.get(sessionId); if (last) open(last) }
  }, [])
  const seen = useRef(request?.nonce)
  useEffect(() => {
    if (!request || request.nonce === seen.current) return
    seen.current = request.nonce
    open(request.url)
    clearUrlRequest()
  }, [request?.nonce])
  useEffect(() => { if (view.url) lastUrl.set(sessionId, view.url) }, [view.url])
  const submit = (event: FormEvent) => { event.preventDefault(); open(draft ?? view.url ?? '') }
  return (
    <>
      <form className="browser-bar" onSubmit={submit} aria-busy={loading}>
        <button type="button" className="icon-button" aria-label="Back" title="Back" disabled={!view.canGoBack} onClick={view.back}><Icon name="back" /></button>
        <button type="button" className="icon-button" aria-label="Forward" title="Forward" disabled={!view.canGoForward} onClick={view.forward}><Icon name="forward" /></button>
        <button type="button" className="icon-button" aria-label="Reload" title="Reload" disabled={!view.url} onClick={view.reload}><Icon name="reload" /></button>
        <input className="field" aria-label="Address" placeholder="Enter a URL, e.g. localhost:3000" spellCheck={false} value={draft ?? view.url ?? ''} onChange={event => setDraft(event.target.value)} onFocus={event => event.target.select()} />
        <button type="button" className="icon-button" aria-label="Open in your browser" title="Open in your browser" disabled={!view.url} onClick={() => { window.open(view.url, '_blank', 'noopener,noreferrer') }}><Icon name="external" /></button>
      </form>
      {refused && <p className="status error" role="alert">{refused}</p>}
    </>
  )
}

function DesktopBrowser({ bridge, harness, sessionId }: { bridge: DesktopBrowserBridge; harness: Harness; sessionId: string }) {
  const viewport = `sarvam-browser-${useId()}`
  const [page, setPage] = useState<BrowserPage>()
  useEffect(() => {
    const created: BrowserPage = createElectronPage({
      initial: undefined,
      persist: () => {},
      // A guest's popup never opens a window; it navigates this pane instead.
      openRequested: (url) => {
        const parsed = parseAddress(url, window.location.origin)
        if (parsed.ok) created.frame.loadUrl(parsed.target)
      },
    }, bridge, signal => browserWorkspace(harness.workspaces.list, sessionId, signal))
    created.presentation.mount(viewport)
    setPage(created)
    return () => { void created.frame.dispose() }
  }, [])
  return (
    <>
      {page && <DesktopBar page={page} sessionId={sessionId} />}
      <div className="browser-view" id={viewport} />
    </>
  )
}

function DesktopBar({ page: { frame }, sessionId }: { page: BrowserPage; sessionId: string }) {
  const state = useSyncExternalStore(listener => frame.subscribe(listener), () => frame.getSnapshot())
  return (
    <>
      <Bar sessionId={sessionId} loading={state.loading} view={{
        url: state.target?.url, canGoBack: state.canGoBack, canGoForward: state.canGoForward,
        load: target => frame.loadUrl(target), back: () => frame.goBack(), forward: () => frame.goForward(), reload: () => frame.reload(),
      }} />
      {state.loading && <p className="status" role="status">Loading…</p>}
      {state.error && <p className="status error" role="alert">The page could not be loaded. {state.error.description}</p>}
    </>
  )
}

function WebBrowser({ sessionId }: { sessionId: string }) {
  // Only addresses entered or clicked here are known; a cross-origin frame cannot report where it went.
  const [history, setHistory] = useState<{ entries: string[]; index: number; revision: number }>({ entries: [], index: -1, revision: 0 })
  const [blocked, setBlocked] = useState(false)
  const url = history.entries[history.index]
  const move = (index: number) => { setBlocked(false); setHistory(now => ({ ...now, index, revision: now.revision + 1 })) }
  const load = (target: BrowserTarget) => {
    setBlocked(false)
    setHistory((now) => {
      const entries = now.entries[now.index] === target.url ? now.entries : [...now.entries.slice(0, now.index + 1), target.url]
      return { entries, index: entries === now.entries ? now.index : entries.length - 1, revision: now.revision + 1 }
    })
  }
  return (
    <>
      <Bar sessionId={sessionId} view={{
        url, canGoBack: history.index > 0, canGoForward: history.index < history.entries.length - 1,
        load, back: () => move(history.index - 1), forward: () => move(history.index + 1), reload: () => move(history.index),
      }} />
      {url && <p className="browser-note">Some sites refuse to be embedded and stay blank. <a href={url} target="_blank" rel="noreferrer noopener">Open in a new tab</a></p>}
      {blocked && <p className="status error" role="alert">{REFUSED['application-origin']}</p>}
      <div className="browser-view">
        {url && !blocked && <iframe key={history.revision} src={url} title="Web page" sandbox={SANDBOX} referrerPolicy="no-referrer" onLoad={(event) => {
          // Readable means the page redirected to the harness's own origin: remove it.
          try {
            const href = event.currentTarget.contentWindow?.location.href
            if (href && href !== 'about:blank') setBlocked(true)
          } catch { /* Cross-origin, as expected. */ }
        }} />}
      </div>
    </>
  )
}

export function BrowserPane({ harness, sessionId }: { harness: Harness; sessionId: string }) {
  const bridge = (window as { dshDesktop?: { browser?: DesktopBrowserBridge } }).dshDesktop?.browser
  return (
    <div className="browser-pane">
      {bridge ? <DesktopBrowser bridge={bridge} harness={harness} sessionId={sessionId} /> : <WebBrowser sessionId={sessionId} />}
    </div>
  )
}
