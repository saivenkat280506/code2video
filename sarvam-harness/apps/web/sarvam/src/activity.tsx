/** The work panel's Activity tab: what the agent is running and has run in this chat. */
import { useMemo, useState } from 'react'
import { useLoad, useSource, type Harness } from './harness.ts'
import { buildJobs, buildTranscript, toolSummary, type Row } from './transcript.ts'
import { Icon } from './icons.tsx'
import { FlowerSpinner } from './marks.tsx'
import { Status, useAction } from './ui.tsx'
import { SessionImages, Thumbnails } from './image-view.tsx'
import { openFile } from './viewer-store.ts'

type Tool = Extract<Row, { kind: 'tool' }>

const statusOf = (row: Tool) => row.running ? 'Running' : row.failed ? 'Failed' : row.result === undefined ? 'Stopped' : 'Done'

function Call({ row }: { row: Tool }) {
  const [open, setOpen] = useState(false)
  const { args, icon, subject, file } = toolSummary(row)
  const status = statusOf(row)
  return (
    <li className={`activity-item ${status.toLowerCase()}`}>
      <div className="file-row">
        <button type="button" className="activity-head" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={icon} size={14} /><strong>{row.name}</strong><code>{subject}</code>
          <span className="grow" />
          {row.running && <FlowerSpinner size={12} />}<small>{status}</small>
        </button>
        {file && <button type="button" className="icon-button" aria-label={`Open ${file}`} title="Open file" onClick={() => openFile(file)}><Icon name="file" size={14} /></button>}
      </div>
      {row.images && <Thumbnails images={row.images} />}
      {open && <div className="activity-body">
        <small>Input</small>
        <pre>{Object.keys(args).length > 0 ? JSON.stringify(args, null, 2) : row.args || '(none)'}</pre>
        <small>Output</small>
        <pre>{row.result === undefined ? (row.running ? 'Waiting…' : '(none)') : row.result || '(no output)'}</pre>
      </div>}
    </li>
  )
}

export function ActivityPane({ harness, sessionId }: { harness: Harness; sessionId: string }) {
  const binding = useLoad<any>(() => harness.open(sessionId).ready, [harness, sessionId])
  const events = useSource<any>(binding.data?.eventSource)
  const snapshot = useSource<any>(binding.data?.session)
  const action = useAction()
  const { calls, jobs } = useMemo(() => {
    const entries = events?.entries ?? []
    const rows = buildTranscript(entries).filter((row): row is Tool => row.kind === 'tool').reverse()
    // Running calls first, otherwise newest first.
    return { calls: rows.sort((a, b) => Number(b.running) - Number(a.running)), jobs: buildJobs(entries).reverse() }
  }, [events])
  const running = calls.filter(row => row.running).length + jobs.filter(job => job.status === 'running').length
  return (
    <SessionImages.Provider value={{ harness, sessionId }}>
      <div className="panel-body activity">
        <Status loading={binding.loading} error={binding.error ?? action.error} />
        {binding.data && <p className="status" role="status">{running > 0 ? `${running} running` : 'Nothing running'} · {calls.length} tool {calls.length === 1 ? 'call' : 'calls'}</p>}
        {jobs.length > 0 && <>
          <h3>Background jobs</h3>
          <ul>{jobs.map(job => (
            <li key={job.id} className={`activity-item ${job.status === 'running' ? 'running' : job.status === 'completed' ? 'done' : 'failed'}`}>
              <div className="activity-head">
                <Icon name={job.kind === 'subagent' ? 'agent' : 'terminal'} size={14} /><strong>{job.kind}</strong><code title={job.label}>{job.label}</code>
                <span className="grow" />
                {job.status === 'running' && <FlowerSpinner size={12} />}<small title={job.detail}>{job.status}</small>
              </div>
            </li>
          ))}</ul>
          <h3>Tool calls</h3>
        </>}
        <ul>{calls.map(row => <Call key={row.key} row={row} />)}</ul>
        {snapshot?.hasMore && <button type="button" className="button" disabled={snapshot.loadingOlder} onClick={() => void action.run(() => binding.data.session.loadOlder())}>Load earlier activity</button>}
      </div>
    </SessionImages.Provider>
  )
}
