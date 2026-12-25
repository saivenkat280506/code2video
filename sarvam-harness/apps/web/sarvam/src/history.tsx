/** Every past chat, grouped by last activity, with the archived ones kept restorable. */
import { useState, type ReactNode } from 'react'
import { useSource, type Harness } from './harness.ts'
import { Page, Status, useAction } from './ui.tsx'

const GROUPS = ['Today', 'Yesterday', 'Previous 7 days', 'Older'] as const

/** Which group a timestamp falls in, counted in calendar days of the local time zone. */
function groupOf(time: number) {
  const day = new Date()
  day.setHours(0, 0, 0, 0)
  if (time >= day.getTime()) return 'Today'
  day.setDate(day.getDate() - 1)
  if (time >= day.getTime()) return 'Yesterday'
  day.setDate(day.getDate() - 6)
  return time >= day.getTime() ? 'Previous 7 days' : 'Older'
}

export function History({ harness, row }: {
  harness: Harness
  /** The sidebar's chat row, so opening, renaming, duplicating and archiving behave the same here. */
  row(item: any, note: string): ReactNode
}) {
  const sessions = useSource<any>(harness.sessions.list)
  const workspaces = useSource<any>(harness.workspaces.list)
  const [query, setQuery] = useState('')
  const action = useAction()

  const text = query.trim().toLowerCase()
  const chats: any[] = sessions.ids.map((id: string) => sessions.byId[id])
    .filter((item: any) => !item.blank && !item.parentId && item.displayTitle.toLowerCase().includes(text))
    .sort((a: any, b: any) => b.updatedAt - a.updatedAt)
  const archived = new Set<string>(workspaces.archivedSessionIds)
  const live = chats.filter(item => !archived.has(item.id))
  const hidden = chats.filter(item => archived.has(item.id))

  const note = (item: any) => {
    const folder = workspaces.items.find((entry: any) => entry.sessionIds.includes(item.id))?.title
      ?? item.cwd?.split(/[\\/]/).filter(Boolean).pop()
    const date = new Date(item.updatedAt)
    const when = groupOf(item.updatedAt) === 'Today' || groupOf(item.updatedAt) === 'Yesterday'
      ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
      : date.toLocaleDateString()
    return folder ? `${folder} · ${when}` : when
  }

  return (
    <Page title="History">
      <input className="field" type="search" autoFocus placeholder="Search chat titles" aria-label="Search chat titles" value={query} onChange={event => setQuery(event.target.value)} />
      <Status error={action.error} />
      <Status loading={sessions.phase === 'pending'} empty={chats.length === 0 && (text ? 'No chat matches.' : 'No chats yet.')} />
      {GROUPS.map((group) => {
        const items = live.filter(item => groupOf(item.updatedAt) === group)
        return items.length > 0 && (
          <section key={group} className="history-group">
            <h2 className="section">{group}</h2>
            {items.map(item => row(item, note(item)))}
          </section>
        )
      })}
      {hidden.length > 0 && (
        <section className="history-group">
          <h2 className="section">Archived</h2>
          {hidden.map(item => (
            <div key={item.id} className="row">
              <div className="item-text"><strong>{item.displayTitle}</strong><span>{note(item)}</span></div>
              <button className="button" disabled={action.busy} onClick={() => void action.run(() => harness.workspaces.unarchiveSession(item.id))}>Restore</button>
            </div>
          ))}
        </section>
      )}
    </Page>
  )
}
