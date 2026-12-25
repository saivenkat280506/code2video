/** The Computer tab: what the agent can do on this computer, and the optional computer-use permissions. */
import { useMemo, useState, type ReactNode } from 'react'
import { call, useLoad, useSource, type Harness } from './harness.ts'
import { Status, useAction } from './ui.tsx'

const BUNDLE = '@deepseek-ai/dsh-cua-bundle'

/** The retained Session behind a chat. */
export const useSessionBinding = (harness: Harness, sessionId: string) =>
  useLoad<any>(() => harness.open(sessionId).ready, [harness, sessionId])

/** The live value of one Session projection. */
export const useProjection = (session: any, key: string) => useSource<any>(useMemo(() => session.projections.faceOf(key), [session, key]))

/** Permission presets in plain words, named as the composer names them. */
export const PERMISSIONS: Record<string, readonly [string, string]> = {
  'read-only': ['Ask before edits', 'The agent can read files. It asks you before it changes anything.'],
  'workspace-write': ['Edit this folder', "The agent can edit files in this chat's folder. It asks you for anything else."],
  'danger-full-access': ['Full access', 'The agent can run anything on this computer without asking.'],
  auto: ['Auto review', 'A model checks each action against your request.'],
}

const MAC_PERMISSIONS = [['accessibility', 'Accessibility', 'Lets the agent click and type in apps.'], ['screenRecording', 'Screen recording', 'Lets the agent see what is on screen.']] as const

function Mode({ session, harness }: { session: any; harness: Harness }) {
  const permission = useProjection(session, 'permissions')
  const catalog = useLoad<any>(() => call(harness.remote.permissionPresets.catalog()), [harness])
  const preset: string | undefined = permission?.currentValue ?? catalog.data?.defaultPreset
  const [name, explanation] = (preset && PERMISSIONS[preset]) || [preset ?? 'Unknown', '']
  return (
    <>
      <Status error={catalog.error} />
      <p><strong>{name}</strong></p>
      {explanation && <p>{explanation}</p>}
      <small>Change the permission mode in the message box.</small>
    </>
  )
}

/** Native permissions and per-app decisions, read from the mounted computer-use Remote. */
function Access({ cua }: { cua: any }) {
  const system = useLoad<any>(() => call(cua.systemStatus()), [cua])
  const apps = useLoad<any>(() => call(cua.applications()), [cua])
  const action = useAction()
  const refresh = () => Promise.all([system.reload(), apps.reload()])
  const act = (run: () => PromiseLike<any>) => void action.run(async () => { try { await call(run()) } finally { await refresh() } })
  const list = (title: string, items: any[] | undefined, empty: string, button: (app: any) => ReactNode) => items && (
    <>
      <h3>{title}</h3>
      {items.length === 0 && <small>{empty}</small>}
      {items.map(app => <div key={app.id} className="panel-row"><span>{app.name}</span>{button(app)}</div>)}
    </>
  )
  const status = system.data
  return (
    <>
      <div className="panel-row"><h3>Permissions</h3><button className="button" disabled={system.loading || apps.loading || action.busy} onClick={() => void refresh()}>Refresh</button></div>
      <Status loading={system.loading && !status} error={system.error} />
      <Status error={action.error} />
      {status?.platform === 'darwin' && MAC_PERMISSIONS.map(([id, label, hint]) => (
        <div key={id} className="panel-row">
          <span><strong>{label}: {status[id] ? 'Granted' : 'Not granted'}</strong><small>{hint}</small></span>
          {!status[id] && <button className="button" disabled={action.busy} onClick={() => act(() => cua.requestPermission(id, 'en'))}>Request</button>}
          <button className="button" disabled={action.busy} onClick={() => act(() => cua.openSettings(id, 'en'))}>Open settings</button>
        </div>
      ))}
      {status?.platform === 'windows' && <p>Screen capture {status.captureAvailable ? 'is' : 'is not'} available.{status.sessionLocked ? ' The Windows session is locked.' : ''}{status.elevated ? ' The helper runs as administrator.' : ''}</p>}
      <Status loading={apps.loading && !apps.data} error={apps.error} />
      {apps.data && !apps.data.persistentAvailable && <small>Decisions cannot be saved permanently in this profile.</small>}
      {list('Allowed apps', apps.data?.allowedApps, 'No saved app access.', app => (
        <button className="button" disabled={action.busy} onClick={() => { if (window.confirm(`Remove the agent's access to ${app.name}?`)) act(() => cua.revoke(app.id)) }}>Revoke</button>
      ))}
      {list('Blocked apps', apps.data?.blockedApps, 'No refused apps.', app => (
        <button className="button" disabled={action.busy} onClick={() => act(() => cua.retryApproval(app.id))}>Ask again</button>
      ))}
    </>
  )
}

function ComputerUse({ harness }: { harness: Harness }) {
  const bundles = useLoad<any[]>(() => call(harness.remote.pluginManager.listBundles()), [harness])
  const cua = useSource<any>(harness.computer)
  const [notice, setNotice] = useState('')
  const action = useAction()
  const bundle = bundles.data?.find(item => item.name === BUNDLE)
  const enable = (enabled: boolean) => void action.run(async () => {
    setNotice('')
    const result = await call<any>(harness.remote.pluginManager.setBundleEnabled(BUNDLE, enabled))
    if (result.application === 'failed') throw new Error(result.error?.message ?? result.packageResult?.output?.split('\n').slice(-3).join(' ') ?? 'The change failed.')
    setNotice(result.application === 'restart-required' ? 'Saved. Restart Sarvam Harness to apply it.' : 'Saved.')
    await bundles.reload()
  })
  const locked = action.busy || bundle?.readOnlyReason !== undefined
  return (
    <>
      <Status loading={bundles.loading && !bundles.data} error={bundles.error ?? action.error} />
      {notice && !action.error && <p className="status ok">{notice}</p>}
      {bundles.data && !bundle && <p>Computer use is not available in this profile.</p>}
      {bundle && !bundle.enabled && <>
        <p>Computer use lets the agent see and control Mac apps. It is experimental.</p>
        <button className="button primary" disabled={locked} onClick={() => { if (window.confirm('Turn on computer use? It is experimental and lets the agent see and control Mac apps.')) enable(true) }}>Turn on</button>
      </>}
      {bundle?.enabled && <>
        <div className="panel-row"><span>Computer use is on (experimental).</span><button className="button" disabled={locked} onClick={() => enable(false)}>Turn off</button></div>
        {cua ? <Access cua={cua} /> : <p className="status">Loading… If this does not change, a restart may be needed.</p>}
      </>}
    </>
  )
}

export function ComputerPane({ harness, sessionId }: { harness: Harness; sessionId: string }) {
  const binding = useSessionBinding(harness, sessionId)
  return (
    <div className="panel-body">
      <p>What the agent can do on this computer.</p>
      <section>
        <h2>Permission mode</h2>
        <Status loading={binding.loading} error={binding.error} />
        {binding.data && <Mode harness={harness} session={binding.data.session} />}
      </section>
      <section>
        <h2>Computer use</h2>
        <ComputerUse harness={harness} />
      </section>
    </div>
  )
}
