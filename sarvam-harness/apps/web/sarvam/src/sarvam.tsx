/** Sarvam model catalogue and the usage this browser recorded. */
import { useMemo, useState } from 'react'
import { Empty, Page, Tabs } from './ui.tsx'
import { Icon } from './icons.tsx'
import { Flower } from './marks.tsx'
import { clearUsage, readUsage } from './usage.ts'
import { Dropdown, plain } from './dropdown.tsx'

export const DOCS = 'https://docs.sarvam.ai'
export const go = (to: string) => { window.location.hash = `/${to}` }

const CATALOGUE = [
  { id: 'sarvam-105b', name: 'Sarvam 105B', kind: 'chat', tone: 'green', badge: 'Chat', points: ['Runs Cowork chats and agents', 'Tool use: commands, files, search', '128K context window', 'Indian languages and English'], route: '' },
  { id: 'bulbul:v3', name: 'Bulbul v3', kind: 'tts', tone: 'orange', badge: 'Text to speech', points: ['12 voices', '11 languages', 'Pace control', 'WAV output'], route: 'sarvam/speech' },
  { id: 'saaras:v4', name: 'Saaras v4', kind: 'stt', tone: 'blue', badge: 'Speech to text', points: ['Transcribe, translate, code-mix', 'Transliterate and verbatim modes', 'Automatic language detection', 'Clips under 30 seconds'], route: 'sarvam/transcribe' },
  { id: 'sarvam-translate:v1', name: 'Sarvam Translate', kind: 'translate', tone: 'pink', badge: 'Translation', points: ['Between Indian languages and English', 'Up to 2,000 characters a request'], route: 'sarvam/translate' },
  { id: 'doc-ai', name: 'Document Intelligence', kind: 'docs', tone: 'orange', badge: 'Documents', points: ['PDF, images and DOCX', 'Up to 20 pages', 'Text in reading order'], route: 'sarvam/documents' },
] as const

export function Catalogue() {
  const [kind, setKind] = useState<string>('all')
  const shown = CATALOGUE.filter(model => kind === 'all' || model.kind === kind)
  return (
    <Page title="Model Catalogue" actions={<a className="button" href={`${DOCS}/api-reference-docs`} target="_blank" rel="noreferrer">Documentation ↗</a>}>
      <h2 className="section first">Featured models</h2>
      <div className="grid two">
        {CATALOGUE.slice(0, 2).map(model => <ModelCard key={model.id} model={model} />)}
      </div>
      <div className="toolbar spaced"><Tabs label="Category" value={kind} onChange={setKind} options={[['all', 'All'], ['chat', 'Chat'], ['stt', 'Speech to text'], ['tts', 'Text to speech'], ['docs', 'Document intelligence'], ['translate', 'Translation']]} /></div>
      <div className="grid two">{shown.map(model => <ModelCard key={model.id} model={model} />)}</div>
    </Page>
  )
}

function ModelCard({ model }: { model: (typeof CATALOGUE)[number] }) {
  return (
    <article className="card model">
      <header><span className="model-name"><Flower tone={model.tone} size={26} /> <strong>{model.name}</strong></span><span className="badge soft">{model.badge}</span></header>
      <ul className="points">{model.points.map(point => <li key={point}><Icon name="check" size={13} /> {point}</li>)}</ul>
      <footer><code className="faint">{model.id}</code><button className="button" onClick={() => go(model.route)}>Try model</button></footer>
    </article>
  )
}

export function Usage({ scope }: { scope?: string[] }) {
  const [version, setVersion] = useState(0)
  const [days, setDays] = useState('30')
  const records = useMemo(
    () => readUsage().filter(record =>
      (!scope || scope.includes(record.service)) && record.time > Date.now() - Number(days) * 86_400_000),
    [version, days, scope],
  )
  const services = useMemo(() => {
    const map = new Map<string, { amount: number; unit: string; requests: number }>()
    for (const record of records) {
      const entry = map.get(record.service) ?? { amount: 0, unit: record.unit, requests: 0 }
      entry.amount += record.amount; entry.requests++
      map.set(record.service, entry)
    }
    return [...map.entries()].sort((a, b) => b[1].requests - a[1].requests)
  }, [records])
  const daily = useMemo(() => {
    const buckets = Array.from({ length: Number(days) }, () => 0)
    for (const record of records) {
      const age = Math.floor((Date.now() - record.time) / 86_400_000)
      if (age < buckets.length) buckets[buckets.length - 1 - age]!++
    }
    return buckets
  }, [records, days])
  const peak = Math.max(1, ...daily)
  return (
    <Page title="Usage" actions={<a className="button" href="https://indus.sarvam.ai/usage" target="_blank" rel="noreferrer">Spend and credits ↗</a>}>
      <div className="toolbar">
        <Dropdown label="Period" icon={<Icon name="clock" size={13} />} value={days} onChange={setDays} options={plain([['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days']])} />
        <span className="grow" />
        <button className="button" disabled={records.length === 0} onClick={() => { if (window.confirm('Clear the usage recorded in this browser?')) { clearUsage(); setVersion(version + 1) } }}>Clear</button>
      </div>
      <div className="grid two">
        <div className="card stat"><span>Requests from Sarvam Harness</span><strong>{records.length}</strong></div>
        <div className="card stat"><span>Services used</span><strong>{services.length}</strong></div>
      </div>
      <h2 className="section">Usage breakdown</h2>
      {services.length === 0 ? <Empty icon="clock" title="No usage yet" text="Requests you make from the Studio and playground pages in this browser appear here. Billing and credits are in your Sarvam account." />
        : <table className="table">
          <thead><tr><th>Service</th><th>Quantity</th><th>Share of requests</th><th className="right">Requests</th></tr></thead>
          <tbody>{services.map(([name, entry]) => {
            const share = entry.requests / records.length
            return <tr key={name}><td>{name}</td><td>{entry.amount.toLocaleString()} {entry.unit}</td><td><span className="meter"><i style={{ width: `${share * 100}%` }} /></span> {(share * 100).toFixed(1)}%</td><td className="right">{entry.requests}</td></tr>
          })}</tbody>
        </table>}
      {records.length > 0 && <>
        <h2 className="section">Requests per day</h2>
        <div className="card chart" role="img" aria-label="Requests per day">{daily.map((count, index) => <i key={index} title={`${count} requests`} style={{ height: `${(count / peak) * 100}%` }} />)}</div>
      </>}
      <p className="fine left">Counted in this browser only. Spend, credits and billing live in your Sarvam account.</p>
    </Page>
  )
}
