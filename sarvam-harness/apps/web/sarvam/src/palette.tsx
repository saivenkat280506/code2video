/** ⌘K: jump to any page or chat, search what was said in chats, and run common actions. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Harness } from './harness.ts'
import { Icon } from './icons.tsx'

export interface Entry { id: string; label: string; hint: string; icon: string; run(): void; keywords?: string }

export function Palette({ harness, entries, onClose }: { harness: Harness; entries: readonly Entry[]; onClose(): void }) {
  const [query, setQuery] = useState('')
  const [pick, setPick] = useState(0)
  const [found, setFound] = useState<Entry[]>([])
  const [searching, setSearching] = useState(false)
  const [note, setNote] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { input.current?.focus() }, [])

  // Message content search runs on the Host index after a short pause in typing.
  useEffect(() => {
    const text = query.trim()
    setFound([]); setNote('')
    if (text.length < 3) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        const result = await harness.sessions.search(text, abort.signal)
        if (abort.signal.aborted) return
        if (!result.ok) { setNote(/disabled/.test(result.error.message) ? 'Searching inside messages is turned off in Sarvam Harness. Chat titles still match.' : `Message search failed: ${result.error.message}`); return }
        setNote(result.value.items.length === 0 ? 'No messages contain that text.' : '')
        const list = harness.sessions.list.getSnapshot()
        const archived = new Set(harness.workspaces.list.getSnapshot().archivedSessionIds)
        setFound(result.value.items.filter((item: any) => !archived.has(item.sessionId)).slice(0, 8).map((item: any) => ({
          id: `search-${item.sessionId}`, icon: 'search', label: list.byId[item.sessionId]?.displayTitle ?? 'Chat',
          hint: item.snippet.replace(/\s+/g, ' ').slice(0, 120), run: () => { window.location.hash = `/chat/${encodeURIComponent(item.sessionId)}` },
        })))
      } catch { /* search is best effort; titles still match */ } finally { if (!abort.signal.aborted) setSearching(false) }
    }, 250)
    return () => { abort.abort(); clearTimeout(timer) }
  }, [query, harness])

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase()
    const local = text ? entries.filter(entry => `${entry.label} ${entry.hint} ${entry.keywords ?? ''}`.toLowerCase().includes(text)) : entries.slice(0, 12)
    const seen = new Set(local.map(entry => entry.id.replace(/^chat-/, '')))
    return [...local.slice(0, 20), ...found.filter(entry => !seen.has(entry.id.replace(/^search-/, '')))]
  }, [entries, query, found])
  useEffect(() => setPick(0), [query])

  const go = (entry: Entry | undefined) => { if (!entry) return; onClose(); entry.run() }
  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Search and commands" onMouseDown={event => event.stopPropagation()}>
        <label className="palette-input"><Icon name="search" />
          <input ref={input} placeholder="Search pages, chats and messages…" aria-label="Search" value={query} onChange={event => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') onClose()
              else if (event.key === 'ArrowDown') { event.preventDefault(); setPick(Math.min(pick + 1, shown.length - 1)) }
              else if (event.key === 'ArrowUp') { event.preventDefault(); setPick(Math.max(pick - 1, 0)) }
              else if (event.key === 'Enter') { event.preventDefault(); go(shown[pick]) }
            }} />
          <kbd>esc</kbd>
        </label>
        <div className="palette-list" role="listbox">
          {shown.map((entry, index) => (
            <button key={entry.id} role="option" aria-selected={index === pick} onMouseEnter={() => setPick(index)} onClick={() => go(entry)}>
              <Icon name={entry.icon} /><span className="palette-text"><strong>{entry.label}</strong><small>{entry.hint}</small></span>
            </button>
          ))}
          {shown.length === 0 && <p className="status">{searching ? 'Searching messages…' : 'Nothing matches.'}</p>}
          {searching && shown.length > 0 && <p className="status">Searching messages…</p>}
          {!searching && note && <p className="status">{note}</p>}
        </div>
      </div>
    </div>
  )
}
