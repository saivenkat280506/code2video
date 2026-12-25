/** Right-hand work panel: the Session's changes, a live terminal, its files, its context and computer access. */
import { useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { useLoad, useSource, type Harness } from './harness.ts'
import { Icon } from './icons.tsx'
import { Status } from './ui.tsx'
import { FileTree } from './file-tree.tsx'
import { ContextPane } from './context-panel.tsx'
import { ComputerPane } from './computer-access.tsx'
import { ActivityPane } from './activity.tsx'
import { FileViewer } from './file-viewer.tsx'
import { BrowserPane } from './browser-pane.tsx'
import { closeFile, inFolder, openFile } from './viewer-store.ts'
import './panel.css'

/** The terminal view reports these issues as codes. */
const TERMINAL_ISSUES: Record<string, string> = {
  missingTerminal: 'This terminal has ended. Open a new shell.',
  inputFull: 'Too much input is waiting. Try again in a moment.',
  attachmentEnded: 'The connection to this terminal ended. Retry or open a new shell.',
  invalidOutput: 'The terminal sent output that could not be shown. Open a new shell.',
  terminalLimit: 'Too many terminals are open. Close one first.',
}

function TerminalPane({ harness, sessionId }: { harness: Harness; sessionId: string }) {
  const [attempt, setAttempt] = useState(0)
  const contentId = `sarvam-main-${sessionId}-${attempt}`
  const view = harness.terminals.view(sessionId, contentId, contentId)
  const state = useSource<any>(view.state)
  const host = useRef<HTMLDivElement>(null)
  const newShell = () => { harness.terminals.close(sessionId, contentId, contentId); setAttempt(attempt + 1) }
  // A shell does not survive a Host restart; a vanished one is replaced once without asking.
  const replaced = useRef(false)
  useEffect(() => {
    if (state.error !== 'missingTerminal' || replaced.current) return
    replaced.current = true
    newShell()
  }, [state.error])

  useEffect(() => {
    const styles = getComputedStyle(document.documentElement)
    const terminal = new Terminal({
      fontSize: 12, fontFamily: styles.getPropertyValue('--mono'), cursorBlink: true,
      theme: { background: '#17161a', foreground: '#e9e6e1', cursor: '#f08a4b' },
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(host.current!)
    let rendered = 0
    const draw = () => {
      const { render, writable, info } = view.state.getSnapshot()
      if (render && render.revision !== rendered) {
        rendered = render.revision
        const { frame, revision } = render
        if (frame.type === 'snapshot') { terminal.reset(); terminal.resize(frame.info.cols, frame.info.rows) }
        terminal.write(frame.type === 'snapshot' ? frame.screen : frame.data, () => {
          view.acknowledge(revision)
          if (frame.type === 'snapshot') resize()
        })
      } else if (writable && info) resize()
    }
    const resize = () => {
      const size = fit.proposeDimensions()
      if (!size || !Number.isFinite(size.cols) || size.cols < 2 || size.rows < 2) return
      if (view.state.getSnapshot().writable) { terminal.resize(size.cols, size.rows); view.resize(size.cols, size.rows) }
    }
    const input = terminal.onData(data => view.write(data, true))
    const unmount = view.mount()
    const unsubscribe = view.state.subscribe(draw)
    const observer = new ResizeObserver(resize)
    observer.observe(host.current!)
    draw()
    return () => { observer.disconnect(); unsubscribe(); input.dispose(); unmount(); terminal.dispose() }
  }, [view])

  const over = state.info && state.info.state !== 'running'
  const folderGone = /directory does not exist|working-directory/i.test(state.error ?? '')
  return (
    <div className="terminal-pane">
      <div className="pane-bar">
        <span>{state.info?.shell.name ?? 'Terminal'} · {over ? `exited ${state.info.exitCode ?? ''}` : state.phase}</span>
        <span className="grow" />
        {(state.phase === 'failed' || state.phase === 'disconnected') && <button className="button" onClick={() => state.phase === 'failed' ? void view.refresh() : view.connect()}>Retry</button>}
        <button className="button" onClick={newShell}>New shell</button>
      </div>
      {folderGone ? (
        <div className="panel-notice" role="alert">
          <p>This chat's folder no longer exists, so a terminal can't start.</p>
          <small>{state.error}</small>
          <button className="button primary" onClick={() => { window.location.hash = '#/' }}>Start a new chat</button>
        </div>
      ) : state.error && <p className="status error">{TERMINAL_ISSUES[state.error] ?? state.error}</p>}
      <div className="terminal-host" ref={host} />
    </div>
  )
}

/** A file the agent changed in one turn, as the Host's workspace-changes recorder lists it. */
interface ChangedFile { path: string; display: string; added: number; deleted: number; binary?: true; oversized?: true }
interface ChangeSummary { turn: number; cwd: string; files: ChangedFile[]; total: number; added: number; deleted: number }
const isBuildFile = (path: string) => /(^|\/)(__pycache__|node_modules|\.git|dist|build)\//.test(path) || path.endsWith('.pyc')

async function getJson<T>(route: string, query: Record<string, string>): Promise<T> {
  const response = await fetch(`${route}?${new URLSearchParams(query)}`, { cache: 'no-store' })
  if (response.status === 404) throw new Error('No longer available. Changes are kept only while this chat is loaded on this computer.')
  if (!response.ok) throw new Error(`Could not load changes (${response.status}).`)
  return await response.json() as T
}

/** The `workspace/changes` events a Session has logged: one per turn that changed files, newest first. */
export function useChangeTurns(harness: Harness, sessionId: string): { seq: number; turn: number }[] {
  const binding = useLoad<any>(() => harness.open(sessionId).ready, [harness, sessionId])
  const events = useSource<any>(binding.data?.eventSource)
  return useMemo(() => (events?.entries ?? [])
    .filter((entry: any) => entry.event.type === 'workspace/changes' && Number.isSafeInteger(entry.event.data?.turn))
    .map((entry: any) => ({ seq: entry.event.seq as number, turn: entry.event.data.turn as number }))
    .reverse(), [events])
}

function FileDiff({ sessionId, seq, index, file }: { sessionId: string; seq: number; index: number; file: ChangedFile }) {
  const diff = useLoad<any>(() => getJson('api/changes.diff', { sessionId, seq: String(seq), index: String(index) }), [sessionId, seq, index])
  return (
    <div className="diff">
      <Status loading={diff.loading} error={diff.error} />
      {diff.data?.kind === 'binary' && <p className="status">Binary file; no line view.</p>}
      {diff.data?.kind === 'oversized' && <p className="status">Too large to compare here.</p>}
      {diff.data?.kind === 'text' && (diff.data.hunks.length === 0 ? <p className="status">No line changes.</p> : (
        <pre>{diff.data.hunks.map((hunk: any, h: number) => [
          <span key={`h${h}`} className="line hunk-head">@@ -{hunk.oldStart},{hunk.oldLines} +{hunk.newStart},{hunk.newLines} @@</span>,
          ...hunk.lines.map((line: string, l: number) => <span key={`${h}-${l}`} className={`line${line[0] === '+' ? ' opadd' : line[0] === '-' ? ' opdel' : ''}`}>{line}</span>),
        ])}</pre>
      ))}
    </div>
  )
}

function ChangesPane({ harness, sessionId }: { harness: Harness; sessionId: string }) {
  const turns = useChangeTurns(harness, sessionId)
  const [picked, setPicked] = useState<number>()
  const seq = picked ?? turns[0]?.seq
  const summary = useLoad<ChangeSummary | undefined>(() => seq === undefined ? Promise.resolve(undefined) : getJson('api/changes.summary', { sessionId, seq: String(seq) }), [sessionId, seq])
  const [open, setOpen] = useState<Set<number>>(new Set())
  const [buildFilesOpen, setBuildFilesOpen] = useState(false)
  useEffect(() => setOpen(new Set()), [seq])
  useEffect(() => setBuildFilesOpen(false), [seq])
  const toggle = (index: number) => setOpen((current) => {
    const next = new Set(current)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    return next
  })
  const files = summary.data?.files.map((file, index) => ({ file, index })) ?? []
  const sourceFiles = files.filter(({ file }) => !isBuildFile(file.path))
  const buildFiles = files.filter(({ file }) => isBuildFile(file.path))
  const changed = (file: ChangedFile, index: number) => (
    <div key={file.path} className="changed-file">
      <div className="file-row">
        <button className="entry" aria-expanded={open.has(index)} onClick={() => toggle(index)}>
          <Icon name="chevron" size={12} /><code>{file.display}</code><span className="grow" />
          {file.binary ? <small>binary</small> : file.oversized ? <small>large</small> : <><b className="plus">+{file.added}</b><b className="minus">−{file.deleted}</b></>}
        </button>
        <button type="button" className="icon-button" aria-label={`Open ${file.display}`} title="Open file" onClick={() => openFile(inFolder(summary.data!.cwd, file.path))}><Icon name="file" size={14} /></button>
      </div>
      {open.has(index) && seq !== undefined && <FileDiff sessionId={sessionId} seq={seq} index={index} file={file} />}
    </div>
  )
  if (turns.length === 0) return <div className="changes"><p className="status">No file changes yet. When the agent edits files, each turn's changes appear here for review.</p></div>
  return (
    <div className="changes">
      <div className="pane-bar">
        <select className="field" aria-label="Turn" value={seq} onChange={event => setPicked(Number(event.target.value))}>
          {turns.map((item, index) => <option key={item.seq} value={item.seq}>{index === 0 ? `Latest turn (${item.turn})` : `Turn ${item.turn}`}</option>)}
        </select>
        {summary.data && <span className="change-total"><b className="plus">+{summary.data.added}</b> <b className="minus">−{summary.data.deleted}</b> · {summary.data.total} {summary.data.total === 1 ? 'file' : 'files'}</span>}
        <span className="grow" />
        {summary.data && <button className="button" onClick={() => setOpen(open.size === summary.data!.files.length ? new Set() : new Set(summary.data!.files.map((_, index) => index)))}>{open.size === summary.data.files.length ? 'Collapse all' : 'Expand all'}</button>}
      </div>
      <Status loading={summary.loading} error={summary.error} />
      {sourceFiles.map(({ file, index }) => changed(file, index))}
      {buildFiles.length > 0 && <div className="changed-file">
        <button className="entry" aria-expanded={buildFilesOpen} onClick={() => setBuildFilesOpen(value => !value)}>
          <Icon name="chevron" size={12} /><code>Build files ({buildFiles.length})</code><span className="grow" />
        </button>
        {buildFilesOpen && buildFiles.map(({ file, index }) => changed(file, index))}
      </div>}
      {summary.data && summary.data.total > summary.data.files.length && <p className="status">{summary.data.total - summary.data.files.length} more files not listed.</p>}
    </div>
  )
}

function FilesPane({ harness, sessionId }: { harness: Harness; sessionId: string }) {
  const turns = useChangeTurns(harness, sessionId)
  return <FileTree harness={harness} sessionId={sessionId} changeKey={turns[0]?.seq} />
}

export type PanelTab = 'activity' | 'changes' | 'terminal' | 'files' | 'browser' | 'context' | 'computer'

/** Each tab's id, label and icon, shared with the top bar. */
export const TABS: readonly (readonly [PanelTab, string, string])[] = [['activity', 'Activity', 'clock'], ['changes', 'Changes', 'edit'], ['terminal', 'Terminal', 'terminal'], ['files', 'Files', 'folder'], ['browser', 'Browser', 'browser'], ['context', 'Context', 'book'], ['computer', 'Computer access', 'globe']]

// The browser is not listed: it stays mounted once opened, so its page survives tab switches.
const PANES: Record<Exclude<PanelTab, 'browser'>, ComponentType<{ harness: Harness; sessionId: string }>> = {
  activity: ActivityPane, changes: ChangesPane, terminal: TerminalPane, files: FilesPane, context: ContextPane, computer: ComputerPane,
}

const MIN_WIDTH = 320
const WIDTH_KEY = 'sarvam-panel-width'

/** The panel's dragged width (undefined keeps the stylesheet default) and the limits the window allows. */
function useResize() {
  const panel = useRef<HTMLElement>(null)
  const [width, setWidth] = useState<number | undefined>(() => {
    try { return Number(localStorage.getItem(WIDTH_KEY)) || undefined } catch { return undefined }
  })
  const [size, setSize] = useState({ now: MIN_WIDTH, max: MIN_WIDTH })
  const [resizing, setResizing] = useState(false)
  // The chat keeps at least as much room as the narrowest panel.
  const limit = () => Math.max(MIN_WIDTH, (panel.current?.parentElement?.clientWidth ?? 0) - MIN_WIDTH)
  useEffect(() => {
    const measure = () => setSize({ now: panel.current!.offsetWidth, max: limit() })
    const observer = new ResizeObserver(measure)
    observer.observe(panel.current!)
    observer.observe(panel.current!.parentElement!)
    measure()
    return () => observer.disconnect()
  }, [])
  const resize = (next: number | undefined) => {
    const value = next === undefined ? undefined : Math.round(Math.min(limit(), Math.max(MIN_WIDTH, next)))
    setWidth(value)
    try {
      if (value === undefined) localStorage.removeItem(WIDTH_KEY)
      else localStorage.setItem(WIDTH_KEY, String(value))
    } catch { /* private window */ }
  }
  const handle = {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      setResizing(true)
    },
    onPointerMove: (event: PointerEvent) => { if (resizing) resize(panel.current!.getBoundingClientRect().right - event.clientX) },
    onLostPointerCapture: () => setResizing(false),
    onDoubleClick: () => resize(undefined),
    onKeyDown: (event: KeyboardEvent) => {
      const step = event.shiftKey ? 80 : 20
      const now = panel.current!.offsetWidth
      const next = event.key === 'ArrowLeft' ? now + step : event.key === 'ArrowRight' ? now - step
        : event.key === 'Home' ? MIN_WIDTH : event.key === 'End' ? limit() : undefined
      if (next === undefined) return
      event.preventDefault()
      resize(next)
    },
  }
  return { panel, width, size, resizing, handle }
}

export function Panel({ harness, sessionId, tab, file, onTab, onClose }: {
  harness: Harness
  sessionId: string
  tab: PanelTab | undefined
  /** The file the viewer shows over the current tab. */
  file: string | undefined
  onTab(tab: PanelTab): void
  onClose(): void
}) {
  const Pane = tab && tab !== 'browser' ? PANES[tab] : undefined
  const [browsed, setBrowsed] = useState(tab === 'browser')
  if (tab === 'browser' && !browsed) setBrowsed(true)
  const { panel, width, size, resizing, handle } = useResize()
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (!expanded) return
    const restore = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      const target = event.target as Element
      // Escape belongs to the terminal (editors use it), and to anything focused outside the panel.
      if (target.closest('.terminal-host') || (target !== document.body && !panel.current?.contains(target))) return
      setExpanded(false)
    }
    window.addEventListener('keydown', restore)
    return () => window.removeEventListener('keydown', restore)
  }, [expanded])
  return (
    <aside ref={panel} className={`panel${expanded ? ' expanded' : ''}${resizing ? ' resizing' : ''}`} aria-label="Work panel" style={width === undefined ? undefined : { ['--panel-width' as string]: `${width}px` }}>
      <div className="panel-resizer" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Resize work panel" aria-valuemin={MIN_WIDTH} aria-valuemax={size.max} aria-valuenow={size.now} {...handle} />
      <div className="tabs">
        <div className="tab-scroll" role="tablist">
          {TABS.map(([name, label, icon]) => <button key={name} role="tab" aria-selected={!file && tab === name} aria-label={label} title={label} onClick={() => { closeFile(); onTab(name) }}><Icon name={icon} /> <span className="tab-label">{label}</span></button>)}
        </div>
        <span className="grow" />
        <button className="icon-button panel-expand" aria-label={expanded ? 'Restore panel' : 'Expand panel'} title={expanded ? 'Restore panel (Esc)' : 'Expand panel'} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}><Icon name={expanded ? 'shrink' : 'expand'} /></button>
        <button className="icon-button" aria-label="Close panel" onClick={onClose}><Icon name="close" /></button>
      </div>
      {file && <FileViewer key={file} harness={harness} sessionId={sessionId} path={file} />}
      {Pane && <div className="pane-keep" hidden={file !== undefined}><Pane key={`${tab}-${sessionId}`} harness={harness} sessionId={sessionId} /></div>}
      {browsed && <div className="browser-keep" data-hidden={file !== undefined || tab !== 'browser'}><BrowserPane key={sessionId} harness={harness} sessionId={sessionId} /></div>}
    </aside>
  )
}
