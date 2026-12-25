/** Plugins, connectors (including MCP tool servers), schedules and settings. */
import { useEffect, useMemo, useState } from 'react'
import { call, useLoad, useSource, type Harness } from './harness.ts'
import { Avatar, Empty, Page, prettyName, SearchBox, Status, Tabs, Toggle, useAction } from './ui.tsx'
import { Icon } from './icons.tsx'
import { Dropdown, plain } from './dropdown.tsx'
import { modelOptions } from './chat.tsx'
import { VoiceSettingsCard } from './voice-mode.tsx'
import { Providers } from './providers.tsx'
import { THEMES } from './themes.ts'
const logo = (name: string) => new URL(`../../../../packages/experimental/client-ui-connectors/src/client/assets/${name}.svg`, import.meta.url).href

/** Official connector bundles, installed on demand. Logos are the connectors package's own assets. */
const CATALOG = [
  ['@deepseek-ai/dsh-notion', 'Notion', 'Use Notion pages, databases and other content you allow.', 'notion'],
  ['@deepseek-ai/dsh-linear', 'Linear', 'Use Linear issues, projects and comments.', 'linear'],
  ['@deepseek-ai/dsh-feishu', 'Feishu', 'Use Feishu documents, messages and more.', 'feishu'],
  ['@deepseek-ai/dsh-wecom', 'WeCom', 'Use WeCom docs, calendar, meetings, to-dos and messages.', 'wecom'],
  ['@deepseek-ai/dsh-dingtalk', 'DingTalk', 'Use DingTalk calendar, to-dos, docs and group chats.', 'dingtalk'],
  ['@deepseek-ai/dsh-tencent-meeting', 'Tencent Meeting', 'Use meetings, recordings and minutes.', 'tencent-meeting'],
  ['@deepseek-ai/dsh-tencent-docs', 'Tencent Docs', 'Use the Tencent Docs content you can access.', 'tencent-docs'],
] as const
const LOGOS: Record<string, string> = {
  notion: logo('notion'), linear: logo('linear'), feishu: logo('feishu'), wecom: logo('wecom'),
  dingtalk: logo('dingtalk'), 'tencent-meeting': logo('tencent-meeting'), 'tencent-docs': logo('tencent-docs'),
}

const text = (value: any): string => typeof value === 'string' ? value : value?.en ?? ''
export const titleOf = (bundle: any) => text(bundle.meta?.title ?? bundle.meta?.name) || prettyName(bundle.name)
const describeOf = (bundle: any) => text(bundle.meta?.description) || bundle.description || ''

/** Bundles that are the app itself or alternative launch profiles, never something to switch on here. */
export const PLATFORM = /dsh-(base|web-app|sdk-app|sdk-minimal|headless|acp-app)$|profile|inspector|client-ui-connectors/i
const CONNECTOR = /connector|linear|notion|feishu|dingtalk|wecom|tencent/i
/** Features that only work with another vendor's account; shown only on request. */
const OTHER_VENDOR = /deepseek/i

function useBundles(harness: Harness) {
  const bundles = useLoad<any[]>(() => call(harness.remote.pluginManager.listBundles()), [harness])
  const [notice, setNotice] = useState('')
  const action = useAction()
  const change = (run: () => PromiseLike<any>) => action.run(async () => {
    const result = await call<any>(run())
    if (result.application === 'failed') throw new Error(result.error?.message ?? result.packageResult?.output?.split('\n').slice(-3).join(' ') ?? 'The change failed.')
    setNotice(result.application === 'restart-required' ? 'Saved. Restart Sarvam Harness to apply it.' : 'Saved.')
    await bundles.reload()
  })
  const enable = (bundle: any, enabled: boolean) => change(() => harness.remote.pluginManager.setBundleEnabled(bundle.name, enabled))
  return { bundles, notice, action, change, enable }
}

export function Plugins({ harness }: { harness: Harness }) {
  const { bundles, notice, action, change, enable } = useBundles(harness)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'all' | 'on' | 'off'>('all')
  const [everything, setEverything] = useState(false)
  const [spec, setSpec] = useState<string>()
  const shown = (bundles.data ?? [])
    .filter(bundle => !PLATFORM.test(bundle.name) && !CONNECTOR.test(bundle.name))
    .filter(bundle => everything || !OTHER_VENDOR.test(`${titleOf(bundle)} ${describeOf(bundle)}`))
    .filter(bundle => tab === 'all' || (tab === 'on') === Boolean(bundle.enabled))
    .filter(bundle => `${bundle.name} ${titleOf(bundle)} ${describeOf(bundle)}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || titleOf(a).localeCompare(titleOf(b)))
  return (
    <Page title="Plugins" heading="Plugins" lead="Add abilities to your agent. Changes apply to every chat." actions={<button className="button primary" onClick={() => setSpec(spec === undefined ? '' : undefined)}><Icon name="plus" /> Install plugin</button>}>
      {spec !== undefined && (
        <form className="inline-form" onSubmit={(event) => {
          event.preventDefault()
          // Installing runs third-party code on this machine, so it is always confirmed.
          if (window.confirm(`Install "${spec.trim()}"? It runs with your account's access.`)) void change(() => harness.remote.pluginManager.installBundle(spec.trim(), {})).then((ok) => { if (ok) setSpec(undefined) })
        }}>
          <input className="field" autoFocus placeholder="npm package name, Git URL or local folder" aria-label="Package to install" value={spec} onChange={event => setSpec(event.target.value)} />
          <button className="button primary" disabled={!spec.trim() || action.busy}>{action.busy ? 'Installing…' : 'Install'}</button>
        </form>
      )}
      <div className="toolbar">
        <Tabs label="Show" value={tab} onChange={value => setTab(value as typeof tab)} options={[['all', 'All'], ['on', 'Enabled'], ['off', 'Available']]} />
        <span className="grow" />
        <SearchBox value={query} onChange={setQuery} placeholder="Search plugins" />
      </div>
      <Status loading={bundles.loading && !bundles.data} error={bundles.error ?? action.error} empty={bundles.data && shown.length === 0 && 'No plugin matches.'} />
      {notice && !action.error && <p className="status ok">{notice}</p>}
      <div className="grid two">
        {shown.map(bundle => (
          <article key={bundle.name} className="card item">
            <Avatar name={titleOf(bundle)} size={36} />
            <div className="item-text">
              <strong>{titleOf(bundle)}</strong>
              <span className="clamp">{describeOf(bundle)}</span>
              <small>{bundle.official ? 'Official' : 'Community'}{bundle.error ? ' · failed to load' : ''}</small>
            </div>
            <div className="item-actions">
              <Toggle label={`Enable ${titleOf(bundle)}`} checked={Boolean(bundle.enabled)} disabled={action.busy || bundle.readOnlyReason !== undefined} onChange={value => void enable(bundle, value)} />
              {bundle.removable && <button className="icon-button" aria-label={`Remove ${titleOf(bundle)}`} disabled={action.busy} onClick={() => { if (window.confirm(`Remove ${titleOf(bundle)}?`)) void change(() => harness.remote.pluginManager.removeBundle(bundle.name)) }}><Icon name="trash" /></button>}
            </div>
          </article>
        ))}
      </div>
      <label className="check-line"><input type="checkbox" checked={everything} onChange={event => setEverything(event.target.checked)} /> Show plugins that need another provider's account</label>
    </Page>
  )
}

/** Read and write the harness configuration by namespace. */
export function useSettings(harness: Harness) {
  const settings = useLoad<any>(() => call(harness.remote.settings.describe()), [harness])
  const view = (ns: string) => settings.data?.namespaces.find((item: any) => item.ns === ns)
  const mutate = async (ns: string, ops: any[]) => {
    await call(harness.remote.settings.mutate(ns, ops, view(ns)?.revision))
    await settings.reload()
  }
  return { settings, view, mutate, writable: settings.data?.writable !== false }
}

function AddServer({ onAdd, busy }: { onAdd(name: string, entry: any): void; busy: boolean }) {
  const [name, setName] = useState('')
  const [transport, setTransport] = useState<'stdio' | 'streamable-http'>('streamable-http')
  const [target, setTarget] = useState('')
  const valid = /^[A-Za-z0-9_-]+$/.test(name) && target.trim() !== ''
  return (
    <form className="card form" onSubmit={(event) => {
      event.preventDefault()
      const [command = '', ...args] = target.trim().split(/\s+/)
      onAdd(name, transport === 'stdio' ? { transport, command, args } : { transport, url: target.trim() })
    }}>
      <strong>Add a tool server</strong>
      <div className="form-row">
        <label className="labelled"><span>Name</span><input className="field" placeholder="github" value={name} onChange={event => setName(event.target.value)} /></label>
        <Dropdown variant="field" label="Type" value={transport} onChange={value => setTransport(value as typeof transport)}
          options={[{ value: 'streamable-http', label: 'Remote (URL)', hint: 'A server you reach over HTTPS' }, { value: 'stdio', label: 'Local command', hint: 'A program started on this computer' }]} />
      </div>
      <label className="labelled"><span>{transport === 'stdio' ? 'Command' : 'URL'}</span>
        <input className="field mono" placeholder={transport === 'stdio' ? 'npx -y @modelcontextprotocol/server-everything' : 'https://example.com/mcp'} value={target} onChange={event => setTarget(event.target.value)} />
      </label>
      <div><button className="button primary" disabled={!valid || busy}>Add server</button></div>
    </form>
  )
}

export function Connectors({ harness, serversOnly = false }: { harness: Harness; serversOnly?: boolean }) {
  const { bundles, notice, action: bundleAction, enable, change } = useBundles(harness)
  const { view, mutate, writable } = useSettings(harness)
  const [servers, setServers] = useState<any[]>()
  const [error, setError] = useState<string>()
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const action = useAction()
  useEffect(() => {
    const abort = new AbortController()
    void (async () => {
      try { for await (const list of harness.remote.mcpManager.watch(abort.signal)) setServers(list) }
      catch (cause) { if (!abort.signal.aborted) setError(String((cause as Error).message ?? cause)) }
    })()
    return () => abort.abort()
  }, [harness])
  const configured = Object.keys(view('mcp-manager')?.value?.servers ?? {})
  const connectors = CATALOG.map(([name, title, description, id]) => {
    const installed = bundles.data?.find(bundle => bundle.name === name)
    return {
      name, title, description, logo: LOGOS[id], installed,
      enabled: Boolean(installed?.enabled), readOnlyReason: installed?.readOnlyReason,
    }
  }).filter(item => `${item.title} ${item.description}`.toLowerCase().includes(query.toLowerCase()))
  const toggle = (item: (typeof connectors)[number], on: boolean) => item.installed
    ? enable(item.installed, on)
    : window.confirm(`Install the ${item.title} connector? It is downloaded and runs on this computer.`) && change(() => harness.remote.pluginManager.installBundle(item.name, {}))
  const featured = connectors.slice(0, 3)
  const rest = connectors.slice(3)
  const state = (server: any) => server.status.state as string
  return (
    <Page title={serversOnly ? 'MCP' : 'Connectors'} actions={<button className="button" onClick={() => setAdding(!adding)}><Icon name="link" /> {adding ? 'Close' : 'Add tool server'}</button>}>
      {adding && view('mcp-manager') && <AddServer busy={action.busy || !writable} onAdd={(name, entry) => void action.run(async () => {
        await mutate('mcp-manager', [{ op: 'set', path: ['servers', name], value: entry }])
        setAdding(false)
      })} />}
      {adding && !view('mcp-manager') && <p className="status">Tool servers cannot be configured in this profile.</p>}
      {serversOnly && <p className="lead">MCP servers give the agent new tools. Add a remote server by URL, or a local one by command.</p>}
      {!serversOnly && connectors.length > 0 && <>
        <h2 className="section first">Featured</h2>
        <div className="grid three">
          {featured.map(item => (
            <article key={item.name} className="card feature">
              <div className="feature-art"><img src={item.logo} alt="" /></div>
              <div className="feature-foot">
                <img className="logo" src={item.logo} alt="" />
                <div className="item-text"><strong>{item.title}</strong><span className="clamp one">{item.description}</span></div>
                <ConnectButton item={item} busy={bundleAction.busy} onChange={value => void toggle(item, value)} />
              </div>
            </article>
          ))}
        </div>
        <div className="toolbar"><span className="grow" /><SearchBox value={query} onChange={setQuery} placeholder="Search connectors" /></div>
        {rest.length > 0 && <div className="list two">
          {rest.map(item => (
            <div key={item.name} className="row">
              <img className="logo" src={item.logo} alt="" />
              <div className="item-text"><strong>{item.title}</strong><span className="clamp one">{item.description}</span></div>
              <ConnectButton item={item} busy={bundleAction.busy} onChange={value => void toggle(item, value)} />
            </div>
          ))}
        </div>}
      </>}
      <Status error={bundleAction.error} />
      {notice && !bundleAction.error && <p className="status ok">{notice}</p>}

      {!serversOnly && <h2 className="section">Tool servers (MCP)</h2>}
      <Status loading={!servers && !error} error={error ?? action.error} />
      {servers?.length === 0 && <Empty icon="link" title="No tool servers yet" text="Tool servers give the agent new tools, like GitHub or a database.">
        <button className="button primary" onClick={() => setAdding(true)}>Add tool server</button>
      </Empty>}
      <div className="list">
        {servers?.map(server => (
          <div key={server.name} className="row">
            <span className={`state-dot ${state(server)}`} />
            <div className="item-text"><strong>{server.name}</strong><span className="clamp one">{state(server).replace(/-/g, ' ')}{server.status.lastError ? ` · ${server.status.lastError}` : ''}</span></div>
            <button className="button" disabled={action.busy} onClick={() => void action.run(() => call(harness.remote.mcpManager.restart(server.name)))}>Restart</button>
            {configured.includes(server.name) && <button className="icon-button" aria-label={`Remove ${server.name}`} disabled={action.busy || !writable}
              onClick={() => { if (window.confirm(`Remove the tool server "${server.name}"?`)) void action.run(() => mutate('mcp-manager', [{ op: 'unset', path: ['servers', server.name] }])) }}><Icon name="trash" /></button>}
          </div>
        ))}
      </div>
    </Page>
  )
}

function ConnectButton({ item, busy, onChange }: {
  item: { title: string; enabled: boolean; readOnlyReason?: unknown }
  busy: boolean
  onChange(value: boolean): void
}) {
  return item.enabled
    ? <button className="round on" aria-label={`Turn off ${item.title}`} title="On — click to turn off" disabled={busy} onClick={() => onChange(false)}><Icon name="check" size={14} /></button>
    : <button className="round" aria-label={`Add ${item.title}`} title="Add" disabled={busy || item.readOnlyReason !== undefined} onClick={() => onChange(true)}><Icon name="plus" size={14} /></button>
}

const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** One line on when a task runs, read from its stored rule. */
function when(item: any): string {
  const time = typeof item.time === 'string' ? item.time.slice(0, 5) : ''
  switch (item.kind) {
    case 'daily': return `Every day at ${time}`
    case 'weekly': return `${(item.weekdays ?? []).map((day: number) => DAYS[day - 1]).join(', ')} at ${time}`
    case 'every': return `Every ${Math.round((item.everySeconds ?? item.every_seconds ?? 0) / 3600 * 10) / 10} h`
    case 'after': case 'at': return 'Once'
    default: return item.kind ?? ''
  }
}
const next = (item: any) => item.scheduledAt ? new Date(item.scheduledAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''

function NewSchedule({ harness, onDone }: { harness: Harness; onDone(): void }) {
  const workspaces = useSource<any>(harness.workspaces.list)
  const [title, setTitle] = useState('')
  const [prompt, setPrompt] = useState('')
  const [kind, setKind] = useState<'daily' | 'weekly' | 'every' | 'after'>('daily')
  const [time, setTime] = useState('09:00')
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5])
  const [hours, setHours] = useState('6')
  const [minutes, setMinutes] = useState('30')
  const [folder, setFolder] = useState('')
  const [reuse, setReuse] = useState(true)
  const action = useAction()
  const timing = kind === 'daily' ? { kind, daily: { time: `${time}:00`, time_zone: ZONE } }
    : kind === 'weekly' ? { kind, weekly: { time: `${time}:00`, time_zone: ZONE, weekdays: days } }
      : kind === 'every' ? { kind, every_seconds: Math.round(Number(hours) * 3600) }
        : { kind, after_seconds: Math.round(Number(minutes) * 60) }
  const valid = title.trim() && prompt.trim() && (kind !== 'weekly' || days.length > 0) && (kind !== 'every' || Number(hours) > 0) && (kind !== 'after' || Number(minutes) > 0)
  const cwd = workspaces.items.find((item: any) => item.workspaceId === folder)?.path
  const create = () => action.run(async () => {
    const result = await call<any>(harness.remote.schedule.create({
      title: title.trim(), prompt: prompt.trim(), timing,
      target: { kind: reuse ? 'new_once' : 'new', ...(cwd ? { create: { cwd } } : {}) },
    }))
    if (result?.code) throw new Error(result.message ?? result.code.replace(/_/g, ' '))
    onDone()
  })
  return (
    <form className="card form" onSubmit={(event) => { event.preventDefault(); void create() }}>
      <strong>New scheduled task</strong>
      <label className="labelled"><span>Name</span><input className="field" autoFocus maxLength={120} placeholder="Morning test run" value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label className="labelled"><span>What the agent should do</span><textarea className="field" rows={3} placeholder="Run the test suite and summarise any failures." value={prompt} onChange={event => setPrompt(event.target.value)} /></label>
      <div className="form-row">
        <Dropdown variant="field" label="Repeat" value={kind} onChange={value => setKind(value as typeof kind)}
          options={plain([['daily', 'Every day'], ['weekly', 'On chosen weekdays'], ['every', 'Every few hours'], ['after', 'Once, after a delay']])} />
        {(kind === 'daily' || kind === 'weekly') && <label className="labelled"><span>Time ({ZONE})</span><input className="field" type="time" value={time} onChange={event => setTime(event.target.value)} /></label>}
        {kind === 'every' && <label className="labelled"><span>Hours between runs</span><input className="field" inputMode="decimal" value={hours} onChange={event => setHours(event.target.value)} /></label>}
        {kind === 'after' && <label className="labelled"><span>Minutes from now</span><input className="field" inputMode="numeric" value={minutes} onChange={event => setMinutes(event.target.value)} /></label>}
      </div>
      {kind === 'weekly' && <div className="pills" role="group" aria-label="Weekdays">{DAYS.map((day, index) => (
        <button key={day} type="button" aria-pressed={days.includes(index + 1)} className={days.includes(index + 1) ? 'on' : ''} onClick={() => setDays(days.includes(index + 1) ? days.filter(value => value !== index + 1) : [...days, index + 1].sort())}>{day}</button>
      ))}</div>}
      <div className="form-row">
        <Dropdown variant="field" label="Folder" value={folder} onChange={setFolder}
          options={[{ value: '', label: 'Default folder' }, ...workspaces.items.map((item: any) => ({ value: item.workspaceId, label: item.title, hint: item.path }))]} />
        <Dropdown variant="field" label="Each run" value={reuse ? 'same' : 'new'} onChange={value => setReuse(value === 'same')}
          options={plain([['same', 'Continues in one chat'], ['new', 'Starts a new chat']])} />
      </div>
      <div className="row-actions"><button className="button primary" disabled={!valid || action.busy}>Create task</button><button type="button" className="button" onClick={onDone}>Cancel</button></div>
      <Status error={action.error} />
    </form>
  )
}

export function Schedules({ harness, onOpen, onCreate }: { harness: Harness; onOpen(sessionId: string): void; onCreate(): void }) {
  const catalog = useLoad<any[]>(() => call(harness.remote.schedule.catalog()), [harness])
  const [form, setForm] = useState(false)
  const action = useAction()
  const edit = (request: any) => action.run(async () => {
    const result = await call<any>(harness.remote.schedule.edit(request))
    if (result?.code) throw new Error(String(result.code).replace(/^schedule_/, '').replace(/_/g, ' '))
    await catalog.reload()
  })
  const run = (item: any) => action.run(async () => {
    const result = await call<any>(harness.remote.schedule.run({ id: item.id }))
    if (result?.code === 'schedule_execution_pending') throw new Error(`"${item.title}" is already running.`)
    await catalog.reload()
  })
  const actions = <><button className="button" onClick={() => setForm(true)}>Set up manually</button><button className="button primary" onClick={onCreate}><Icon name="sparkle" /> Create with AI</button></>
  return (
    <Page title="Scheduled tasks" actions={actions}>
      {form && <NewSchedule harness={harness} onDone={() => { setForm(false); void catalog.reload() }} />}
      <Status loading={catalog.loading && !catalog.data} error={catalog.error ?? action.error} />
      {catalog.data?.length === 0 && !form && <Empty icon="clock" title="Schedule your first task" text="Run recurring work like daily reports or weekly summaries without starting each one yourself.">{actions}</Empty>}
      <div className="list">
        {catalog.data?.map(item => (
          <div key={item.id} className="row">
            <span className={`state-dot ${item.status === 'active' ? 'connected' : ''}`} />
            <div className="item-text">
              <strong>{item.title ?? item.prompt}</strong>
              <span className="clamp one">{when(item)}{item.status === 'active' && next(item) ? ` · next ${next(item)}` : ''} · {item.prompt}</span>
            </div>
            <span className={`badge ${item.status}`}>{item.executionActive ? 'running' : item.status}</span>
            {item.target?.sessionId && item.target.kind === 'session' && <button className="button" onClick={() => onOpen(item.target.sessionId)}>Open chat</button>}
            <button className="button" disabled={action.busy || item.status === 'ended'} onClick={() => void run(item)}>Run now</button>
            {item.status !== 'ended' && <button className="button" disabled={action.busy} onClick={() => void edit({ id: item.id, action: 'update', patch: { active: item.status !== 'active' }, expectedUpdatedAt: item.updatedAt ?? null })}>{item.status === 'active' ? 'Pause' : 'Resume'}</button>}
            <button className="icon-button" aria-label={`Delete ${item.title}`} disabled={action.busy} onClick={() => {
              if (window.confirm(`Delete "${item.title}" and its run history?`)) void edit({ id: item.id, action: 'delete', expectedUpdatedAt: item.updatedAt ?? null })
            }}><Icon name="trash" /></button>
          </div>
        ))}
      </div>
    </Page>
  )
}

/** One provider key in the app's credential store; a saved key takes priority over the environment. */
export function Credential({ harness, credential, label, hint, onSaved }: {
  harness: Harness
  credential: string
  label: string
  hint: string
  onSaved?(): void
}) {
  const info = useLoad<any>(async () => (await call<any>(harness.remote.credentials.describe([credential])))[credential],
    [harness, credential])
  const [value, setValue] = useState('')
  const action = useAction()
  return (
    <div className="setting-row">
      <div><strong>{label}</strong><small>{info.data?.configured ? `Set ${info.data.masked ?? ''}${info.data.source === 'env' ? ' from the environment' : ''}.` : hint}</small></div>
      <form className="inline-form" onSubmit={(event) => {
        event.preventDefault()
        void action.run(async () => { await call(harness.remote.credentials.set(credential, value.trim())); setValue(''); await info.reload(); onSaved?.() })
      }}>
        <input className="field" type="password" autoComplete="off" placeholder={info.data?.configured ? 'Replace key' : 'Paste key'} aria-label={label} value={value} disabled={info.data?.writable === false} onChange={event => setValue(event.target.value)} />
        <button className="button primary" disabled={!value.trim() || action.busy}>Save</button>
      </form>
      <Status error={info.error ?? action.error} />
    </div>
  )
}

/** One number from the configuration, shown in friendly units. */
function NumberSetting({ s, ns, path, label, hint, scale = 1, unit }: {
  s: ReturnType<typeof useSettings>
  ns: string
  path: string
  label: string
  hint: string
  scale?: number
  unit?: string
}) {
  const stored = s.view(ns)?.value?.[path]
  const [draft, setDraft] = useState<string>()
  const action = useAction()
  if (typeof stored !== 'number') return null
  const shown = draft ?? String(stored / scale)
  const save = () => {
    const next = Number(shown) * scale
    if (draft === undefined || next === stored) return setDraft(undefined)
    if (!Number.isFinite(next) || next < 0) return action.setError('Enter a positive number.')
    void action.run(async () => { await s.mutate(ns, [{ op: 'set', path: [path], value: Math.round(next) }]); setDraft(undefined) })
  }
  return (
    <div className="setting-row">
      <div><strong>{label}</strong><small>{hint}</small></div>
      <div className="number">
        <input className="field" inputMode="numeric" aria-label={label} value={shown} disabled={!s.writable || action.busy}
          onChange={event => setDraft(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === 'Enter') save() }} />
        {unit && <span>{unit}</span>}
      </div>
      <Status error={action.error} />
    </div>
  )
}

function DefaultModel({ harness, s }: { harness: Harness; s: ReturnType<typeof useSettings> }) {
  const models = useLoad<any>(() => call(harness.remote.session.modelCatalog()), [harness])
  const current = s.view('agent-default-model')?.value
  const action = useAction()
  if (!current || !models.data) return null
  return (
    <div className="setting-row">
      <div><strong>Default model</strong><small>Used by new chats. Each chat can still switch.</small></div>
      <div className="narrow-drop"><Dropdown label="Default model" value={`${current.provider}\n${current.model}`} disabled={!s.writable || action.busy} options={modelOptions(models.data.groups)}
        onChange={(next) => {
          const [provider, model] = next.split('\n')
          void action.run(() => s.mutate('agent-default-model', [{ op: 'set', path: ['provider'], value: provider }, { op: 'set', path: ['model'], value: model }]))
        }} /></div>
      <Status error={action.error} />
    </div>
  )
}

function Namespace({ view, writable, mutate }: { view: any; writable: boolean; mutate(ns: string, ops: any[]): Promise<void> }) {
  const values: Record<string, unknown> = view.value !== null && typeof view.value === 'object' ? view.value : {}
  const [draft, setDraft] = useState<Record<string, string>>({})
  const action = useAction()
  const save = (key: string, value: unknown) => action.run(async () => {
    await mutate(view.ns, [{ op: 'set', path: [key], value }])
    setDraft(({ [key]: _saved, ...rest }) => rest)
  })
  return (
    <details className="advanced-group">
      <summary>{prettyName(view.ns)} <code>{view.ns}</code></summary>
      {Object.keys(values).length === 0 && <p className="status">Nothing to edit here.</p>}
      {Object.entries(values).map(([key, value]) => {
        const secret = view.secrets?.some((slot: any) => slot.path?.[0] === key)
        const structured = value !== null && typeof value === 'object'
        const shown = draft[key] ?? (structured ? JSON.stringify(value, null, 2) : String(value ?? ''))
        return (
          <div key={key} className="setting">
            <label htmlFor={`${view.ns}-${key}`}>{key}</label>
            {secret ? <span className="status">Secret</span> : typeof value === 'boolean'
              ? <Toggle label={key} checked={value} disabled={!writable || action.busy} onChange={next => void save(key, next)} />
              : <>
                {structured
                  ? <textarea id={`${view.ns}-${key}`} className="field mono" rows={Math.min(12, shown.split('\n').length)} value={shown} disabled={!writable} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
                  : <input id={`${view.ns}-${key}`} className="field" value={shown} disabled={!writable} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />}
                {draft[key] !== undefined && <button className="button primary" disabled={action.busy} onClick={() => void action.run(async () => {
                  const next = structured ? JSON.parse(shown) : typeof value === 'number' ? Number(shown) : shown
                  if (typeof value === 'number' && !Number.isFinite(next)) throw new Error('Enter a number.')
                  await save(key, next)
                })}>Save</button>}
              </>}
          </div>
        )
      })}
      <Status error={action.error} />
    </details>
  )
}

export function Settings({ harness, theme, onTheme }: { harness: Harness; theme: string; onTheme(theme: string): void }) {
  const s = useSettings(harness)
  const [query, setQuery] = useState('')
  const [changed, setChanged] = useState(0)
  const advanced = useMemo(() => (s.settings.data?.namespaces ?? [])
    .filter((view: any) => view.ns.toLowerCase().includes(query.toLowerCase())), [s.settings.data, query])
  return (
    <Page title="Settings" heading="Settings">
      <Status loading={s.settings.loading && !s.settings.data} error={s.settings.error} />
      {s.settings.data?.writable === false && <p className="status">This profile is read only.</p>}
      <Providers harness={harness} s={s} onChanged={() => setChanged(count => count + 1)} />
      <VoiceSettingsCard />
      <section className="settings-card">
        <h2>Appearance</h2>
        <div className="theme-grid" role="radiogroup" aria-label="Theme">
          {THEMES.map(item => (
            <button key={item.id} type="button" role="radio" aria-checked={theme === item.id} className="theme-card" onClick={() => onTheme(item.id)}>
              <span className="theme-swatch" aria-hidden="true">{item.swatch.map(colour => <i key={colour} style={{ background: colour }} />)}</span>
              <strong>{item.label}</strong><small>{item.description}</small>
            </button>
          ))}
        </div>
        <small className="faint">Stored on this computer. The moon button in the rail switches between each theme’s light and dark versions.</small>
      </section>
      {s.settings.data && <>
        <section className="settings-card">
          <h2>Agent</h2>
          <DefaultModel key={changed} harness={harness} s={s} />
          <NumberSetting s={s} ns="agent-loop" path="maxParallelToolCalls" label="Parallel tool calls" hint="How many tools one step may run at once." />
          <NumberSetting s={s} ns="subagent" path="maxActiveSubagents" label="Helper agents at once" hint="Agents the main agent may delegate to in parallel." />
          <NumberSetting s={s} ns="subagent" path="maxDepth" label="Delegation depth" hint="How many levels of helper agents are allowed." />
        </section>
        <section className="settings-card">
          <h2>Commands</h2>
          <NumberSetting s={s} ns="bash-sandbox" path="timeoutMs" scale={1000} unit="s" label="Default time limit" hint="Commands stop after this unless the agent asks for longer." />
          <NumberSetting s={s} ns="bash-sandbox" path="maxTimeoutMs" scale={1000} unit="s" label="Longest time limit" hint="The most a command may ever run." />
          <NumberSetting s={s} ns="bash-sandbox" path="maxOutputBytes" scale={1000} unit="KB" label="Output kept per command" hint="Longer output is saved to a file instead." />
        </section>
        <details className="settings-card advanced">
          <summary><h2>Advanced configuration</h2><small>Every value Sarvam Harness exposes, by plugin.</small></summary>
          <div className="toolbar"><span className="grow" /><SearchBox value={query} onChange={setQuery} placeholder="Filter sections" /></div>
          {advanced.map((view: any) => <Namespace key={view.ns} view={view} writable={s.writable} mutate={s.mutate} />)}
        </details>
      </>}
    </Page>
  )
}
