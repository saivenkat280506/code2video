import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { messageOf } from './harness.ts'
import { Icon } from './icons.tsx'
import { isDevServerUrl } from './browser-url.ts'
import { fileOfHref, looksLikeFile, openFile, openUrl } from './viewer-store.ts'

// The sanitizer drops `file:` and drive-letter addresses; links keep them because a click opens them in the panel.
DOMPurify.addHook('uponSanitizeAttribute', (node, data) => {
  if (node.tagName === 'A' && data.attrName === 'href' && /^(file:|[a-z]:[\\/])/i.test(data.attrValue)) data.forceKeepAttr = true
})
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'CODE' && node.parentElement?.tagName !== 'PRE' && (looksLikeFile(node.textContent ?? '') || isDevServerUrl(node.textContent ?? ''))) node.classList.add('file-ref')
  if (node.tagName === 'A') { node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noreferrer noopener') }
})

/** @param base The file this text came from, which its relative links start at. */
export function Markdown({ text, base }: { text: string; base?: string }) {
  // Remote images are dropped so a reply cannot make the page call out to an arbitrary address.
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }) as string, { FORBID_TAGS: ['img', 'style', 'form', 'input'] }), [text])
  const open = (event: MouseEvent) => {
    const target = event.target as Element
    const link = target.closest('a')
    const code = link ? null : target.closest('code.file-ref')
    // A plain click on a web address opens it in the Browser tab; modified clicks keep their usual meaning.
    const address = link?.getAttribute('href') ?? (isDevServerUrl(code?.textContent ?? '') ? code!.textContent! : '')
    if (/^https?:\/\//i.test(address)) {
      if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) && openUrl(address)) event.preventDefault()
      return
    }
    const path = link ? fileOfHref(link.getAttribute('href') ?? '', base)
      : code ? fileOfHref(encodeURIComponent(code.textContent ?? ''), base) : undefined
    if (path === undefined) return
    event.preventDefault()
    openFile(path)
  }
  return <div className="markdown" onClick={open} onAuxClick={(event) => { if (fileOfHref((event.target as Element).closest('a')?.getAttribute('href') ?? '') !== undefined) event.preventDefault() }} dangerouslySetInnerHTML={{ __html: html }} />
}

/** Page chrome: a quiet title bar with actions, then a centred column. */
export function Page({ title, actions, heading, lead, wide, children }: {
  title: string
  actions?: ReactNode
  heading?: string
  lead?: ReactNode
  wide?: boolean
  children: ReactNode
}) {
  return (
    <section className="page">
      <header className="bar"><span className="bar-title">{title}</span><div className="bar-actions">{actions}</div></header>
      <div className="page-body">
        <div className={`page-column${wide ? ' wide' : ''}`}>
          {heading && <h1 className="heading">{heading}</h1>}
          {lead && <p className="lead">{lead}</p>}
          {children}
        </div>
      </div>
    </section>
  )
}

export function Status({ loading, error, empty }: { loading?: boolean; error?: string; empty?: string | false }) {
  if (error) return <p className="status error" role="alert">{error}</p>
  if (loading) return <p className="status">Loading…</p>
  return empty ? <p className="status">{empty}</p> : null
}

/** A centred empty state with an action. */
export function Empty({ icon, title, text, children }: { icon: string; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-art"><Icon name={icon} size={28} /></span>
      <h2>{title}</h2>
      <p>{text}</p>
      {children && <div className="empty-actions">{children}</div>}
    </div>
  )
}

/** Run one backend write, keeping the failure next to the control that caused it. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError(undefined)
    try { await action(); return true } catch (cause) { setError(messageOf(cause)); return false } finally { setBusy(false) }
  }
  return { busy, error, run, setError }
}

export function Toggle({ checked, disabled, label, onChange }: {
  checked: boolean
  disabled?: boolean
  label: string
  onChange(value: boolean): void
}) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="toggle" onClick={() => onChange(!checked)}><i /></button>
}

/** Pill tabs used across list pages. */
export function Tabs<T extends string>({ value, options, onChange, label }: {
  value: T
  options: readonly (readonly [NoInfer<T>, string])[]
  onChange(value: T): void
  label: string
}) {
  return (
    <div className="pills" role="tablist" aria-label={label}>
      {options.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}>{name}</button>)}
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange(value: string): void; placeholder: string }) {
  return (
    <label className="search">
      <Icon name="search" />
      <input type="search" placeholder={placeholder} aria-label={placeholder} value={value} onChange={event => onChange(event.target.value)} />
    </label>
  )
}

/** A soft round avatar coloured from its name. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const hues = [22, 38, 230, 260, 160, 340]
  const hue = hues[hash % hues.length]
  return (
    <span className="avatar" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.42, background: `radial-gradient(circle at 30% 30%, hsl(${hue} 90% 72%), hsl(${hue} 75% 52%))` }}>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  )
}

/** Plain words for package names such as "@scope/dsh-tool-thing". */
export function prettyName(name: string): string {
  const base = name.replace(/^@[^/]+\//, '').replace(/^dsh-/, '').replace(/-(bundle|plugin)$/, '')
  return base.split(/[-_]/).filter(Boolean).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}
