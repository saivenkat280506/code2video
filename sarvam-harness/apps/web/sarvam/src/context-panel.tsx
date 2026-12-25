/** The Context tab: how full the context window is, the Sarvam account, and what this chat has loaded. */
import { useEffect, useRef } from 'react'
import { call, useLoad, useSource, type Harness } from './harness.ts'
import { BILLING_URL, compactNumber, spend } from './account.ts'
import { PLATFORM, titleOf } from './manage.tsx'
import { PERMISSIONS, useProjection, useSessionBinding } from './computer-access.tsx'
import { Status, useAction } from './ui.tsx'

const PARTS = [['systemTokens', 'System', 'system'], ['toolsTokens', 'Tools', 'tools'], ['messageTokens', 'Messages', 'messages']] as const

/** Bar segments share the provider's used figure in proportion to the estimates, so they never exceed it. */
function ContextWindow({ pressure, breakdown, sarvam }: { pressure: any; breakdown: any; sarvam: boolean }) {
  const parts = PARTS.map(([key, label, id]) => ({ label, id, tokens: Math.max(0, breakdown?.[key] ?? 0) }))
  const estimate = parts.reduce((sum, part) => sum + part.tokens, 0)
  const reported: number | undefined = pressure?.projectedTokens ?? pressure?.pressureTokens
  const used = Math.max(0, reported ?? estimate)
  const size: number | undefined = pressure?.contextWindow ?? (sarvam ? 128_000 : undefined)
  const filled = size ? Math.min(1, used / size) : 0
  const free = size ? Math.max(0, size - used) : undefined
  return (
    <>
      <p>{compactNumber(used)} of {size ? compactNumber(size) : 'unknown'} tokens{size ? ` · ${Math.round(filled * 100)}% full` : ''}</p>
      <div className="context-bar" role="img" aria-label={size ? `Context ${Math.round(filled * 100)}% full` : 'Context window size unknown'}>
        {estimate > 0
          ? parts.map(part => <i key={part.id} data-part={part.id} style={{ width: `${filled * 100 * part.tokens / estimate}%` }} />)
          : <i data-part="messages" style={{ width: `${filled * 100}%` }} />}
      </div>
      <ul className="context-legend">
        {parts.map(part => <li key={part.id}><i data-part={part.id} />{part.label}<span>{breakdown ? `${compactNumber(part.tokens)} estimated` : 'not yet known'}</span></li>)}
        <li><i data-part="free" />Free<span>{free === undefined ? 'unknown' : compactNumber(free)}</span></li>
      </ul>
      {breakdown && reported !== undefined && (
        <small>The parts are estimates and may not add up to the {compactNumber(used)} tokens in use.</small>
      )}
    </>
  )
}

/** One expandable list of loaded items; its failure stays inside it. */
function Loaded({ title, link, load }: {
  title: string
  link?: string
  load(signal: AbortSignal): Promise<{ name: string; note?: string }[]>
}) {
  const abort = useRef<AbortController>(undefined)
  const items = useLoad(() => { abort.current?.abort(); abort.current = new AbortController(); return load(abort.current.signal) }, [])
  useEffect(() => () => abort.current?.abort(), [])
  return (
    <details className="loaded">
      <summary>{title} ({items.error ? 'failed' : items.data?.length ?? '…'})</summary>
      <Status loading={items.loading} error={items.error} empty={items.data?.length === 0 && 'None.'} />
      {items.data && items.data.length > 0 && <ul>{items.data.map((item, index) => <li key={`${item.name}-${index}`}>{item.name}{item.note && <small> {item.note}</small>}</li>)}</ul>}
      {link && <a className="link-button" href={link}>Manage {title.toLowerCase()}</a>}
    </details>
  )
}

function Details({ harness, sessionId, session }: { harness: Harness; sessionId: string; session: any }) {
  const pressure = useProjection(session, 'contextPressure')
  const breakdown = useProjection(session, 'contextBreakdown')
  const usage = useProjection(session, 'tokenUsage')
  const model = useProjection(session, 'modelSelection')
  const permission = useProjection(session, 'permissions')
  const sessions = useSource<any>(harness.sessions.list)
  const workspaces = useSource<any>(harness.workspaces.list)
  const models = useLoad<any>(() => call(harness.remote.session.modelCatalog()), [harness])
  const presets = useLoad<any>(() => call(harness.remote.permissionPresets.catalog()), [harness])
  const key = useLoad<any>(async () => (await call<any>(harness.remote.credentials.describe(['SARVAM_API_KEY']))).SARVAM_API_KEY, [harness])
  const compact = useAction()
  const target = model?.next ?? model?.lastUsed ?? models.data?.default
  const sarvam = /sarvam/i.test(`${target?.provider ?? ''} ${target?.model ?? ''}`)
  const { input, cached, output, rupees } = spend(usage)
  const folder = workspaces.items.find((item: any) => item.sessionIds.includes(sessionId))
  const preset: string | undefined = permission?.currentValue ?? presets.data?.defaultPreset
  return (
    <>
      <section>
        <h2>Context window</h2>
        <ContextWindow pressure={pressure} breakdown={breakdown} sarvam={sarvam} />
      </section>
      <section>
        <h2>This chat so far</h2>
        <p>{compactNumber(input)} input, {compactNumber(cached)} cached, {compactNumber(output)} output tokens</p>
        {sarvam && <p>≈ ₹{rupees} estimate at list prices</p>}
        <button className="button" disabled={compact.busy || sessions.byId[sessionId]?.running} onClick={() => void compact.run(() => call(session.command('/compact')))}>Compact history</button>
        <Status error={compact.error} />
      </section>
      <section>
        <h2>Sarvam account</h2>
        <Status loading={key.loading} error={key.error} />
        {key.data && <p>{key.data.configured ? `API key configured ${key.data.masked ?? ''}${key.data.source === 'env' ? ' from the environment' : ''}` : 'API key not configured.'}</p>}
        <p>Sarvam has no API for your credit balance.</p>
        <a className="link-button" href={BILLING_URL} target="_blank" rel="noreferrer">See spend and credits ↗</a>
      </section>
      <section>
        <h2>This chat</h2>
        <dl>
          <dt>Folder</dt><dd>{folder?.path ?? 'Not listed'}</dd>
          <dt>Model</dt><dd>{target ? `${target.model} (${target.provider})` : 'Unknown'}</dd>
          <dt>Permission mode</dt><dd>{preset ? PERMISSIONS[preset]?.[0] ?? preset : 'Unknown'}</dd>
        </dl>
        <Status error={models.error ?? presets.error} />
      </section>
      <section>
        <h2>Loaded for this chat</h2>
        <Loaded title="Commands" load={async () => (await call<any[]>(harness.remote.commands.list(sessionId))).map(item => ({ name: `/${item.name}`, note: item.description }))} />
        <Loaded title="Skills" link="#/skills" load={async () => (await call<any>(harness.remote.skills.list({ sessionId }))).skills.map((item: any) => ({ name: item.name, note: item.description }))} />
        <Loaded title="Tool servers" link="#/connectors" load={async (signal) => {
          // The watch stream's first value is the current list.
          for await (const list of harness.remote.mcpManager.watch(signal)) return (list as any[]).map(server => ({ name: server.name, note: server.status.state.replace(/-/g, ' ') }))
          return []
        }} />
        <Loaded title="Plugins" link="#/plugins" load={async () => (await call<any[]>(harness.remote.pluginManager.listBundles()))
          .filter(bundle => bundle.enabled && !PLATFORM.test(bundle.name)).map(bundle => ({ name: titleOf(bundle) }))} />
      </section>
    </>
  )
}

export function ContextPane({ harness, sessionId }: { harness: Harness; sessionId: string }) {
  const binding = useSessionBinding(harness, sessionId)
  return (
    <div className="panel-body">
      <Status loading={binding.loading} error={binding.error} />
      {binding.data && <Details harness={harness} sessionId={sessionId} session={binding.data.session} />}
    </div>
  )
}
