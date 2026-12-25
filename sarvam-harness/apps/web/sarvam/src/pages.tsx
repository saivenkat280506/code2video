/** Skills and agents. */
import { useMemo, useState } from 'react'
import { call, useLoad, useSource, type AttachedDocument, type Harness } from './harness.ts'
import { Empty, Page, SearchBox, Status, Tabs, useAction } from './ui.tsx'
import { Flower, toneOf, type Tone } from './marks.tsx'
import { Composer } from './chat.tsx'
import { Icon } from './icons.tsx'
import { useFolderPicker } from './folder-picker.tsx'

/** Skills depend on a chat's folder; the most recent chat stands in for "here", optionally among `within`. */
export function latestSession(harness: Harness, within?: readonly string[]): string | undefined {
  const list = harness.sessions.list.getSnapshot()
  return list.ids.map((id: string) => list.byId[id])
    .filter((item: any) => !item.parentId && (!within || within.includes(item.id)))
    .sort((a: any, b: any) => b.updatedAt - a.updatedAt)[0]?.id
}

export function Skills({ harness, onDraft }: { harness: Harness; onDraft(text: string): void }) {
  const list = useSource<any>(harness.sessions.list)
  const sessionId = useMemo(() => latestSession(harness), [harness, list.ids.length])
  const skills = useLoad<any>(() => sessionId
    ? call(harness.remote.skills.list({ sessionId }))
    : Promise.resolve({ skills: [] }), [harness, sessionId])
  const [tab, setTab] = useState<'all' | 'auto' | 'manual'>('all')
  const [query, setQuery] = useState('')
  const rows = (skills.data?.skills ?? [])
    .filter((skill: any) => tab === 'all' || (tab === 'auto') === skill.modelInvocable)
    .filter((skill: any) => `${skill.name} ${skill.description}`.toLowerCase().includes(query.toLowerCase()))
  return (
    <Page title="Skills" actions={<button className="button primary" onClick={() => onDraft('Help me create a new skill. It should ')}><Icon name="plus" /> New skill</button>}>
      <div className="toolbar">
        <Tabs label="Skills" value={tab} onChange={value => setTab(value as typeof tab)} options={[['all', 'All'], ['auto', 'Used automatically'], ['manual', 'Run by name']]} />
        <span className="grow" />
        <SearchBox value={query} onChange={setQuery} placeholder="Search skills" />
      </div>
      <Status loading={skills.loading && !skills.data} error={skills.error} />
      {skills.data && rows.length === 0 && (skills.data.skills.length === 0
        ? <Empty icon="skill" title="No skills yet" text="Skills are reusable instructions the agent loads when a task needs them."><button className="button primary" onClick={() => onDraft('Help me create a new skill. It should ')}>Create a skill</button></Empty>
        : <p className="status">No skill matches.</p>)}
      <div className="grid two">
        {rows.map((skill: any) => (
          <article key={skill.name} className="card skill">
            <header><strong>{skill.name}</strong><button className="link-button" onClick={() => onDraft(`/${skill.name} `)}>Use</button></header>
            <span className="clamp">{skill.description}</span>
            <footer><small>{skill.modelInvocable ? 'Used automatically when relevant' : 'Run with /' + skill.name}</small></footer>
          </article>
        ))}
      </div>
    </Page>
  )
}

/** Readable names for the harness's built-in presets. */
const KNOWN: Record<string, [string, string, Tone]> = {
  standard: ['Coding agent', 'The everyday agent: reads and edits files, runs commands, searches and plans.', 'green'],
  ptc: ['Scripting agent', 'Writes small programs that call several tools at once, for bulk or data-heavy work.', 'blue'],
  minimal: ['Lightweight agent', 'A small set of tools for quick questions and simple edits.', 'orange'],
  cordis: ['Sarvam Harness developer', 'Inspects and changes Sarvam Harness itself and its plugins.', 'pink'],
}
export const presetName = (preset: any): string =>
  preset.name && preset.name !== preset.id ? preset.name : KNOWN[preset.id]?.[0] ?? preset.id
export const presetDescription = (preset: any): string => preset.broken ?? preset.description ?? KNOWN[preset.id]?.[1] ?? 'No description.'
export const presetTone = (preset: any): Tone => KNOWN[preset.id]?.[2] ?? toneOf(preset.id)

const TEMPLATES: readonly [string, string, Tone, string][] = [
  ['Changelog Reporter', 'Reads merged changes in a repository and writes a dated changelog.', 'orange', 'Engineering'],
  ['Code Reviewer', 'Reviews a change for bugs and risky patterns, and ranks what it finds by severity.', 'blue', 'Engineering'],
  ['Presentation Builder', 'Turns notes into a narrative slide deck a senior audience can follow.', 'pink', 'Design'],
]

export function Agents({ harness, onDraft }: { harness: Harness; onDraft(text: string): void }) {
  const presets = useLoad<any>(() => call(harness.remote.agentPresets.list()), [harness])
  const [query, setQuery] = useState('')
  const [templates, setTemplates] = useState(true)
  const rows = (presets.data?.presets ?? []).filter((preset: any) => `${presetName(preset)} ${presetDescription(preset)}`.toLowerCase().includes(query.toLowerCase()))
  const create = (name?: string, text?: string) => onDraft(name ? `Create a new agent preset called "${name}". It ${text!.charAt(0).toLowerCase()}${text!.slice(1)} Ask me anything you need first.` : 'Help me create a new agent preset for ')
  return (
    <Page title="Agents" heading="Agents" lead="Agents are AI teammates with their own tools and instructions. Start a chat with one to put it to work."
      actions={<button className="button primary" onClick={() => create()}><Icon name="plus" /> Create agent</button>}>
      <div className="toolbar"><Tabs label="Show" value="all" onChange={() => {}} options={[['all', 'All']]} /><span className="grow" /><SearchBox value={query} onChange={setQuery} placeholder="Search agents" /></div>
      {templates && (
        <section className="template-box">
          <header><strong>Get started with a template</strong><button className="icon-button" aria-label="Hide templates" onClick={() => setTemplates(false)}><Icon name="close" /></button></header>
          <div className="grid three">
            {TEMPLATES.map(([name, text, tone, category]) => (
              <button key={name} className="card agent" onClick={() => create(name, text)}>
                <Flower tone={tone} size={44} eyes />
                <strong>{name}</strong><span className="clamp">{text}</span>
                <footer><small><Icon name="folder" size={13} /> {category}</small></footer>
              </button>
            ))}
          </div>
        </section>
      )}
      <h2 className="section">Your agents</h2>
      <Status loading={presets.loading && !presets.data} error={presets.error} empty={presets.data && rows.length === 0 && 'No agent matches.'} />
      <div className="grid three">
        {rows.map((preset: any) => (
          <button key={preset.id} className="card agent" onClick={() => go(`agents/${encodeURIComponent(preset.id)}`)}>
            <Flower tone={presetTone(preset)} size={44} eyes />
            <strong>{presetName(preset)}</strong>
            <span className="clamp">{presetDescription(preset)}</span>
            <footer><small>{preset.isDefault ? 'Default agent' : 'Agent preset'}{preset.broken ? ' · unavailable' : ''}</small><Icon name="chevron" size={14} /></footer>
          </button>
        ))}
      </div>
    </Page>
  )
}

const go = (to: string) => { window.location.hash = `/${to}` }

export function AgentDetail({ harness, id }: { harness: Harness; id: string }) {
  const presets = useLoad<any>(() => call(harness.remote.agentPresets.list()), [harness])
  const list = useSource<any>(harness.sessions.list)
  const sessionId = useMemo(() => latestSession(harness), [harness, list.ids.length])
  const skills = useLoad<any>(() => sessionId
    ? call(harness.remote.skills.list({ sessionId }))
    : Promise.resolve({ skills: [] }), [harness, sessionId])
  const preset = presets.data?.presets.find((item: any) => item.id === id)
  const workspaces = useSource<any>(harness.workspaces.list)
  const chats = list.ids.map((sid: string) => list.byId[sid])
    .filter((item: any) => !item.blank && !item.parentId && !workspaces.archivedSessionIds.includes(item.id)
      && (item.projectionValues as any)?.agentPreset === id)
    .sort((a: any, b: any) => b.updatedAt - a.updatedAt).slice(0, 8)
  if (!preset) return <Page title="Agents"><Status loading={presets.loading} error={presets.error} empty={!presets.loading && 'This agent no longer exists.'} /></Page>
  const start = async (text: string, images: any[], documents: AttachedDocument[]) => {
    const created = await harness.sessions.create({ agentPreset: preset.id })
    await harness.send(created, text, images, 'queue', documents)
    go(`chat/${encodeURIComponent(created)}`)
  }
  return (
    <section className="page">
      <header className="bar"><span className="bar-title crumbs"><button className="link-button" onClick={() => go('agents')}>Agents</button> / {presetName(preset)}</span></header>
      <div className="agent-detail">
        <div className="agent-main">
          <div className="agent-hero"><Flower tone={presetTone(preset)} size={72} eyes /><h1>{presetName(preset)}</h1></div>
          <Composer autoFocus onSend={start} tray={<span className="agent-chip"><Flower tone={presetTone(preset)} size={14} /> {presetName(preset)}</span>} />
          <h2 className="section">Recent</h2>
          {chats.length === 0 ? <p className="status">No chats with this agent yet.</p> : <div className="list">{chats.map((chat: any) => (
            <button key={chat.id} className="row link-row" onClick={() => go(`chat/${encodeURIComponent(chat.id)}`)}><Icon name="chat" /><span className="item-text"><strong>{chat.displayTitle}</strong></span><Icon name="chevron" size={14} /></button>
          ))}</div>}
        </div>
        <aside className="agent-about">
          <h2>About agent</h2>
          <dl>
            <dt>Description</dt><dd>{presetDescription(preset)}</dd>
            <dt>Preset</dt><dd><code>{preset.id}</code></dd>
            <dt>Default</dt><dd>{preset.isDefault ? 'Yes, new chats use it' : 'No'}</dd>
          </dl>
          <h2>Connectors</h2>
          <button className="link-button" onClick={() => go('connectors')}><Icon name="link" /> Manage connectors</button>
          <h2>Skills</h2>
          {(skills.data?.skills ?? []).length === 0 ? <p className="status">No skills available.</p> : <ul className="skill-list">{skills.data.skills.map((skill: any) => <li key={skill.name}><Icon name="skill" size={14} /> {skill.name}</li>)}</ul>}
        </aside>
      </div>
    </section>
  )
}

/** Folders the agent can read; shown as the knowledge base in Cowork and as projects in Code. */
export function Folders({ harness, title, lead, emptyTitle, addLabel }: {
  harness: Harness
  title: string
  lead: string
  emptyTitle: string
  addLabel: string
}) {
  const workspaces = useSource<any>(harness.workspaces.list)
  const action = useAction()
  const picker = useFolderPicker(harness)
  const open = (workspaceId: string) => action.run(async () => go(`chat/${encodeURIComponent(await harness.sessions.create({ workspaceId }))}`))
  const add = (
    <>
      <button type="button" className="button" disabled={picker.waiting} onClick={picker.enterPath}>Enter a path…</button>
      <button type="button" className="button primary" title={addLabel} disabled={picker.waiting} onClick={picker.choose}><Icon name="plus" /> Choose folder…</button>
    </>
  )
  return (
    <Page title={title} actions={add}>
      {picker.view}
      <Status error={action.error} />
      {workspaces.items.length === 0
        ? <Empty icon="book" title={emptyTitle} text={lead}>{add}</Empty>
        : <>
          <p className="lead">{lead}</p>
          <div className="list">
            {workspaces.items.map((item: any) => (
              <div key={item.workspaceId} className="row">
                <Icon name="folder" />
                <div className="item-text"><strong>{item.title}</strong><span className="clamp one mono">{item.path}</span></div>
                <small>{item.sessionIds.length} chat{item.sessionIds.length === 1 ? '' : 's'}</small>
                <button className="button" disabled={action.busy} onClick={() => void open(item.workspaceId)}>New chat here</button>
                <button className="icon-button" aria-label={`Remove ${item.title}`} disabled={action.busy} onClick={() => {
                  if (window.confirm(`Remove "${item.title}" from the list? Its files and chats are kept.`)) void action.run(() => harness.workspaces.delete(item.workspaceId))
                }}><Icon name="trash" /></button>
              </div>
            ))}
          </div>
        </>}
    </Page>
  )
}
