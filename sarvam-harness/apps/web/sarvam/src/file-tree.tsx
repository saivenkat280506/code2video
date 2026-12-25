/** The Files tab: a lazily loaded tree of the chat's folder, name search; a file opens in the panel's viewer. */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { call, messageOf, useLoad, type Harness } from './harness.ts'
import { Icon } from './icons.tsx'
import { Status } from './ui.tsx'
import { openFile } from './viewer-store.ts'

interface Entry { name: string; type: 'file' | 'directory' | 'other' }
interface Folder { entries?: Entry[]; truncated?: boolean; error?: string; loading: boolean }
type Row =
  | { kind: 'entry'; path: string; parent: string; level: number; entry: Entry }
  | { kind: 'note'; path: string; level: number; text: string; error?: boolean }

const ALWAYS_HIDDEN = new Set(['.git', '.DS_Store'])
/** The tree's root folder is the empty path. */
const ROOT = ''

/** Folder listings by path, and the open folders; `reload` refreshes the root and every open folder. */
function useTree(harness: Harness, sessionId: string) {
  const [folders, setFolders] = useState<Record<string, Folder>>({})
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const generations = useRef(new Map<string, number>())
  const load = useCallback(async (path: string) => {
    const mine = (generations.current.get(path) ?? 0) + 1
    generations.current.set(path, mine)
    const put = (next: (previous?: Folder) => Folder) => {
      if (generations.current.get(path) === mine) setFolders(all => ({ ...all, [path]: next(all[path]) }))
    }
    put(previous => ({ ...previous, loading: true, error: undefined }))
    try {
      const listing = await call<any>(harness.remote.workspaceFiles.list(sessionId, path || '.'))
      put(() => ({ entries: listing.entries, truncated: listing.truncated, loading: false }))
    } catch (error) { put(() => ({ error: messageOf(error), loading: false })) }
  }, [harness, sessionId])
  const toggle = (path: string, open: boolean) => {
    setExpanded((previous) => { const next = new Set(previous); if (open) next.add(path); else next.delete(path); return next })
    if (open) void load(path)
  }
  const openPaths = useRef(expanded)
  openPaths.current = expanded
  const reload = useCallback(() => { for (const path of [ROOT, ...openPaths.current]) void load(path) }, [load])
  return { folders, expanded, toggle, reload }
}

function rowsOf(folders: Record<string, Folder>, expanded: ReadonlySet<string>, hidden: boolean, parent = ROOT, level = 1): Row[] {
  const folder = folders[parent]
  const note = (text: string, error?: boolean): Row => ({ kind: 'note', path: `${parent}\0${text}`, level, text, error })
  if (!folder?.entries) return folder?.error ? [note(folder.error, true)] : [note('Loading…')]
  const shown = folder.entries
    .filter(entry => !ALWAYS_HIDDEN.has(entry.name) && (hidden || !entry.name.startsWith('.')))
    .sort((a, b) => Number(b.type === 'directory') - Number(a.type === 'directory') || a.name.localeCompare(b.name))
  const rows = shown.flatMap((entry): Row[] => {
    const path = parent ? `${parent}/${entry.name}` : entry.name
    const row: Row = { kind: 'entry', path, parent, level, entry }
    return entry.type === 'directory' && expanded.has(path) ? [row, ...rowsOf(folders, expanded, hidden, path, level + 1)] : [row]
  })
  if (shown.length === 0) rows.push(note('Empty folder'))
  if (folder.truncated) rows.push(note('More items are not listed.'))
  return rows
}

/** @param changeKey Changes whenever the agent logs new file changes, which refreshes the open folders. */
export function FileTree({ harness, sessionId, changeKey }: { harness: Harness; sessionId: string; changeKey: number | undefined }) {
  const { folders, expanded, toggle, reload } = useTree(harness, sessionId)
  const [query, setQuery] = useState('')
  const [hidden, setHidden] = useState(false)
  const [active, setActive] = useState<string>()
  const tree = useRef<HTMLDivElement>(null)
  useEffect(() => { reload() }, [reload, changeKey])
  const search = useLoad<any>(() => query.trim()
    ? call(harness.remote.workspaceFiles.search(sessionId, {
      query: query.trim(), excludedPaths: [], includeHidden: hidden, respectGitignore: true }))
    : Promise.resolve(undefined), [sessionId, query, hidden])
  const rows = rowsOf(folders, expanded, hidden)
  const entries = rows.filter(row => row.kind === 'entry')
  const current = entries.some(row => row.path === active) ? active : entries[0]?.path
  const focus = (index: number) => {
    const row = entries[index]
    if (!row) return
    setActive(row.path)
    tree.current?.querySelectorAll<HTMLElement>('[role="treeitem"]')[index]?.focus()
  }
  const keys = (event: KeyboardEvent, index: number) => {
    const row = entries[index]!
    const folder = row.entry.type === 'directory'
    const open = folder && expanded.has(row.path)
    if (event.key === 'ArrowDown') focus(index + 1)
    else if (event.key === 'ArrowUp') focus(index - 1)
    else if (event.key === 'Home') focus(0)
    else if (event.key === 'End') focus(entries.length - 1)
    else if (event.key === 'ArrowRight') {
      if (folder && !open) toggle(row.path, true)
      else if (open && entries[index + 1]?.parent === row.path) focus(index + 1)
    } else if (event.key === 'ArrowLeft') {
      if (open) toggle(row.path, false)
      else focus(entries.findIndex(item => item.path === row.parent))
    } else return
    event.preventDefault()
  }
  /** Show a folder found by search: open it and every folder above it. */
  const reveal = (path: string) => {
    const parts = path.split('/')
    parts.forEach((_, index) => toggle(parts.slice(0, index + 1).join('/'), true))
    setActive(path); setQuery('')
  }
  const searching = query.trim() !== ''
  const matches: any[] = search.loading || search.error ? [] : (search.data?.matches ?? []).filter((match: any) => !match.path.split('/').some((part: string) => ALWAYS_HIDDEN.has(part)))
  const rootError = folders[ROOT]?.error
  return (
    <div className="files">
      <div className="pane-bar">
        <input className="field" placeholder="Search files by name" aria-label="Search files" value={query} onChange={event => setQuery(event.target.value)} />
        <button className="button" onClick={() => { reload(); if (searching) void search.reload() }}>Reload</button>
      </div>
      <label className="tree-hidden"><input type="checkbox" checked={hidden} onChange={event => setHidden(event.target.checked)} /> Show hidden files</label>
      {rootError ? (
        <div className="panel-notice" role="alert">
          <p>This chat's folder could not be opened. It may have been moved or deleted.</p>
          <small>{rootError}</small>
          <button className="button primary" onClick={() => { window.location.hash = '#/' }}>Start a new chat</button>
        </div>
      ) : searching ? <>
        {/* While searching, never fall back to the tree: it would read as the result. */}
        <Status loading={search.loading} error={search.error} empty={!search.loading && matches.length === 0 && 'No file matches.'} />
        {matches.map(match => (
          <button key={match.path} className="entry" onClick={() => match.type === 'directory' ? reveal(match.path) : openFile(match.path)}>
            <Icon name={match.type === 'directory' ? 'folder' : 'file'} /> {match.path}
          </button>
        ))}
      </> : (
        <div className="tree" role="tree" aria-label="Files" ref={tree}>
          {rows.map((row) => {
            const indent = { paddingLeft: 12 + (row.level - 1) * 16 }
            if (row.kind === 'note') return <p key={row.path} className={`status tree-note${row.error ? ' error' : ''}`} role={row.error ? 'alert' : undefined} style={indent}>{row.text}</p>
            const folder = row.entry.type === 'directory'
            const index = entries.indexOf(row)
            return (
              <button key={row.path} type="button" role="treeitem" className="entry tree-item" style={indent} aria-level={row.level}
                aria-expanded={folder ? expanded.has(row.path) : undefined} tabIndex={row.path === current ? 0 : -1}
                onFocus={() => setActive(row.path)} onKeyDown={event => keys(event, index)}
                onClick={() => { setActive(row.path); if (folder) toggle(row.path, !expanded.has(row.path)); else openFile(row.path) }}>
                <span className="tree-chevron">{folder && <Icon name="chevron" size={12} />}</span>
                <Icon name={folder ? 'folder' : 'file'} /><span>{row.entry.name}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
