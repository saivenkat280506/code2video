/** Choosing folders: the computer's own folder window, an in-app browser when the Host serves one, or a typed path. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { call, messageOf, type Harness } from './harness.ts'
import { Status, useAction } from './ui.tsx'
import { Icon } from './icons.tsx'
import './picker.css'

/**
 * Add folders to the workspace list. `view` holds the waiting note, errors, typed-path form and browser dialog.
 * @param harness - backend seam.
 * @param onAdded - receives the workspace of the chosen folder.
 */
export function useFolderPicker(harness: Harness, onAdded?: (workspaceId: string) => void) {
  const action = useAction()
  const [waiting, setWaiting] = useState(false)
  const [browsing, setBrowsing] = useState(false)
  const [path, setPath] = useState<string>()
  // Counts successful picks, so a folder restored on disk is checked again.
  const [picks, setPicks] = useState(0)
  const running = useRef(false)
  const opener = useRef<Element | null>(null)
  const add = async (folder: string) => {
    const created = await harness.workspaces.create({ path: folder })
    onAdded?.(created.workspaceId)
    setPicks(count => count + 1)
  }
  const choose = () => {
    if (running.current) return
    running.current = true
    opener.current = document.activeElement
    setPath(undefined); setWaiting(true)
    void action.run(async () => {
      try {
        // Read the result directly: `call` would drop the error code.
        const result = await harness.remote.directoryPicker.pick()
        if (!result.ok) {
          if (result.error.code !== 'directory-picker/unavailable') throw new Error(result.error.message)
          setBrowsing(true)
        } else if (result.value !== null) await add(result.value)
      } finally { running.current = false; setWaiting(false) }
    })
  }
  const view: ReactNode = (
    <>
      {waiting && <p className="status" role="status">Choose a folder in the window that opened on this computer…</p>}
      {path !== undefined && (
        <form className="inline-form" onSubmit={(event) => {
          event.preventDefault()
          void action.run(async () => { await add(path.trim()); setPath(undefined) })
        }}>
          <input className="field" autoFocus placeholder="/absolute/path/to/folder" aria-label="Folder path" value={path} onChange={event => setPath(event.target.value)} />
          <button className="button primary" disabled={!path.trim() || action.busy}>Add folder</button>
          <button type="button" className="button" onClick={() => setPath(undefined)}>Cancel</button>
        </form>
      )}
      <Status error={action.error} />
      {browsing && <FolderBrowser harness={harness} opener={opener.current} onCancel={() => setBrowsing(false)}
        onOpen={(folder) => { setBrowsing(false); void action.run(() => add(folder)) }} />}
    </>
  )
  return { choose, enterPath: () => { action.setError(undefined); setPath('') }, waiting, picks, view }
}

interface Entry { name: string; path: string; hidden: boolean }
interface Listing { path: string; home: string; crumbs: Entry[]; entries: Entry[]; truncated: boolean }

/** The in-app folder browser. Every path comes from the Host; none is built here. */
function FolderBrowser({ harness, opener, onOpen, onCancel }: {
  harness: Harness
  opener: Element | null
  onOpen(path: string): void
  onCancel(): void
}) {
  const [listing, setListing] = useState<Listing>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string>()
  const [hidden, setHidden] = useState(false)
  const [name, setName] = useState<string>()
  const dialog = useRef<HTMLDialogElement>(null)
  const generation = useRef(0)
  const go = async (path?: string) => {
    const mine = ++generation.current
    setLoading(true); setError(undefined)
    try {
      const next = await call<Listing>(harness.remote.directoryPicker.list(path))
      if (mine === generation.current) { setListing(next); setName(undefined) }
    } catch (cause) { if (mine === generation.current) setError(messageOf(cause)) }
    if (mine === generation.current) setLoading(false)
  }
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    void go()
    return () => { node.close(); if (opener instanceof HTMLElement && opener.isConnected) opener.focus() }
  }, [])
  // A clicked row disappears with its level, so focus is brought back into the dialog.
  useEffect(() => { if (!dialog.current?.contains(document.activeElement)) dialog.current?.focus() }, [listing])
  const create = async () => {
    setError(undefined)
    try { await go(await call<string>(harness.remote.directoryPicker.createDirectory(listing!.path, name!.trim()))) }
    catch (cause) { setError(messageOf(cause)) }
  }
  const entries = listing?.entries.filter(entry => hidden || !entry.hidden) ?? []
  return (
    <dialog ref={dialog} className="folder-dialog" role="dialog" aria-modal="true" aria-label="Choose folder" tabIndex={-1}
      onCancel={(event) => { event.preventDefault(); onCancel() }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel() } }}>
      <header>
        <strong>Choose folder</strong>
        <button type="button" className="button" disabled={loading} onClick={() => void go(listing?.home)}>Home</button>
      </header>
      <nav className="folder-crumbs" aria-label="Folder path">
        {listing?.crumbs.map(crumb => <button key={crumb.path} type="button" className="link-button" aria-current={crumb.path === listing.path ? 'location' : undefined} onClick={() => void go(crumb.path)}>{crumb.name}</button>)}
      </nav>
      <div className="folder-list" aria-busy={loading}>
        {entries.map(entry => <button key={entry.path} type="button" onClick={() => void go(entry.path)}><Icon name="folder" size={14} /> <span>{entry.name}</span></button>)}
        <Status loading={loading} empty={listing && entries.length === 0 && 'No folders here.'} />
      </div>
      {listing?.truncated && <p className="status">This folder has too many entries to show them all. Use “Enter a path…” for one that is missing.</p>}
      <Status error={error} />
      {name !== undefined && (
        <form className="inline-form" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void create() }}>
          <input className="field" autoFocus placeholder="Folder name" aria-label="New folder name" value={name} onChange={event => setName(event.target.value)} />
          <button className="button" disabled={!name.trim() || loading}>Create</button>
        </form>
      )}
      <label className="folder-hidden"><input type="checkbox" checked={hidden} onChange={event => setHidden(event.target.checked)} /> Show hidden folders</label>
      <footer>
        <button type="button" className="button" disabled={!listing || loading} onClick={() => setName('')}>New folder</button>
        <span className="grow" />
        <button type="button" className="button" onClick={onCancel}>Cancel</button>
        <button type="button" className="button primary" disabled={!listing || loading} onClick={() => onOpen(listing!.path)}>Open this folder</button>
      </footer>
    </dialog>
  )
}

/**
 * Whether a registered folder is gone from disk, checked when the path is first shown or changes and when `recheck` does.
 * Creating a Workspace over a registered path changes nothing, and is refused when the directory no longer exists.
 */
export function useMissingFolder(harness: Harness, path: string | undefined, recheck = 0): boolean {
  const [missing, setMissing] = useState<string>()
  useEffect(() => {
    if (path === undefined) return
    let live = true
    harness.workspaces.create({ path }).then(
      () => { if (live) setMissing(undefined) },
      (error: any) => { if (live && error?.rpcError?.code === 'workspace/invalid-path') setMissing(path) },
    )
    return () => { live = false }
  }, [harness, path, recheck])
  return path !== undefined && missing === path
}

export function MissingFolder({ path, children }: { path: string; children: ReactNode }) {
  return (
    <div className="missing-folder" role="alert">
      <p className="status error">This folder no longer exists: {path}</p>
      {children}
    </div>
  )
}
