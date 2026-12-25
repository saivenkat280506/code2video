import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { call, useLoad, useSource, type AttachedDocument, type Harness, type Pending } from './harness.ts'
import { buildTranscript, toolSummary, type Row } from './transcript.ts'
import { SessionImages, Thumbnails } from './image-view.tsx'
import { openFile } from './viewer-store.ts'
import { Icon } from './icons.tsx'
import { Markdown, useAction } from './ui.tsx'
import { Dropdown, languages, type Option } from './dropdown.tsx'
import { latestSession, presetName, presetTone } from './pages.tsx'
import { MissingFolder, useFolderPicker, useMissingFolder } from './folder-picker.tsx'
import { appCommandOf, appCommands, applySuggestion, defaultPick, withoutMention, mentionMatches, mentionQuery, slashMatches, slashQuery, type PanelTab, type Suggestion } from './composer-menu.ts'
import { PLATFORM, titleOf } from './manage.tsx'
import { Flower, FlowerSpinner, SarvamMark } from './marks.tsx'
import { parseDocument, transcribe, useRecorder } from './studio.tsx'
import { playWav, stopSpeaking, transcribeFile, useVoiceSettings } from './voice.ts'
import { VoiceMode } from './voice-mode.tsx'
import { LANGUAGES, studio } from '../../../../packages/client/ui-brand-official/src/client/studio/api.ts'
import { track } from './usage.ts'
import { BILLING_URL, compactNumber, outOfCredits, spend } from './account.ts'

interface Image { mediaType: string; data: string; name: string }

/** Line-level diff of one hunk, small enough to compute in the page. */
function diffLines(before: string | null, after: string) {
  const a = before === null ? [] : before.split('\n')
  const b = after.split('\n')
  if (a.length * b.length > 250_000) return [...a.map(text => ({ op: '-', text })), ...b.map(text => ({ op: '+', text }))]
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!)
  }
  const out: { op: string; text: string }[] = []
  let i = 0, j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push({ op: ' ', text: a[i]! }); i++; j++ }
    else if (j < b.length && (i === a.length || table[i]![j + 1]! > table[i + 1]![j]!)) out.push({ op: '+', text: b[j++]! })
    else out.push({ op: '-', text: a[i++]! })
  }
  return out
}

function Diffs({ diffs }: { diffs: { path: string; oldText: string | null; newText: string }[] }) {
  return (
    <div className="diffs">
      {diffs.map((diff, index) => (
        <div key={index} className="diff">
          <button type="button" className="diff-path file-link" title="Open file" onClick={() => openFile(diff.path)}>{diff.path}</button>
          <pre>{diffLines(diff.oldText, diff.newText).map((line, n) => <span key={n} className={`line op${line.op === '+' ? 'add' : line.op === '-' ? 'del' : ''}`}>{line.op} {line.text || ' '}</span>)}</pre>
        </div>
      ))}
    </div>
  )
}

function ToolCard({ row }: { row: Extract<Row, { kind: 'tool' }> }) {
  const summary = toolSummary(row)
  const diffs: any[] | undefined = Array.isArray(row.meta?.diffs) ? row.meta.diffs : undefined
  const counts = useMemo(() => {
    if (!diffs) return undefined
    let add = 0, del = 0
    for (const diff of diffs) for (const line of diffLines(diff.oldText, diff.newText)) { if (line.op === '+') add++; else if (line.op === '-') del++ }
    return { add, del }
  }, [diffs])
  const [open, setOpen] = useState(false)
  return (
    <div className={`tool${row.failed ? ' failed' : ''}${row.running ? ' running' : ''}`}>
      <div className="file-row">
        <button type="button" className="tool-head" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="tool-icon"><Icon name={summary.icon} size={14} /></span>
          <span className="tool-verb">{summary.verb}</span>
          {summary.subject && <code>{summary.subject}</code>}
          <span className="grow" />
          {counts && <span className="counts"><b className="add">+{counts.add}</b> <b className="del">−{counts.del}</b></span>}
          {row.running ? <FlowerSpinner size={13} /> : row.failed ? <span className="tool-failed">Failed</span> : null}
          <span className="chev"><Icon name="chevron" size={13} /></span>
        </button>
        {summary.file && <button type="button" className="icon-button" aria-label={`Open ${summary.file}`} title="Open file" onClick={() => openFile(summary.file!)}><Icon name="file" size={14} /></button>}
      </div>
      {row.images && <Thumbnails images={row.images} />}
      {open && (
        <div className="tool-body">
          {diffs ? <Diffs diffs={diffs} />
            : summary.command ? <pre className="console"><b>$ </b>{summary.command}{row.result ? `\n${row.result}` : ''}</pre>
              : <>
                {row.args && Object.keys(summary.args).length > 0 && <pre className="soft-pre">{JSON.stringify(summary.args, null, 2)}</pre>}
                {row.result !== undefined && <pre className="soft-pre">{row.result || '(no output)'}</pre>}
              </>}
        </div>
      )}
    </div>
  )
}

/** Bulbul speaks the script it is given; pick the language from the reply's script. */
const SCRIPTS: Array<[RegExp, string]> = [
  [/[\u0980-\u09FF]/, 'bn-IN'], [/[\u0A00-\u0A7F]/, 'pa-IN'], [/[\u0A80-\u0AFF]/, 'gu-IN'], [/[\u0B00-\u0B7F]/, 'od-IN'],
  [/[\u0B80-\u0BFF]/, 'ta-IN'], [/[\u0C00-\u0C7F]/, 'te-IN'], [/[\u0C80-\u0CFF]/, 'kn-IN'], [/[\u0D00-\u0D7F]/, 'ml-IN'], [/[\u0900-\u097F]/, 'hi-IN'],
]
export const languageOf = (text: string) => SCRIPTS.find(([pattern]) => pattern.test(text))?.[1] ?? 'en-IN'

/** Markdown reduced to the words a listener should hear. */
function spoken(markdown: string) {
  return markdown.replace(/```[\s\S]*?```/g, ' (code omitted) ').replace(/`([^`]*)`/g, '$1').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^[#>*\-\s]+/gm, '').replace(/[*_~|]/g, '').replace(/\n{2,}/g, '\n').trim()
}

function AssistantActions({ text, onTranslated }: {
  text: string
  onTranslated(value: { language: string; text: string } | undefined): void
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [target, setTarget] = useState('')
  const speak = async () => {
    if (state === 'playing') { stopSpeaking(); setState('idle'); return }
    setError(''); setState('loading')
    try {
      const words = spoken(text).slice(0, 2500)
      const language = languageOf(words)
      const reply = await studio<{ audios?: string[] }>('tts', { text: words, language, speaker: 'shubh', pace: 1 })
      if (!reply.audios?.[0]) throw new Error('No audio came back.')
      track('Text to speech', words.length, 'chars')
      setState('playing')
      // The shared player pauses voice mode's microphone while it speaks.
      await playWav(reply.audios[0])
      setState('idle')
    } catch (cause) { setState('idle'); setError((cause as Error).message || 'Could not read this reply aloud.') }
  }
  const translate = async (language: string) => {
    setTarget(language); setError('')
    if (!language) { onTranslated(undefined); return }
    try {
      const plain = spoken(text).slice(0, 2000)
      const reply = await studio<{ translated_text?: string }>('translate', { text: plain, source: languageOf(plain), target: language })
      track('Translate', plain.length, 'chars')
      onTranslated({ language, text: reply.translated_text ?? '' })
    } catch (cause) { setTarget(''); setError((cause as Error).message || 'Could not translate this reply.') }
  }
  return (
    <div className="message-actions">
      <button className="icon-button" aria-label="Copy reply" title={copied ? 'Copied' : 'Copy'} onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}><Icon name={copied ? 'check' : 'file'} size={15} /></button>
      <button className="icon-button" aria-label={state === 'playing' ? 'Stop reading' : 'Read aloud with Sarvam'} title={state === 'playing' ? 'Stop' : 'Read aloud'} disabled={state === 'loading'} onClick={() => void speak()}>{state === 'loading' ? <FlowerSpinner size={14} /> : <Icon name={state === 'playing' ? 'stop' : 'speaker'} size={15} />}</button>
      <Dropdown variant="small" label="Translate reply" icon={<Icon name="translate" size={13} />} placeholder="Translate" value={target}
        options={[...(target ? [{ value: '', label: 'Hide translation' }] : []), ...languages(LANGUAGES)]} onChange={value => void translate(value)} />
      {error && <span className="status error">{error}</span>}
    </div>
  )
}

function UserActions({ text, onResend }: { text: string; onResend?(): void }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="message-actions right">
      <button className="icon-button" aria-label="Copy message" title={copied ? 'Copied' : 'Copy'} onClick={() => navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}><Icon name={copied ? 'check' : 'file'} size={15} /></button>
      {onResend && <button className="icon-button" aria-label="Send again" title="Send again" onClick={onResend}><Icon name="send" size={15} /></button>}
    </div>
  )
}

function AssistantMessage({ row }: { row: Extract<Row, { kind: 'assistant' }> }) {
  const [translated, setTranslated] = useState<{ language: string; text: string }>()
  return (
    <div className="assistant-message">
      {row.reasoning && <details className="reasoning"><summary>{row.live && !row.text ? 'Thinking…' : 'Thought process'}</summary><div className="reasoning-text">{row.reasoning}</div></details>}
      {row.text.trim() && <Markdown text={row.text} />}
      {translated && <div className="translated"><small>{LANGUAGES.find(([code]) => code === translated.language)?.[1]} · Sarvam Translate</small><Markdown text={translated.text} /></div>}
      {row.text.trim() && !row.live && <AssistantActions text={row.text} onTranslated={setTranslated} />}
    </div>
  )
}

function Message({ row, onResend }: { row: Row; onResend?(text: string): void }) {
  if (row.kind === 'user') return (
    <div className="user-turn">
      <div className="user-message">{row.text}{row.images.length > 0 && <Thumbnails images={row.images} />}{row.documents.map(name => <small key={name} className="doc-note"><Icon name="file" size={12} /> {name}</small>)}</div>
      {row.text && <UserActions text={row.text} onResend={onResend && (() => onResend(row.text))} />}
    </div>
  )
  if (row.kind === 'tool') return <ToolCard row={row} />
  if (row.kind === 'notice') return <p className={`notice ${row.tone === 'error' ? 'error' : ''}`}>{row.text}</p>
  if (row.kind === 'context') return row.images.length > 0 ? <Thumbnails images={row.images} /> : null
  return <AssistantMessage row={row} />
}

function Approval({ item }: { item: Pending }) {
  return (
    <div className="ask" role="alertdialog" aria-label="Approval needed">
      <div className="ask-title"><Icon name="tool" /> Allow {item.request.toolName}?</div>
      <p>{item.request.displayReason?.en ?? item.request.reason ?? 'The agent needs your permission to continue.'}</p>
      <div className="ask-actions">
        <button className="button primary" onClick={() => item.resolve('allowed-once')}>Allow once</button>
        <button className="button" onClick={() => item.resolve('rejected')}>Reject</button>
      </div>
    </div>
  )
}

/** A permission request (for example computer-use access to an app): fixed actions, the lasting grant kept apart and confirmed. */
function Permission({ item, question }: { item: Pending; question: any }) {
  const intent = question.intent
  const answer = (label: string) => item.resolve({ answers: [{ id: question.id, selected: [label] }] })
  return (
    <div className="ask permission" role="alertdialog" aria-label="Permission needed">
      <div className="ask-title"><Icon name="key" /> {intent.subject?.name ? `${intent.subject.name}: access requested` : 'Permission needed'}</div>
      <p>{question.question}</p>
      {question.detail && <div className="ask-detail"><Markdown text={question.detail} /></div>}
      <div className="ask-actions">
        <button className="button primary" onClick={() => answer(intent.approve)}>{intent.approve}</button>
        <button className="button" onClick={() => answer(intent.reject)}>{intent.reject}</button>
        {intent.always && <><span className="grow" /><button className="link-button" onClick={() => {
          if (window.confirm(`${intent.always}? The agent will be able to use ${intent.subject?.name ?? 'this'} in every future chat without asking. You can revoke it later.`)) answer(intent.always)
        }}>{intent.always}…</button></>}
      </div>
    </div>
  )
}

function Question({ item }: { item: Pending }) {
  const only = item.request.questions?.length === 1 ? item.request.questions[0] : undefined
  if (only?.intent?.kind === 'approval' && only.intent.approve && only.intent.reject) return <Permission item={item} question={only} />
  return <Choices item={item} />
}

function Choices({ item }: { item: Pending }) {
  const questions: any[] = item.request.questions
  const [selected, setSelected] = useState<Record<string, string[]>>({})
  const [custom, setCustom] = useState<Record<string, string>>({})
  const complete = questions.every(q => (selected[q.id]?.length ?? 0) > 0 || custom[q.id]?.trim())
  const pick = (q: any, label: string) => setSelected((all) => {
    const current = all[q.id] ?? []
    const next = q.multiSelect ? current.includes(label) ? current.filter(value => value !== label) : [...current, label] : [label]
    return { ...all, [q.id]: next }
  })
  return (
    <form className="ask" onSubmit={(event) => {
      event.preventDefault()
      item.resolve({ answers: questions.map(q => ({ id: q.id, selected: selected[q.id] ?? [],
        ...(custom[q.id]?.trim() ? { custom: custom[q.id]!.trim() } : {}) })) })
    }}>
      {questions.map(q => (
        <fieldset key={q.id}>
          <legend>{q.question}</legend>
          {q.detail && <div className="ask-detail"><Markdown text={q.detail} /></div>}
          <div className="options">
            {q.options?.map((option: any) => (
              <label key={option.label} className="option" data-checked={selected[q.id]?.includes(option.label) || undefined}>
                <input type={q.multiSelect ? 'checkbox' : 'radio'} name={`${item.key}-${q.id}`} checked={selected[q.id]?.includes(option.label) ?? false} onChange={() => pick(q, option.label)} />
                <span>{option.label}{option.description && <small>{option.description}</small>}</span>
              </label>
            ))}
          </div>
          {q.intent?.kind !== 'approval' && <input className="field" placeholder="Or type your own answer" aria-label="Custom answer" value={custom[q.id] ?? ''} onChange={event => setCustom({ ...custom, [q.id]: event.target.value })} />}
        </fieldset>
      ))}
      <div className="ask-actions"><button className="button primary" disabled={!complete}>Send answer</button></div>
    </form>
  )
}

/** A PDF or Word file being read for the next message. */
interface Attachment { id: number; name: string; status: string; text?: string; error?: string }
let nextAttachment = 1

export type { Suggestion }

export function Composer({ running, onSend, onStop, controls, tray, autoFocus, initial = '', suggestions = [], plugins, findFiles, fileHint, blocked }: {
  suggestions?: readonly Suggestion[]
  /** Plugins and tool servers offered under `@`. */
  plugins?: readonly Suggestion[]
  /** Workspace paths matching a query, for `@` mentions; the root entries for an empty query. */
  findFiles?(query: string): Promise<Suggestion[]>
  /** Shown under `@` while there are no files to search. */
  fileHint?: string
  /** Messages cannot be sent; app commands still run. */
  blocked?: boolean
  running?: boolean
  autoFocus?: boolean
  initial?: string
  onSend(text: string, images: Image[], documents: AttachedDocument[]): Promise<unknown>
  onStop?(): void
  controls?: ReactNode
  tray?: ReactNode
}) {
  const [text, setText] = useState(initial)
  const [images, setImages] = useState<Image[]>([])
  const [documents, setDocuments] = useState<Attachment[]>([])
  const voice = useVoiceSettings()
  const reading = documents.some(item => item.text === undefined && item.error === undefined)
  const ready = documents.filter(item => item.text !== undefined).map(item => ({ name: item.name, text: item.text! }))
  const action = useAction()
  const file = useRef<HTMLInputElement>(null)
  // Speak instead of typing: Saaras transcribes the clip into the message box.
  const dictation = useRecorder((clip, name) => void action.run(async () => {
    const said = await transcribe(clip, name)
    if (said) setText(current => (current ? `${current.trimEnd()} ` : '') + said)
  }))
  const [pick, setPick] = useState<number>()
  const [dismissed, setDismissed] = useState(false)
  const query = slashQuery(text)
  const mention = findFiles || plugins ? mentionQuery(text) : undefined
  // Results remember their source, so another folder's files are never offered.
  const [found, setFound] = useState<{ source: unknown; items: Suggestion[] }>()
  useEffect(() => {
    if (mention === undefined || !findFiles) { setFound(undefined); return }
    let live = true
    const done = (items: Suggestion[]) => { if (live) setFound({ source: findFiles, items }) }
    const timer = setTimeout(() => { findFiles(mention).then(done, () => done([])) }, 120)
    return () => { live = false; clearTimeout(timer) }
  }, [mention, findFiles])
  const files = findFiles && found?.source === findFiles ? found.items : []
  const matches = dismissed ? []
    : query !== undefined ? slashMatches(suggestions, query)
      : mention !== undefined ? mentionMatches(plugins ?? [], files, mention) : []
  const hint = !dismissed && mention !== undefined && !findFiles ? fileHint : undefined
  const active = pick !== undefined && pick < matches.length ? pick : defaultPick(matches, query)
  const step = (by: 1 | -1) => setPick(active < 0 ? (by === 1 ? 0 : matches.length - 1) : (active + by + matches.length) % matches.length)
  useEffect(() => setPick(undefined), [query, mention])
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => { menu.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [active, matches.length])
  const choose = (item: Suggestion) => {
    if (item.kind === 'app') { setText(''); item.run?.() }
    else if (item.kind === 'manage') {
      if (withoutMention(text).trim() === '' || window.confirm('Leave this message to manage plugins? The typed text is discarded.')) item.run?.()
    }
    else setText(applySuggestion(text, item))
  }
  const typed = images.length === 0 && documents.length === 0 ? appCommandOf(text, suggestions) : undefined
  const submit = async () => {
    if (typed) { choose(typed); return }
    const value = text.trim()
    if (blocked || (!value && images.length === 0 && ready.length === 0) || action.busy || reading) return
    const kept = documents
    setText(''); setImages([]); setDocuments([])
    if (!await action.run(() => onSend(value, images, ready))) { setText(value); setImages(images); setDocuments(kept) }
  }
  // PDFs and Word files are read by Sarvam Document Intelligence and recordings transcribed by Saaras, both sent as text;
  // images go to the model as images.
  const readDocument = (entry: File) => {
    const id = nextAttachment++
    const update = (patch: Partial<Attachment>) =>
      setDocuments(current => current.map(item => item.id === id ? { ...item, ...patch } : item))
    setDocuments(current => [...current, { id, name: entry.name, status: 'Uploading…' }])
    if (/^(audio|video)\//.test(entry.type) || /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|webm|mp4|mov)$/i.test(entry.name)) {
      // Recordings are transcribed by Saaras and sent as a timestamped transcript.
      transcribeFile(entry, status => update({ status })).then(
        result => update({ name: `${entry.name} (transcript)`, text: result.text ? `${result.text}${result.cut ? `\n\n[Only the first ${Math.round(result.seconds / 60)} minutes were transcribed.]` : ''}` : '(No speech was found in this recording.)', status: 'Ready' }),
        (cause: unknown) => update({ error: (cause as Error).message || 'Could not transcribe this recording.' }),
      )
      return
    }
    const language = LANGUAGES.some(([code]) => code === voice.language) ? voice.language : 'en-IN'
    parseDocument(entry, entry.name, language, status => update({ status })).then(
      result => update({ text: result.text || '(No text was found in this document.)', status: result.partial ? 'Some pages could not be read' : 'Ready' }),
      (cause: unknown) => update({ error: (cause as Error).message || 'Could not read this document.' }),
    )
  }
  const attach = async (files: FileList | null) => {
    const all = [...files ?? []]
    for (const entry of all.filter(entry => !entry.type.startsWith('image/'))) readDocument(entry)
    const picked = await Promise.all(all.filter(entry => entry.type.startsWith('image/')).map(entry => new Promise<Image>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve({ mediaType: entry.type, name: entry.name, data: String(reader.result).split(',')[1]! })
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(entry)
    })))
    setImages(current => [...current, ...picked])
  }
  const box = (
    <div className="composer">
      {(images.length > 0 || documents.length > 0) && <div className="chips">
        {images.map((image, index) => (
          <button key={index} className="chip" onClick={() => setImages(images.filter((_, i) => i !== index))} aria-label={`Remove ${image.name}`}>{image.name} <Icon name="close" size={11} /></button>
        ))}
        {documents.map(item => (
          <button key={item.id} className={`chip doc${item.error ? ' failed' : ''}`} title={item.error ?? item.status} onClick={() => setDocuments(documents.filter(other => other.id !== item.id))} aria-label={`Remove ${item.name}`}>
            {item.text === undefined && !item.error ? <FlowerSpinner size={11} /> : <Icon name="file" size={11} />} {item.name}
            <small>{item.error ? 'Could not read' : item.text === undefined ? item.status : item.text.length < 1000 ? `${item.text.length} chars` : `${Math.round(item.text.length / 1000)}K chars`}</small> <Icon name="close" size={11} />
          </button>
        ))}
      </div>}
      <textarea autoFocus={autoFocus} rows={2} value={text} placeholder={running ? 'Steer the agent…' : findFiles || plugins ? 'Ask anything… @ to mention a file or plugin, / for commands' : 'Ask anything…'} aria-label="Message"
        onChange={(event) => { setText(event.target.value); setDismissed(false) }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && (matches.length > 0 || hint)) { event.preventDefault(); event.stopPropagation(); setDismissed(true); return }
          if (matches.length > 0 && !event.nativeEvent.isComposing) {
            if (event.key === 'ArrowDown') { event.preventDefault(); step(1); return }
            if (event.key === 'ArrowUp') { event.preventDefault(); step(-1); return }
            if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && matches[active]) { event.preventDefault(); choose(matches[active]); return }
          }
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit() }
        }} />
      {(matches.length > 0 || hint) && (
        <div ref={menu} className="suggestions" role="listbox" aria-label={query === undefined ? 'Plugins and files' : 'Commands and skills'}>
          {matches.map((item, index) => {
            const group = query === undefined ? groupOf(item) : undefined
            return (
              <Fragment key={`${item.kind}-${item.name}-${index}`}>
                {group && (index === 0 || groupOf(matches[index - 1]!) !== group) && <div className="suggestion-group" role="presentation">{group}</div>}
                <button type="button" role="option" aria-selected={index === active} onMouseDown={(event) => { event.preventDefault(); choose(item) }}>
                  <Icon name={SUGGESTION_ICONS[item.kind]} size={14} /><strong>{query !== undefined ? '/' : item.kind === 'file' || item.kind === 'directory' ? '@' : ''}{item.name}</strong><span>{item.description}</span>
                </button>
              </Fragment>
            )
          })}
          {hint && <><div className="suggestion-group" role="presentation">Files</div><p className="status">{hint}</p></>}
        </div>
      )}
      <div className="composer-bar">
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,application/pdf,audio/*,video/*" multiple hidden onChange={(event) => { void attach(event.target.files); event.target.value = '' }} />
        <button type="button" className="icon-button" aria-label="Attach images, documents or recordings" title="Attach images, PDFs, Word files, or audio and video to transcribe" onClick={() => file.current?.click()}><Icon name="clip" /></button>
        {/* Controls bring their own spacer, between the left and right groups. */}
        {controls ?? <span className="grow" />}
        <button type="button" className={`icon-button${dictation.state === 'recording' ? ' recording' : ''}`} aria-label={dictation.state === 'recording' ? 'Stop dictation' : 'Dictate with Sarvam'} title={dictation.state === 'recording' ? 'Stop and transcribe' : 'Dictate'}
          disabled={dictation.state === 'starting' || action.busy} onClick={() => dictation.state === 'recording' ? dictation.stop() : void dictation.start()}><Icon name="mic" /></button>
        {running && onStop && <button type="button" className="send stop" aria-label="Stop" onClick={onStop}><Icon name="stop" size={14} /></button>}
        <button type="button" className="send" aria-label="Send" title={reading ? 'Waiting for documents to be read' : undefined} disabled={!typed && (blocked || action.busy || reading || (!text.trim() && images.length === 0 && ready.length === 0))} onClick={() => void submit()}><Icon name="send" /></button>
      </div>
    </div>
  )
  return (
    <div className="composer-wrap">
      {(action.error || dictation.error) && <p className="status error" role="alert">{action.error || dictation.error}</p>}
      {tray ? <div className="tray"><div className="tray-head">{tray}</div>{box}</div> : box}
      <p className="fine">AI can make mistakes. Please double-check responses.</p>
    </div>
  )
}

const SUGGESTION_ICONS: Record<Suggestion['kind'], string> = { app: 'terminal', command: 'terminal', skill: 'skill', plugin: 'tool', server: 'link', manage: 'plus', file: 'file', directory: 'folder' }
const groupOf = (item: Suggestion) => item.kind === 'file' || item.kind === 'directory' ? 'Files' : 'Plugins'

/** Host commands and skills of one Session, and its file search; empty without a Session, and failures only logged. */
function useSessionMenu(harness: Harness, sessionId: string | undefined) {
  const loaded = useLoad(async () => {
    if (!sessionId) return { sessionId, items: [] as Suggestion[] }
    const quiet = (error: unknown) => { console.warn('sarvam: composer suggestions', error); return undefined }
    const [commands, skills] = await Promise.all([
      call<any[]>(harness.remote.commands.list(sessionId)).catch(quiet),
      call<any>(harness.remote.skills.list({ sessionId })).catch(quiet),
    ])
    const items: Suggestion[] = [
      ...(commands ?? []).map((item: any) => ({ name: item.name, description: item.description, kind: 'command' as const })),
      ...(skills?.skills ?? []).map((item: any) => ({ name: item.name, description: item.description, kind: 'skill' as const })),
    ]
    return { sessionId, items }
  }, [harness, sessionId])
  const findFiles = useMemo(() => sessionId === undefined ? undefined : async (query: string): Promise<Suggestion[]> => {
    const entry = (name: string, type: string): Suggestion => ({ name, description: '', kind: type === 'directory' ? 'directory' : 'file' })
    if (query === '') {
      const root = await call<any>(harness.remote.workspaceFiles.list(sessionId, '.'))
      return (root?.entries ?? []).filter((item: any) => item.name !== '.git').map((item: any) => entry(item.name, item.type))
    }
    const found = await call<any>(harness.remote.workspaceFiles.search(sessionId, { query, excludedPaths: ['node_modules', 'dist', '.git'], includeHidden: false, respectGitignore: true }))
    return (found?.matches ?? []).map((match: any) => entry(match.path, match.type))
  }, [harness, sessionId])
  return { items: loaded.data && loaded.data.sessionId === sessionId ? loaded.data.items : [], findFiles }
}

/** Enabled plugins and configured tool servers for `@`, ending with the way to manage them. */
function usePlugins(harness: Harness): Suggestion[] {
  const bundles = useLoad<any[]>(() => call(harness.remote.pluginManager.listBundles()), [harness])
  const [servers, setServers] = useState<any[]>([])
  useEffect(() => {
    const abort = new AbortController()
    void (async () => {
      try {
        for await (const list of harness.remote.mcpManager.watch(abort.signal)) { setServers(list as any[]); break }
        abort.abort()
      } catch (error) { if (!abort.signal.aborted) console.warn('sarvam: tool server list', error) }
    })()
    return () => abort.abort()
  }, [harness])
  return [
    ...(bundles.data ?? []).filter(bundle => bundle.enabled && !PLATFORM.test(bundle.name)).map(bundle => ({ name: titleOf(bundle), description: 'Plugin', kind: 'plugin' as const })),
    ...servers.map(server => ({ name: server.name, description: 'Tool server', kind: 'server' as const })),
    { name: 'Manage plugins…', description: '', kind: 'manage' as const, run: () => { window.location.hash = '#/plugins' } },
  ]
}

/** Sarvam's own models lead the list. */
function sortGroups(groups: any[]) {
  return [...groups].sort((a, b) => Number(/sarvam/i.test(b.id)) - Number(/sarvam/i.test(a.id)))
}

/** Model choices grouped by provider; the value is `provider\nmodel`. */
export function modelOptions(groups: any[]): Option[] {
  return sortGroups(groups).flatMap((group: any) => group.models.map((entry: any) => ({
    value: `${group.id}\n${entry.id}`, label: entry.name, group: group.name,
    icon: <Flower tone={/sarvam/i.test(group.id) ? 'orange' : 'grey'} size={14} />,
  })))
}

const PERMISSION_NAMES: Record<string, string> = { 'read-only': 'Ask before edits', 'workspace-write': 'Edit this folder', 'danger-full-access': 'Full access', auto: 'Auto review' }
const PERMISSION_HINTS: Record<string, string> = {
  'read-only': 'Reads files; asks before any change.',
  'workspace-write': 'Edits files in the chat folder; asks for anything else.',
  'danger-full-access': 'Runs anything without asking.',
  auto: 'A model checks each action against your request.',
}
const PLAN = 'plan'

/** How full the context window is, the tokens used so far, and the estimated rupee cost; opens to compact. */
function ContextMeter({ session, sarvam, onCompact, busy, onPanel }: {
  session: any
  sarvam: boolean
  onCompact(): void
  busy: boolean
  onPanel?(tab: PanelTab): void
}) {
  const pressure = useSource<any>(useMemo(() => session.projections.faceOf('contextPressure'), [session]))
  const usage = useSource<any>(useMemo(() => session.projections.faceOf('tokenUsage'), [session]))
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape) }
  }, [open])
  const window_ = pressure?.contextWindow ?? (sarvam ? 128_000 : undefined)
  const used = pressure?.projectedTokens ?? pressure?.pressureTokens ?? 0
  const ratio = window_ ? Math.min(1, used / window_) : 0
  const { input, cached, output, total, rupees } = spend(usage)
  const radius = 7, circumference = 2 * Math.PI * radius
  return (
    <div className="meter-wrap" ref={box}>
      <button type="button" className="meter" data-level={ratio > 0.85 ? 'high' : ratio > 0.6 ? 'mid' : 'low'} aria-expanded={open} aria-label={`Context ${Math.round(ratio * 100)}% full`} title="Context and usage" onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r={radius} className="track" /><circle cx="9" cy="9" r={radius} className="fill" strokeDasharray={`${ratio * circumference} ${circumference}`} transform="rotate(-90 9 9)" /></svg>
        <span>{Math.round(ratio * 100)}%</span>
      </button>
      {open && (
        <div className="meter-card" role="dialog" aria-label="Context and usage">
          <strong>Context window</strong>
          <p>{compactNumber(used)} of {window_ ? compactNumber(window_) : 'unknown'} tokens{window_ ? ` · ${Math.round(ratio * 100)}% full` : ''}</p>
          <div className="meter-bar"><i style={{ width: `${ratio * 100}%` }} /></div>
          <strong>This chat so far</strong>
          <p>{compactNumber(total)} tokens: {compactNumber(input)} input, {compactNumber(cached)} cached, {compactNumber(output)} output</p>
          {sarvam && <p>≈ ₹{rupees} at Sarvam 105B list prices</p>}
          <button type="button" className="button" disabled={busy} onClick={() => { setOpen(false); onCompact() }}>Compact history now</button>
          {onPanel && <button type="button" className="button" onClick={() => { setOpen(false); onPanel('context') }}>Open context panel</button>}
          <small>Compacting summarises older messages so long chats keep fitting. It also happens on its own when the window fills.</small>
        </div>
      )}
    </div>
  )
}

function Controls({ harness, sessionId, session, onPanel, voice }: {
  voice: ReactNode
  harness: Harness
  sessionId: string
  session: any
  onPanel?(tab: PanelTab): void
}) {
  const models = useLoad<any>(() => call(harness.remote.session.modelCatalog()), [harness])
  const permissions = useLoad<any>(() => call(harness.remote.permissionPresets.catalog()), [harness])
  const model = useSource<any>(useMemo(() => session.projections.faceOf('modelSelection'), [session]))
  const permission = useSource<any>(useMemo(() => session.projections.faceOf('permissions'), [session]))
  const plan = useSource<any>(useMemo(() => session.projections.faceOf('plan'), [session]))
  const action = useAction()
  const current = model?.next ?? model?.lastUsed ?? models.data?.default
  const value = current ? `${current.provider}\n${current.model}` : ''
  // The effective target, as the Host folds it: a pending selection flips the logged state.
  const planning = plan === undefined ? false : plan.pending ? !plan.active : plan.active === true
  const preset = permission?.currentValue ?? permissions.data?.defaultPreset
  const command = (text: string) => call(session.command(text))
  return (
    <>
      {permissions.data && (
        <Dropdown className="mode-picker" label="Mode" icon={<Icon name={planning ? 'check' : 'tool'} size={13} />} value={planning ? PLAN : preset} disabled={action.busy || plan?.pending === true}
          options={modeOptions(permissions.data)}
          onChange={(next) => {
            if (next === PLAN) { if (!planning) void action.run(() => command('/plan')); return }
            if (!confirmMode(next)) return
            void action.run(async () => {
              if (planning) await command('/plan off')
              if (next !== preset) await call(harness.remote.permissionPresets.set({ sessionId, preset: next }))
            })
          }} />
      )}
      <span className="grow" />
      {models.data && (
        <Dropdown className="model-picker" onOpen={() => void models.reload()} label="Model" icon={<Icon name="sparkle" size={13} />} value={value} disabled={action.busy} options={modelOptions(models.data.groups)}
          placeholder={current ? `${current.model} (unavailable)` : 'Choose a model'}
          onChange={(next) => {
            const [provider, name] = next.split('\n')
            void action.run(() => call(harness.remote.session.selectModel({ sessionId, provider: provider!, model: name! })))
          }} />
      )}
      <ContextMeter session={session} onPanel={onPanel} sarvam={/sarvam/i.test(`${current?.provider ?? ''} ${current?.model ?? ''}`)} busy={action.busy} onCompact={() => void action.run(() => command('/compact'))} />
      {voice}
      {action.error && <span className="status error" role="alert" title={action.error}>{action.error}</span>}
    </>
  )
}

interface Choice { model?: string; mode?: string }

/** The same mode, model and voice controls for a chat that does not exist yet; the choices apply when it is created. */
function NewChatControls({ harness, choice, onChoice, disabled, onVoice }: {
  harness: Harness
  choice: Choice
  onChoice(next: Choice): void
  disabled: boolean
  onVoice(): void
}) {
  const models = useLoad<any>(() => call(harness.remote.session.modelCatalog()), [harness])
  const permissions = useLoad<any>(() => call(harness.remote.permissionPresets.catalog()), [harness])
  const fallback = models.data?.default
  const mode: string | undefined = choice.mode ?? permissions.data?.defaultPreset
  return (
    <>
      {permissions.data && (
        <Dropdown className="mode-picker" label="Mode" icon={<Icon name={mode === PLAN ? 'check' : 'tool'} size={13} />} value={mode ?? ''}
          options={modeOptions(permissions.data)}
          onChange={(next) => { if (confirmMode(next)) onChoice({ ...choice, mode: next }) }} />
      )}
      <span className="grow" />
      {models.data && (
        <Dropdown className="model-picker" onOpen={() => void models.reload()} label="Model" icon={<Icon name="sparkle" size={13} />}
          value={choice.model ?? (fallback ? `${fallback.provider}\n${fallback.model}` : '')} options={modelOptions(models.data.groups)}
          placeholder={fallback ? `${fallback.model} (unavailable)` : 'Choose a model'}
          onChange={model => onChoice({ ...choice, model })} />
      )}
      <button type="button" className="voice-toggle" aria-label="Voice" title="Talk to the agent hands-free with Sarvam" disabled={disabled} onClick={onVoice}><Icon name="wave" size={14} /><span>Voice</span></button>
    </>
  )
}

const modeOptions = (catalog: any): Option[] => [
  { value: PLAN, label: 'Plan first', hint: 'Researches and proposes a plan; changes nothing until you approve it.' },
  ...catalog.options.map((option: any) => ({
    value: option.value, label: PERMISSION_NAMES[option.value] ?? option.name,
    hint: option.description ?? PERMISSION_HINTS[option.value],
  })),
]

/** Full access removes the sandbox and approval prompts, so it is never one stray click away. */
const confirmMode = (next: string) => next !== 'danger-full-access' || window.confirm('Give the agent full access to this computer, without asking first?')

const Placeholder = ({ text, error }: { text: string; error?: boolean }) =>
  <div className="page"><div className="page-body"><p className={`status ${error ? 'error' : ''}`}>{text}</p></div></div>

/** A Session can only be retained once the catalog knows it, which a reload or deep link has to wait for. */
export function Chat({ harness, sessionId, onPanel }: { harness: Harness; sessionId: string; onPanel?(tab: PanelTab): void }) {
  const list = useSource<any>(harness.sessions.list)
  if (list.byId[sessionId]) return <OpenChat harness={harness} sessionId={sessionId} onPanel={onPanel} />
  return list.phase === 'ready' ? <Placeholder error text="This chat no longer exists." /> : <Placeholder text="Opening chat…" />
}

function OpenChat({ harness, sessionId, onPanel }: { harness: Harness; sessionId: string; onPanel?(tab: PanelTab): void }) {
  const reference = harness.open(sessionId)
  const binding = useLoad<any>(() => reference.ready, [reference])
  if (!binding.data) return <Placeholder error={binding.error !== undefined} text={binding.error ?? 'Opening chat…'} />
  return <Conversation key={sessionId} harness={harness} sessionId={sessionId} binding={binding.data} onPanel={onPanel} />
}

function Conversation({ harness, sessionId, binding, onPanel }: {
  harness: Harness
  sessionId: string
  binding: any
  onPanel?(tab: PanelTab): void
}) {
  const snapshot = useSource<any>(binding.session)
  const events = useSource<any>(binding.eventSource)
  const todos = useSource<any>(useMemo(() => binding.session.projections.faceOf('todos'), [binding]))
  const pending = useSource(harness.interactions).filter(item => item.sessionId === sessionId)
  const rows = useMemo(() => buildTranscript(events.entries), [events])
  const scroller = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useEffect(() => {
    const node = scroller.current
    if (node && pinned.current) node.scrollTop = node.scrollHeight
  }, [rows, pending.length, snapshot.pendingSubmissions])
  const action = useAction()
  const sessionMenu = useSessionMenu(harness, sessionId)
  const plugins = usePlugins(harness)
  const suggestions = [...appCommands({ panel: onPanel, newChat: () => { window.location.hash = '#/' } }, sessionMenu.items), ...sessionMenu.items]
  const workspaces = useSource<any>(harness.workspaces.list)
  const folder: string | undefined = workspaces.items.find((item: any) => item.sessionIds.includes(sessionId))?.path
  const missing = useMissingFolder(harness, folder)
  const noCredits = outOfCredits(snapshot.promptError?.error.message) || outOfCredits(snapshot.lastAgentError ?? undefined)
  const resend = (text: string) => void action.run(() => harness.send(sessionId, text, [], 'queue'))
  const list: any[] = Array.isArray(todos) ? todos : todos?.todos ?? []
  const [voiceOn, setVoiceOn] = useState(() => harness.takeVoice(sessionId))
  const lastReply = useMemo(() => [...rows].reverse().find((row): row is Extract<Row, { kind: 'assistant' }> => row.kind === 'assistant' && !row.live)?.text, [rows])
  const latestChangeSeq = useMemo(() => [...events.entries].reverse().find((entry: any) => entry.event.type === 'workspace/changes')?.event.seq as number | undefined, [events])
  const latestSeq = events.entries.at(-1)?.event.seq as number | undefined
  const lastIsAssistant = rows.at(-1)?.kind === 'assistant'
  return (
    <SessionImages.Provider value={{ harness, sessionId }}>
    <div className="chat">
      <div className="transcript" ref={scroller} onScroll={(event) => {
        const node = event.currentTarget
        pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 80
      }}>
        <div className="column thread">
          {snapshot.hasMore && <button className="button center" disabled={snapshot.loadingOlder} onClick={() => void action.run(() => binding.session.loadOlder())}>Load earlier messages</button>}
          {rows.map(row => <Message key={row.key} row={row} onResend={snapshot.running ? undefined : resend} />)}
          {snapshot.pendingSubmissions.map((item: any) => <div key={item.requestId} className="user-message sending">{item.text}</div>)}
          {snapshot.running && pending.length === 0 && !lastIsAssistant && <p className="working"><FlowerSpinner size={16} /> Working…</p>}
          {snapshot.promptError && <p className="status error" role="alert">{snapshot.promptError.error.message}</p>}
          {snapshot.lastAgentError && <p className="status error" role="alert">{snapshot.lastAgentError}</p>}
          {noCredits && <p className="status error">Your Sarvam credits look used up. <a href={BILLING_URL} target="_blank" rel="noreferrer">Check usage and billing</a></p>}
          {action.error && <p className="status error">{action.error}</p>}
        </div>
      </div>
      <div className="column dock">
        {list.length > 0 && <details className="todos"><summary><Icon name="check" size={14} /> Plan · {list.filter(item => item.status === 'completed').length} of {list.length} done</summary><ul>{list.map((item, index) => <li key={index} data-status={item.status}>{item.content ?? item.title}</li>)}</ul></details>}
        {voiceOn && <VoiceMode sessionId={sessionId} running={snapshot.running} pending={pending} lastReply={lastReply}
          latestChangeSeq={latestChangeSeq} latestSeq={latestSeq}
          onSend={text => harness.send(sessionId, text, [], snapshot.running ? 'steer' : 'queue')} onClose={() => setVoiceOn(false)} />}
        {pending.slice(0, 1).map(item => item.kind === 'approval' ? <Approval key={item.key} item={item} /> : <Question key={item.key} item={item} />)}
        {missing && <MissingFolder path={folder!}><a className="button" href="#/">Start a new chat</a></MissingFolder>}
        <Composer suggestions={suggestions} plugins={plugins} findFiles={sessionMenu.findFiles} running={snapshot.running} onSend={(text, images, documents) => harness.send(sessionId, text, images, snapshot.running ? 'steer' : 'queue', documents)}
          onStop={() => void action.run(() => call(binding.session.cancel()))}
          controls={<Controls harness={harness} sessionId={sessionId} session={binding.session} onPanel={onPanel}
            voice={<button type="button" className={`voice-toggle${voiceOn ? ' on' : ''}`} aria-label="Voice" aria-pressed={voiceOn} title="Talk to the agent hands-free with Sarvam" onClick={() => setVoiceOn(!voiceOn)}><Icon name="wave" size={14} /><span>Voice</span></button>} />} />
      </div>
    </div>
    </SessionImages.Provider>
  )
}

export const CODE_STARTERS = [
  ['Fix failing tests', 'Run the tests, find the first failure and fix its root cause.', 'bug'],
  ['Add a feature', 'Read this project, then propose a plan for the feature I describe next.', 'code'],
  ['Explain the code', 'Explain how this project is organised and where to start reading.', 'file'],
] as const

const STARTERS = [
  ['PR Review', 'Review the uncommitted changes in this project and list problems by severity.', 'pr'],
  ['Root Cause Fix', 'Run the tests, find the first failure and fix its root cause.', 'bug'],
  ['Auto Docs', 'Explain how this project is organised and write a short README section for it.', 'code'],
] as const

export function Home({ harness, onOpen, heading = 'Tell me what you need.', starters = STARTERS }: { harness: Harness; onOpen(sessionId: string): void; heading?: string; starters?: readonly (readonly [string, string, string])[] }) {
  const workspaces = useSource<any>(harness.workspaces.list)
  const presets = useLoad<any>(() => call(harness.remote.agentPresets.list()), [harness])
  const [workspaceId, setWorkspaceId] = useState('')
  const [agent, setAgent] = useState('')
  const [draft] = useState(() => harness.takeDraft())
  const action = useAction()
  const chosen = workspaces.items.find((item: any) => item.workspaceId === workspaceId) ?? workspaces.items[0]
  const usable = (presets.data?.presets ?? []).filter((preset: any) => !preset.broken)
  const picker = useFolderPicker(harness, setWorkspaceId)
  const missing = useMissingFolder(harness, chosen?.path, picker.picks)
  const blocked = missing || picker.waiting
  const list = useSource<any>(harness.sessions.list)
  const recent = useMemo(() => chosen && latestSession(harness, chosen.sessionIds), [harness, list, chosen])
  const sessionMenu = useSessionMenu(harness, recent)
  // A folder without chats still offers the Host commands, read from the latest chat anywhere; skills and files depend on the folder.
  const anywhere = useMemo(() => latestSession(harness), [harness, list])
  const fallback = useSessionMenu(harness, recent ? undefined : anywhere)
  const hostItems = recent ? sessionMenu.items : fallback.items.filter(item => item.kind === 'command')
  const plugins = usePlugins(harness)
  const suggestions = [...appCommands({ chooseFolder: picker.choose }, hostItems), ...hostItems]
  const remove = () => {
    if (window.confirm(`Remove "${chosen.title}" from this list? Its files and chats are kept.`)) {
      void action.run(async () => { await harness.workspaces.delete(chosen.workspaceId); setWorkspaceId('') })
    }
  }
  const [choice, setChoice] = useState<Choice>({})
  const create = async () => {
    const id = await harness.sessions.create({ ...(chosen ? { workspaceId: chosen.workspaceId } : {}),
      ...(agent ? { agentPreset: agent } : {}) })
    if (choice.model) {
      const [provider, model] = choice.model.split('\n')
      await call(harness.remote.session.selectModel({ sessionId: id, provider: provider!, model: model! }))
    }
    if (choice.mode === PLAN) {
      const { session } = await harness.open(id).ready
      await call(session.command('/plan'))
    } else if (choice.mode) await call(harness.remote.permissionPresets.set({ sessionId: id, preset: choice.mode }))
    return id
  }
  const startVoice = () => void action.run(async () => {
    const id = await create()
    harness.startVoice(id)
    onOpen(id)
  })
  const start = async (text: string, images: Image[], documents: AttachedDocument[] = []) => {
    const id = await create()
    await harness.send(id, text, images, 'queue', documents)
    onOpen(id)
  }
  const tray = (
    <>
      {usable.length > 1 && (
        <Dropdown variant="quiet" label="Agent" value={agent}
          options={[{ value: '', label: presetName({ id: 'standard' }), hint: 'Default', icon: <Flower tone={presetTone({ id: 'standard' })} size={15} eyes /> },
            ...usable.filter((preset: any) => !preset.isDefault).map((preset: any) => ({ value: preset.id, label: presetName(preset),
              icon: <Flower tone={presetTone(preset)} size={15} eyes /> }))]}
          onChange={setAgent} />
      )}
      <Dropdown variant="quiet" label="Folder" icon={<Icon name="folder" size={14} />} placeholder="Home folder" value={chosen?.workspaceId ?? ''}
        options={workspaces.items.map((item: any) => ({ value: item.workspaceId, label: item.title, hint: item.path }))}
        disabled={picker.waiting}
        // Deferred so the dropdown has returned focus to its button before the picker records where focus was.
        footer={[{ label: 'Choose folder…', icon: 'folder', run: () => queueMicrotask(picker.choose) }, { label: 'Enter a path…', icon: 'edit', run: picker.enterPath }]} onChange={setWorkspaceId} />
      <span className="grow" />
      {chosen && workspaces.items.length > 1 && <button className="link-button" disabled={action.busy} onClick={remove}>Remove folder</button>}
    </>
  )
  return (
    <div className="home">
      <SarvamMark size={48} />
      <h1>{heading}</h1>
      <div className="column">
        {picker.view}
        {missing && <MissingFolder path={chosen.path}>
          <button type="button" className="button primary" disabled={picker.waiting} onClick={picker.choose}>Choose folder…</button>
          <button type="button" className="button" disabled={action.busy} onClick={remove}>Remove from list</button>
        </MissingFolder>}
        {action.error && <p className="status error">{action.error}</p>}
        <Composer autoFocus initial={draft} onSend={start} tray={tray} blocked={blocked} suggestions={suggestions} plugins={plugins} findFiles={sessionMenu.findFiles} fileHint="Files can be mentioned once the chat has started"
          controls={<NewChatControls harness={harness} choice={choice} onChoice={setChoice} disabled={action.busy || blocked} onVoice={startVoice} />} />
        <div className="starters">
          {starters.map(([title, prompt, icon]) => (
            <button key={title} className="card starter" disabled={action.busy || blocked} onClick={() => void action.run(() => start(prompt, []))}>
              <Icon name={icon} size={22} /><strong>{title}</strong><span>{prompt}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
