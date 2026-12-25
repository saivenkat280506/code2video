/** Model providers: each one's key and models, and adding an OpenAI-compatible service. */
import { useState } from 'react'
import { call, useLoad, type Harness } from './harness.ts'
import { SearchBox, Status, useAction } from './ui.tsx'
import { Credential, type useSettings } from './manage.tsx'

/** The settings section that holds routes added by the user; its adapter also lists models. */
const NS = 'llm-pi-ai'
const FIRST = ['sarvam-ai', 'groq']
const HINTS: Record<string, string> = {
  'sarvam-ai': 'Create one at indus.sarvam.ai. Used for Sarvam 105B, voice, translation and documents.',
  groq: 'Optional. Adds models hosted on Groq. Create one at console.groq.com.',
}
const ROUTE_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

const rank = (route: any): number => FIRST.indexOf(route.provider) + 1 || FIRST.length + 1

/** Every running provider route, and where its profile lives in the settings. */
export async function listRoutes(harness: Harness) {
  const [running, configurable] = await Promise.all([
    call<any[]>(harness.remote.llm.listProviders()),
    call<any[]>(harness.remote.llm.listConfigurableProviders()),
  ])
  const ids = new Set(running.map(item => item.id))
  const routes = configurable.filter(item => ids.has(item.provider) && item.provider !== 'deepseek-account')
    .sort((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName))
  return { routes, taken: [...ids, ...configurable.map(item => item.provider)] as string[] }
}

export const profileOf = (namespaces: readonly any[] | undefined, route: any): any =>
  route.settingsPath.reduce((value: any, key: string) => value?.[key], namespaces?.find(item => item.ns === route.settingsNs)?.value)

export function Providers({ harness, s, onChanged }: { harness: Harness; s: ReturnType<typeof useSettings>; onChanged(): void }) {
  const list = useLoad(() => listRoutes(harness), [harness, s.settings.data])
  const action = useAction()
  const [saved, setSaved] = useState(0)
  const namespaces = s.settings.data?.namespaces
  const current = s.view('agent-default-model')?.value
  return (
    <section className="settings-card">
      <h2>Providers</h2>
      <Status loading={list.loading && !list.data} error={list.error ?? action.error} />
      {list.data?.routes.map((route) => {
        const profile = profileOf(namespaces, route)
        const custom = route.declared && route.settingsNs === NS
        return (
          <div key={route.provider}>
            {profile?.apiKeyEnv && <Credential harness={harness} credential={profile.apiKeyEnv} label={`${route.displayName} API key`}
              hint={HINTS[route.provider] ?? 'Its models appear in the model menus once a key is saved.'}
              onSaved={() => { setSaved(saved + 1); onChanged() }} />}
            <Models harness={harness} route={route} profile={profile} saved={saved} busy={action.busy || !s.writable}
              current={current?.provider === route.provider ? current.model : undefined}
              onDefault={model => void action.run(async () => {
                await s.mutate('agent-default-model', [{ op: 'set', path: ['provider'], value: route.provider }, { op: 'set', path: ['model'], value: model }])
                onChanged()
              })}
              onRemove={custom ? () => {
                if (!window.confirm(`Remove ${route.displayName}?`)) return
                void action.run(async () => { await s.mutate(NS, [{ op: 'unset', path: ['providers', route.provider] }]); onChanged() })
              } : undefined} />
          </div>
        )
      })}
      {list.data && s.writable && <CustomProvider harness={harness} s={s} taken={list.data.taken} onAdded={onChanged} />}
    </section>
  )
}

/** One provider's models, loaded when first opened. */
function Models({ harness, route, profile, saved, current, busy, onDefault, onRemove }: {
  harness: Harness
  route: any
  profile: any
  saved: number
  current: string | undefined
  busy: boolean
  onDefault(model: string): void
  onRemove: (() => void) | undefined
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const models = useLoad<any[]>(async () => {
    if (!open) return []
    // A route that lists its own models serves exactly those; otherwise the installed catalog, which needs no key.
    if (profile?.models?.length) return profile.models
    return call(harness.remote.llm.discoverModels(NS, { provider: route.provider }))
  }, [harness, open, route.provider, profile])
  const usable = useLoad<boolean>(async () => !profile?.apiKeyEnv
    || (await call<any>(harness.remote.credentials.describe([profile.apiKeyEnv])))[profile.apiKeyEnv]?.configured === true,
  [harness, profile?.apiKeyEnv, saved])
  const text = query.trim().toLowerCase()
  const shown = (models.data ?? []).filter(model => `${model.id} ${model.name ?? ''}`.toLowerCase().includes(text))
  return (
    <details className="advanced-group" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{route.displayName} models{current && <code>default: {current}</code>}</summary>
      {open && (
        <>
          <SearchBox value={query} onChange={setQuery} placeholder={`Search ${route.displayName} models`} />
          <Status loading={models.loading} error={models.error} />
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            {shown.map(model => (
              <div key={model.id} className="setting-row">
                <div><strong>{model.name ?? model.id}</strong><small><code>{model.id}</code>{model.contextWindow ? ` · ${Math.round(model.contextWindow / 1000)}K context` : ''}</small></div>
                <button type="button" className="button" disabled={busy || !usable.data || model.id === current} onClick={() => onDefault(model.id)}>
                  {model.id === current ? 'Default' : 'Set default'}
                </button>
              </div>
            ))}
          </div>
          {onRemove && <button type="button" className="button" disabled={busy} onClick={onRemove}>Remove provider</button>}
        </>
      )}
    </details>
  )
}

/** Add any OpenAI-compatible service: list its models, store the route, then the key. */
function CustomProvider({ harness, s, taken, onAdded }: {
  harness: Harness
  s: ReturnType<typeof useSettings>
  taken: readonly string[]
  onAdded(): void
}) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const action = useAction()
  const add = () => action.run(async () => {
    const route = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    if (!ROUTE_PATTERN.test(route)) throw new Error('Start the name with an English letter.')
    if (taken.includes(route)) throw new Error(`A provider named "${route}" already exists. Use its key above or choose another name.`)
    const baseURL = url.trim()
    const apiKey = key.trim()
    const api = 'openai-completions'
    const found = await call<any[]>(harness.remote.llm.discoverModels(NS, { baseURL, api, apiKey }))
    if (found.length === 0) throw new Error('This service listed no models.')
    const keyRef = `${route.toUpperCase().replace(/-/g, '_')}_API_KEY`
    await s.mutate(NS, [{ op: 'set', path: ['providers', route], value: {
      displayName: name.trim(), apiKeyEnv: keyRef, api, baseURL,
      // Listings often omit sizes; assume a modest window rather than the adapter's 1M.
      defaultContextWindow: 128_000,
      models: found.map(model => ({
        id: model.id,
        ...model.name ? { name: model.name } : {},
        ...model.contextWindow ? { contextWindow: model.contextWindow } : {},
        ...model.inputModalities?.length ? { input: model.inputModalities.filter((kind: string) => kind === 'text' || kind === 'image') } : {},
      })),
    } }])
    await call(harness.remote.credentials.set(keyRef, apiKey))
    setName(''); setUrl(''); setKey('')
    onAdded()
  })
  return (
    <details className="advanced-group">
      <summary>Add a custom provider</summary>
      <p className="status">Any OpenAI-compatible service, such as a model router.</p>
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); void add() }}>
        <input className="field" placeholder="Name" aria-label="Provider name" value={name} onChange={event => setName(event.target.value)} />
        <input className="field" type="url" placeholder="Base URL, such as https://host/v1" aria-label="Base URL" value={url} onChange={event => setUrl(event.target.value)} />
        <input className="field" type="password" autoComplete="off" placeholder="API key" aria-label="Provider API key" value={key} onChange={event => setKey(event.target.value)} />
        <button className="button primary" disabled={!name.trim() || !url.trim() || !key.trim() || action.busy}>{action.busy ? 'Adding…' : 'Add'}</button>
      </form>
      <Status error={action.error} />
    </details>
  )
}
