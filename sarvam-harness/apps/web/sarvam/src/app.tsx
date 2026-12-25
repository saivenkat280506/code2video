import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { call, messageOf, useLoad, useSource, type Harness } from './harness.ts'
import { Chat, CODE_STARTERS, Home } from './chat.tsx'
import { Panel, TABS, type PanelTab } from './panel.tsx'
import { clearUrlRequest, closeFile, useOpenedFile, useUrlRequest } from './viewer-store.ts'
import { Connectors, Plugins, Schedules, Settings } from './manage.tsx'
import { AgentDetail, Agents, Folders, presetName, presetTone, Skills } from './pages.tsx'
import { Dictate, Documents, Speech, Transcribe, Translate, Voices } from './studio.tsx'
import { Catalogue, DOCS, Usage } from './sarvam.tsx'
import { Flower, Glyph, SarvamMark, type Tone } from './marks.tsx'
import { Icon } from './icons.tsx'
import { applyTheme, THEMES, themeById } from './themes.ts'
import { Palette, type Entry } from './palette.tsx'
import { Onboarding } from './onboarding.tsx'
import { History } from './history.tsx'
import { Code2Video } from './code2video.tsx'

interface Item { id: string; label: string; icon: string; external?: string }
interface Area {
  id: string
  label: string
  glyph: string
  tone: Tone
  sections?: { title?: string; items: Item[] }[]
  external?: string
  recent?: boolean
}

const ext = (label: string, icon: string, url: string): Item => ({ id: `ext:${label}`, label, icon, external: url })
const STUDIO_URL = 'https://indus.sarvam.ai/creator-studio'

/**
 * Areas of the rail. Code is the home area (no hash prefix); Cowork holds general agent work; Code2Video makes videos;
 * Sarvam tools are the speech, translation and document capabilities the agent can also call.
 */
const AREAS: Area[] = [
  { id: 'code', label: 'Code', glyph: 'brackets', tone: 'blue', recent: true, sections: [
    { items: [{ id: '', label: 'New coding chat', icon: 'plus' }, { id: 'history', label: 'History', icon: 'chat' }, { id: 'projects', label: 'Projects', icon: 'folder' }] },
    { title: 'Build', items: [{ id: 'agents', label: 'Agents', icon: 'agent' }, { id: 'skills', label: 'Skills', icon: 'skill' }, { id: 'connectors', label: 'Connectors', icon: 'link' }, { id: 'plugins', label: 'Plugins', icon: 'puzzle' }, { id: 'schedules', label: 'Scheduled tasks', icon: 'clock' }] },
  ] },
  { id: 'cowork', label: 'Cowork', glyph: 'cowork', tone: 'green', recent: true, sections: [{ items: [
    { id: '', label: 'New chat', icon: 'plus' }, { id: 'history', label: 'History', icon: 'chat' }, { id: 'knowledge', label: 'Knowledge base', icon: 'book' }, { id: 'agents', label: 'Agents', icon: 'agent' },
    { id: 'skills', label: 'Skills', icon: 'skill' }, { id: 'connectors', label: 'Connectors', icon: 'link' }, { id: 'schedules', label: 'Scheduled tasks', icon: 'clock' },
  ] }] },
  { id: 'video', label: 'Code2Video', glyph: 'film', tone: 'pink', sections: [{ items: [{ id: '', label: 'New video', icon: 'plus' }] }] },
  { id: 'sarvam', label: 'Sarvam tools', glyph: 'voicebot', tone: 'orange', sections: [
    { title: 'Voice', items: [{ id: 'dictate', label: 'Dictate', icon: 'wave' }, { id: 'transcribe', label: 'Speech to text', icon: 'mic' }, { id: 'speech', label: 'Text to speech', icon: 'speaker' }, { id: 'voices', label: 'Voice library', icon: 'book' }] },
    { title: 'Language', items: [{ id: 'translate', label: 'Translate', icon: 'translate' }, { id: 'documents', label: 'Document intelligence', icon: 'file' }] },
    { title: 'Account', items: [{ id: 'catalogue', label: 'Models', icon: 'sparkle' }, { id: 'usage', label: 'Usage', icon: 'clock' }, ext('Documentation', 'book', DOCS)] },
  ] },
]
const HOME_AREA = 'code'
const AREA_IDS = new Set(AREAS.map(area => area.id))

/** `#/<page>[/<arg>]` is Code; `#/<area>/<page>[/<arg>]` is any other area. */
function parse(hash: string) {
  const raw = hash.replace(/^#\/?/, '')
  const [path, query = ''] = raw.split('?')
  const parts = path!.split('/')
  const area = AREA_IDS.has(parts[0]!) && parts[0] !== HOME_AREA ? parts.shift()! : HOME_AREA
  return { area, page: parts[0] ?? '', arg: parts[1] ? decodeURIComponent(parts[1]) : undefined, query: new URLSearchParams(query) }
}
const go = (to: string) => { window.location.hash = `/${to}` }
const href = (area: string, page: string) => area === HOME_AREA ? page : page ? `${area}/${page}` : area
const openSession = (id: string, area = HOME_AREA) => go(href(area, `chat/${encodeURIComponent(id)}`))

export function stored(key: string, initial: string) { try { return localStorage.getItem(key) ?? initial } catch { return initial } }
function store(key: string, value: string) { try { localStorage.setItem(key, value) } catch { /* private window */ } }

async function rename(harness: Harness, id: string, title: string) {
  const { session } = await harness.open(id).ready
  await call(session.rename(title))
}

async function archive(harness: Harness, id: string) {
  try { await harness.workspaces.archiveSession(id) } catch (error) {
    if ((error as any)?.rpcError?.code !== 'workspace/session-active') throw error
    if (!window.confirm('This chat is still working. Stop it and archive?')) return false
    await harness.workspaces.archiveSession(id, { stopActivity: true })
  }
  return true
}

function ChatItem({ harness, item, current, waiting, area, note }: {
  harness: Harness
  item: any
  current: boolean
  waiting: boolean
  area: string
  note?: string
}) {
  const [menu, setMenu] = useState(false)
  const [editing, setEditing] = useState<string>()
  const [error, setError] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])
  if (editing !== undefined) return (
    <form className="nav session editing" onSubmit={(event) => {
      event.preventDefault()
      const title = editing.trim()
      setEditing(undefined)
      if (title && title !== item.displayTitle) rename(harness, item.id, title).catch(cause => setError(messageOf(cause)))
    }}>
      <input className="field" autoFocus aria-label="Chat name" value={editing} onChange={event => setEditing(event.target.value)} onBlur={event => event.currentTarget.form?.requestSubmit()} onKeyDown={(event) => { if (event.key === 'Escape') setEditing(undefined) }} />
    </form>
  )
  return (
    <div className="session-wrap" ref={box}>
      <button className="nav session" aria-current={current || undefined} onClick={() => openSession(item.id, area)} title={error || undefined}>
        <span>{item.displayTitle}</span>
        {note && <small>{note}</small>}
        {waiting ? <i className="dot waiting" title="Waiting for you" /> : item.running && <i className="spinner small" />}
      </button>
      <button className="session-more icon-button" aria-label={`Options for ${item.displayTitle}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more" size={18} /></button>
      {menu && (
        <div className="menu" role="menu">
          <button role="menuitem" onClick={() => { setMenu(false); setEditing(item.displayTitle) }}><Icon name="edit" /> Rename</button>
          <button role="menuitem" onClick={() => {
            setMenu(false)
            harness.sessions.fork({ sessionId: item.id, increaseTitle: true }).then(
              (id: string) => openSession(id, area),
              (cause: unknown) => setError(messageOf(cause)),
            )
          }}><Icon name="copy" /> Duplicate</button>
          <button role="menuitem" onClick={() => {
            setMenu(false)
            archive(harness, item.id).then((done) => { if (done && current) go('') }, cause => setError(messageOf(cause)))
          }}><Icon name="archive" /> Archive</button>
        </div>
      )}
    </div>
  )
}

/** A system notification, only while the window is in the background. */
function notify(title: string, body: string, sessionId: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || document.hasFocus()) return
  const notice = new Notification(title, { body, tag: sessionId, icon: './favicon.svg' })
  notice.onclick = () => { window.focus(); openSession(sessionId); notice.close() }
}

/** Tell the user when a chat finishes or starts waiting on them while they are in another window. */
function useCompletionNotices(sessions: any, pending: readonly { sessionId: string }[]) {
  const running = useRef<Set<string>>(new Set())
  const asked = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission()
  }, [])
  useEffect(() => {
    const now = new Set<string>(sessions.ids.filter((id: string) => sessions.byId[id]?.running))
    for (const id of running.current) {
      if (!now.has(id)) notify('Chat finished', sessions.byId[id]?.displayTitle ?? 'Sarvam Harness', id)
    }
    running.current = now
  }, [sessions])
  useEffect(() => {
    const now = new Set(pending.map(item => item.sessionId))
    for (const id of now) if (!asked.current.has(id)) notify('Waiting for you', `${sessions.byId[id]?.displayTitle ?? 'A chat'} needs your answer.`, id)
    asked.current = now
  }, [pending])
}

/** A titled sidebar group that folds; the choice is remembered. */
function Group({ title, closed = false, children }: { title: string; closed?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(() => stored(`sarvam-group-${title}`, closed ? 'closed' : 'open') === 'open')
  return (
    <details className="nav-group" open={open} onToggle={(event) => {
      const next = event.currentTarget.open
      setOpen(next); store(`sarvam-group-${title}`, next ? 'open' : 'closed')
    }}>
      <summary>{title}<Icon name="chevron" size={12} /></summary>
      {children}
    </details>
  )
}

/** Registers Command-, with the desktop shell, which also enables the Settings menu item. */
function useDesktopSettingsShortcut(open: () => void) {
  const latest = useRef(open)
  latest.current = open
  useEffect(() => {
    const desktop = (window as any).dshDesktop
    if (!desktop?.shortcuts || !desktop.keyboard) return
    const unsubscribe = desktop.keyboard.subscribe((input: { kind: string; commandId?: string; code?: string }) => {
      if (input.kind === 'menu' ? input.commandId === 'settings.open' : input.code === 'Comma') latest.current()
    })
    desktop.shortcuts.get([{ id: 'settings.open', defaults: {
      'desktop:macos': { code: 'Comma', modifiers: ['meta'] },
      'desktop:windows': { code: 'Comma', modifiers: ['control'] },
    } }]).catch((error: unknown) => { console.warn('desktop shortcuts unavailable', error) })
    return unsubscribe
  }, [])
}

export function App({ harness }: { harness: Harness }) {
  const [hash, setHash] = useState(window.location.hash)
  const [drawer, setDrawer] = useState(false)
  useEffect(() => {
    const update = () => { setHash(window.location.hash); setDrawer(false) }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  const [theme, setTheme] = useState(() => stored('sarvam-theme', 'light'))
  useEffect(() => { applyTheme(theme); store('sarvam-theme', theme) }, [theme])
  const dark = themeById(theme).dark
  const flip = () => setTheme(themeById(theme).pair)
  const [collapsed, setCollapsed] = useState(() => stored('sarvam-sidebar', 'open') === 'closed')
  useEffect(() => store('sarvam-sidebar', collapsed ? 'closed' : 'open'), [collapsed])
  const [panel, setPanel] = useState<PanelTab>()
  const file = useOpenedFile()
  const showPanel = (tab: PanelTab | undefined) => { closeFile(); setPanel(tab) }
  const request = useUrlRequest()
  useEffect(() => { if (request) setPanel('browser') }, [request?.nonce])
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [palette, setPalette] = useState(false)
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPalette(open => !open) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  useDesktopSettingsShortcut(() => go('settings'))

  const sessions = useSource<any>(harness.sessions.list)
  const workspaces = useSource<any>(harness.workspaces.list)
  const generation = useSource<any>(harness.connection.generation)
  const pending = useSource(harness.interactions)
  const presets = useLoad<any>(() => call(harness.remote.agentPresets.list()), [harness])

  const { area: areaId, page, arg } = parse(hash)
  const area = AREAS.find(item => item.id === areaId) ?? AREAS[0]!
  const sessionId = page === 'chat' && arg ? arg : undefined
  const current = sessionId ? sessions.byId[sessionId] : undefined
  // Hand text to the home composer; when home is already showing, remount it so it reads the draft.
  const draft = (text: string) => { harness.setDraft(text); if (areaId === HOME_AREA && page === '') setNonce(nonce + 1); else go('') }
  const recent = sessions.ids.map((id: string) => sessions.byId[id])
    .filter((item: any) => !item.blank && !item.parentId && !workspaces.archivedSessionIds.includes(item.id))
    .filter((item: any) => item.displayTitle.toLowerCase().includes(query.toLowerCase()))
    .sort((a: any, b: any) => b.updatedAt - a.updatedAt)
  const agents = (presets.data?.presets ?? []).filter((preset: any) => !preset.broken).slice(0, 3)
  const [renaming, setRenaming] = useState<string>()
  const [topError, setTopError] = useState('')
  useEffect(() => { setRenaming(undefined); setTopError('') }, [sessionId])
  // A file belongs to the chat it was opened from.
  useEffect(() => () => { closeFile(); clearUrlRequest() }, [sessionId])
  const workspaceTitle = workspaces.items[0]?.title ?? 'Local workspace'
  // The tab title counts chats waiting on you, so a question is noticed from another tab.
  const waiting = new Set(pending.map(item => item.sessionId)).size
  useEffect(() => { document.title = `${waiting ? `(${waiting}) ` : ''}${current?.displayTitle ? `${current.displayTitle} · ` : ''}Sarvam Harness` }, [waiting, current?.displayTitle])
  useCompletionNotices(sessions, pending)
  const entries: Entry[] = [
    { id: 'new-chat', label: 'New coding chat', hint: 'Code', icon: 'plus', run: () => go('') },
    { id: 'theme', label: dark ? 'Switch to light mode' : 'Switch to dark mode', hint: 'Appearance', icon: dark ? 'sun' : 'moon', run: flip },
    ...THEMES.filter(item => item.id !== theme).map(item => ({ id: `theme-${item.id}`, label: `Theme: ${item.label}`, hint: 'Appearance', icon: item.dark ? 'moon' : 'sun', run: () => setTheme(item.id) })),
    ...AREAS.flatMap(item => (item.sections ?? []).flatMap(section => section.items).filter(nav => !nav.external && nav.id !== '').map(nav => ({
      id: `${item.id}-${nav.id}`, label: nav.label, hint: item.label, icon: nav.icon, run: () => go(href(item.id, nav.id)),
    }))),
    ...AREAS.filter(item => !item.external).map(item => ({ id: `area-${item.id}`, label: `${item.label} home`, hint: 'Product', icon: 'home', run: () => go(href(item.id, '')) })),
    ...sessions.ids.map((id: string) => sessions.byId[id])
      .filter((item: any) => !item.blank && !item.parentId && !workspaces.archivedSessionIds.includes(item.id))
      .sort((a: any, b: any) => b.updatedAt - a.updatedAt).slice(0, 50)
      .map((item: any) => ({ id: `chat-${item.id}`, label: item.displayTitle, hint: 'Chat', icon: 'chat', run: () => openSession(item.id) })),
  ]

  const pages: Record<string, ComponentType<any>> = {
    speech: Speech, transcribe: Transcribe, dictate: Dictate, translate: Translate, documents: Documents, voices: Voices,
  }
  const content = (() => {
    if (sessionId) return <Chat harness={harness} sessionId={sessionId} onPanel={showPanel} />
    const Shared = pages[page]
    if (Shared) return <Shared />
    switch (`${area.id}:${page}`) {
      case 'cowork:': return <Home key={`cowork-${nonce}`} harness={harness} onOpen={id => openSession(id, 'cowork')} />
      case 'video:': return <Code2Video />
      case 'sarvam:': case 'sarvam:catalogue': return <Catalogue />
    }
    switch (page) {
      case 'history': return <History harness={harness} row={(item, note) =>
        <ChatItem key={item.id} harness={harness} item={item} current={false}
          waiting={pending.some(entry => entry.sessionId === item.id)} area={area.id} note={note} />} />
      case 'usage': return <Usage />
      case 'connectors': return <Connectors harness={harness} />
      case 'skills': return <Skills harness={harness} onDraft={draft} />
      case 'agents': return arg ? <AgentDetail key={arg} harness={harness} id={arg} /> : <Agents harness={harness} onDraft={draft} />
      case 'schedules': return <Schedules harness={harness} onOpen={openSession} onCreate={() => draft('Schedule a task that runs ')} />
      case 'knowledge': return <Folders harness={harness} title="Knowledge base" emptyTitle="Add your first knowledge source" addLabel="Add knowledge source" lead="Give your agents context from folders of documents, FAQs and references. They can read and search everything in a source during a chat." />
      case 'projects': return <Folders harness={harness} title="Projects" emptyTitle="Add your first project" addLabel="Add project" lead="Folders the coding agent works in. Start a chat in one to read, edit and run its code." />
      case 'plugins': return <Plugins harness={harness} />
      case 'settings': return <Settings harness={harness} theme={theme} onTheme={setTheme} />
    }
    return <Home key={`code-${nonce}`} harness={harness} onOpen={id => openSession(id)} heading="What should we build?" starters={CODE_STARTERS} />
  })()

  // An area without its own home page opens on its first page.
  const visit = (target: Area) => target.external ? window.open(target.external, '_blank', 'noopener') : go(href(target.id, target.sections?.[0]?.items[0]?.id ?? ''))
  const navItem = (item: Item) => item.external
    ? <a key={item.id} className="nav" href={item.external} target="_blank" rel="noreferrer"><Icon name={item.icon} /> {item.label} <span className="ext">↗</span></a>
    : <button key={item.id} className="nav" aria-current={(!sessionId && page === item.id && !(item.id === 'agents' && arg)) || (item.id === 'agents' && page === 'agents') || undefined} onClick={() => go(href(area.id, item.id))}><Icon name={item.icon} /> {item.label}</button>

  return (
    <div className="shell" data-drawer={drawer} data-collapsed={collapsed}>
      <aside className="frame">
        <div className="rail-slot">
          <nav className="rail" aria-label="Products">
            <div className="rail-org">
              <span className="rail-brand"><SarvamMark size={28} /></span>
              <span className="rail-label org"><strong>Sarvam Harness</strong><small>{workspaceTitle}</small></span>
            </div>
            {AREAS.map((item) => {
              const active = item.id === area.id
              return (
                <button key={item.id} className="rail-item" aria-current={active || undefined} title={item.label} onClick={() => visit(item)}>
                  <span className="rail-icon"><Glyph name={item.glyph} tone={active ? item.tone : undefined} /></span>
                  <span className="rail-label">{item.label}{item.external && <span className="ext"> ↗</span>}</span>
                </button>
              )
            })}
            <span className="grow" />
            <button className="rail-item" title="Switch between light and dark" onClick={flip}><span className="rail-icon"><Icon name={dark ? 'sun' : 'moon'} size={19} /></span><span className="rail-label">{dark ? 'Light mode' : 'Dark mode'}</span></button>
            <button className="rail-item" title="Settings" aria-current={(area.id === HOME_AREA && page === 'settings') || undefined} onClick={() => go('settings')}><span className="rail-icon"><Icon name="gear" size={19} /></span><span className="rail-label">Settings</span></button>
          </nav>
        </div>
        <nav className="sidebar" aria-label={area.label}>
          <div className="sidebar-head">
            <span className="sidebar-title-wrap"><span className="sidebar-title">{area.label}</span><span className="plan-pill">Sarvam Harness</span></span>
            <button className="icon-button" aria-label="Collapse sidebar" onClick={() => setCollapsed(true)}><Icon name="panel" /></button>
          </div>
          <button className="nav search-row" onClick={() => setPalette(true)}><Icon name="search" /> Search <kbd>⌘K</kbd></button>
          {area.sections?.map((section, index) => section.title
            ? <Group key={`${area.id}-${section.title}`} title={section.title}>{section.items.map(navItem)}</Group>
            : <div key={index}>{section.items.map(navItem)}</div>)}
          {area.recent && agents.length > 0 && <Group title="Recent agents" closed>
            {agents.map((preset: any) => <button key={preset.id} className="nav" aria-current={(page === 'agents' && arg === preset.id) || undefined} onClick={() => go(href(area.id, `agents/${encodeURIComponent(preset.id)}`))}><Flower tone={presetTone(preset)} size={16} eyes /> {presetName(preset)}</button>)}
          </Group>}
          {area.recent && <>
            <h2 className="with-action">Recent chats <button className="icon-button" aria-label="Search chats" aria-pressed={searching} onClick={() => { setSearching(!searching); setQuery('') }}><Icon name="search" size={14} /></button></h2>
            {searching && <input className="field" autoFocus placeholder="Search chats" aria-label="Search chats" value={query} onChange={event => setQuery(event.target.value)} />}
            <div className="recent">
              {recent.map((item: any) =>
                <ChatItem key={item.id} harness={harness} item={item} current={item.id === sessionId}
                  waiting={pending.some(entry => entry.sessionId === item.id)} area={area.id} />,
              )}
              {recent.length === 0 && <p className="status">{sessions.phase === 'pending' ? 'Loading…' : query ? 'No chat matches.' : 'No chats yet.'}</p>}
            </div>
          </>}
          {!area.recent && <span className="grow" />}
          <div className="sidebar-foot">
            <span className="connection" data-live={generation !== undefined}><i className="dot" />{generation !== undefined ? 'Connected' : 'Reconnecting…'}</span>
          </div>
        </nav>
      </aside>
      <Onboarding harness={harness} />
      <button className="scrim" aria-label="Close menu" onClick={() => setDrawer(false)} />
      {palette && <Palette harness={harness} entries={entries} onClose={() => setPalette(false)} />}
      <main className="main">
        <div className={`topbar${collapsed || sessionId ? '' : ' mobile-only'}`}>
          <button className="icon-button menu" aria-label="Open menu" onClick={() => setDrawer(true)}><Icon name="panel" /></button>
          {collapsed && <button className="icon-button expand" aria-label="Expand sidebar" onClick={() => setCollapsed(false)}><Icon name="panel" /></button>}
          {current && (renaming !== undefined
            ? <form onSubmit={(event) => {
              event.preventDefault()
              const title = renaming.trim(); setRenaming(undefined)
              if (title && title !== current.displayTitle) rename(harness, current.id, title).catch(cause => setTopError(messageOf(cause)))
            }}><input className="field title-input" autoFocus aria-label="Chat name" value={renaming} onChange={event => setRenaming(event.target.value)} onBlur={event => event.currentTarget.form?.requestSubmit()} onKeyDown={(event) => { if (event.key === 'Escape') setRenaming(undefined) }} /></form>
            : <button className="title" title="Rename" onClick={() => setRenaming(current.displayTitle)}>{current.displayTitle}</button>)}
          {topError && <span className="status error">{topError}</span>}
          <span className="grow" />
          {sessionId && current && <>
            <div className="panel-switch">
              {TABS.map(([tab, label, icon]) => (
                <button key={tab} className="button" aria-pressed={!file && panel === tab} aria-label={label} title={label} onClick={() => showPanel(!file && panel === tab ? undefined : tab)}><Icon name={icon} /> <span className="tab-label">{label}</span></button>
              ))}
            </div>
            <button className="icon-button" aria-label="Duplicate chat" title="Duplicate chat" onClick={() => harness.sessions.fork({ sessionId: current.id, increaseTitle: true }).then(openSession, (cause: unknown) => setTopError(messageOf(cause)))}><Icon name="copy" /></button>
            <button className="icon-button" aria-label="Archive chat" title="Archive chat" onClick={() => archive(harness, current.id).then((done) => { if (done) go('') }, cause => setTopError(messageOf(cause)))}><Icon name="archive" /></button>
          </>}
        </div>
        <div className="content">
          {content}
          {sessionId && current && (panel || file) &&
            <Panel key={sessionId} harness={harness} sessionId={sessionId} tab={panel} file={file} onTab={setPanel} onClose={() => showPanel(undefined)} />}
        </div>
      </main>
    </div>
  )
}
