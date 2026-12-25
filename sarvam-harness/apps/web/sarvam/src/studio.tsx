/** Studio: speech, transcription, translation, documents and the browser's own voice library. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
// Non-visual modules shared with the earlier Studio: Host calls, request examples and voice storage.
import { LANGUAGES, studio, StudioFailure, upload, UPLOAD_LIMIT_MB } from '../../../../packages/client/ui-brand-official/src/client/studio/api.ts'
import { formExample, jsonExample, REFERENCES } from '../../../../packages/client/ui-brand-official/src/client/studio/snippets.ts'
import { browserVoices, GENDERS, USES, type Voice } from '../../../../packages/client/ui-brand-official/src/client/studio/voice-store.ts'
import { Page } from './ui.tsx'
import { Icon } from './icons.tsx'
import { messageOf } from './harness.ts'
import { track } from './usage.ts'
import { Dropdown, languages } from './dropdown.tsx'

const SPEAKERS = ['shubh', 'aditya', 'ritu', 'priya', 'neha', 'rahul', 'pooja', 'rohan', 'simran', 'kavya', 'amit', 'dev']
  .map(id => [id, title(id)] as const)
const MODES = [['transcribe', 'Transcribe'], ['translate', 'Translate to English'], ['codemix', 'Code-mixed'], ['translit', 'Transliterate'], ['verbatim', 'Verbatim']] as const

function title(word: string) { return word.charAt(0).toUpperCase() + word.slice(1) }

function describe(reason: unknown): string {
  if (!(reason instanceof StudioFailure)) return messageOf(reason)
  if (reason.message) return reason.message
  return {
    request: `The request failed (${reason.status}).`,
    network: 'Could not reach Sarvam Harness. Check the connection and try again.',
    file: 'That file could not be read.',
    tooLarge: `The file is over ${UPLOAD_LIMIT_MB} MB.`,
  }[reason.kind]
}

/** One request at a time; `alive` stops follow-up work once the page is left. */
function useTask() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await task() } catch (reason) { setError(describe(reason)) } finally { setBusy(false) }
  }
  return { busy, error, setError, run, alive }
}

function Select({ caption, value, options, onChange }: {
  caption: string
  value: string
  options: readonly (readonly [string, string])[]
  onChange(value: string): void
}) {
  return <Dropdown variant="field" label={caption} value={value} options={languages(options)} onChange={onChange} />
}

function Drop({ caption, hint, accept, disabled, onFile }: {
  caption: string
  hint: string
  accept: string
  disabled?: boolean
  onFile(file: File): void
}) {
  return (
    <label className="drop" data-disabled={disabled || undefined} onDragOver={event => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); const file = event.dataTransfer.files[0]; if (file && !disabled) onFile(file) }}>
      <Icon name="clip" size={18} />
      <span><strong>{caption}</strong><small>{hint}</small></span>
      <input type="file" className="visually-hidden" accept={accept} disabled={disabled} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onFile(file) }} />
    </label>
  )
}

function Copy({ text }: { text: string }) {
  const [state, setState] = useState('Copy')
  useEffect(() => setState('Copy'), [text])
  return <button type="button" className="button" onClick={() => { navigator.clipboard.writeText(text).then(() => setState('Copied'), () => setState('Copy failed')) }}>{state}</button>
}

/** The request form beside its result and the equivalent API call. */
function Playground({ heading, reference, code, tab, onTab, output, children }: {
  heading: string
  reference: string
  code: string
  tab: 'output' | 'code'
  onTab(tab: 'output' | 'code'): void
  output: ReactNode
  children: ReactNode
}) {
  return (
    <Page title={heading} wide actions={<a className="button" href={reference} target="_blank" rel="noreferrer">API reference</a>}>
      <div className="playground">
        <div className="play-form">{children}</div>
        <div className="play-result">
          <div className="tabs" role="tablist">
            {(['output', 'code'] as const).map(id => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)}>{title(id)}</button>)}
            <span className="grow" />
            {tab === 'code' && <Copy text={code} />}
          </div>
          <div className="play-body" role="tabpanel" aria-live="polite">
            {tab === 'code' ? <pre className="code">{code}</pre> : output || <p className="status">The result appears here.</p>}
          </div>
        </div>
      </div>
    </Page>
  )
}

const Problem = ({ text }: { text: string }) => text ? <p className="status error" role="alert">{text}</p> : null
const TextResult = ({ text }: { text: string }) => <><pre className="result-text">{text}</pre><Copy text={text} /></>

export function Speech() {
  const [text, setText] = useState('नमस्ते! आज हम क्या बनाएँ?')
  const [language, setLanguage] = useState('hi-IN')
  const [speaker, setSpeaker] = useState('shubh')
  const [pace, setPace] = useState(1)
  const [audio, setAudio] = useState('')
  const [tab, setTab] = useState<'output' | 'code'>('code')
  const task = useTask()
  const speak = () => task.run(async () => {
    setAudio(''); setTab('output')
    const reply = await studio<{ audios?: string[] }>('tts', { text, language, speaker, pace })
    if (!reply.audios?.[0]) throw new Error('Sarvam returned no audio.')
    setAudio(`data:audio/wav;base64,${reply.audios[0]}`)
    track('Text to speech', text.length, 'chars')
  })
  const code = jsonExample('/text-to-speech', { model: 'bulbul:v3', text, language_code: language, speaker, pace, output_audio_codec: 'wav' }, 'audios')
  return (
    <Playground heading="Text to Speech" reference={REFERENCES.speech} code={code} tab={tab} onTab={setTab}
      output={task.busy ? <p className="status">Generating…</p> : audio && <><audio controls autoPlay src={audio} /><a className="button" href={audio} download="speech.wav">Download</a></>}>
      <div className="pair"><Select caption="Language" value={language} options={LANGUAGES} onChange={setLanguage} /><Select caption="Voice" value={speaker} options={SPEAKERS} onChange={setSpeaker} /></div>
      <textarea className="prose" aria-label="Text to speak" rows={8} maxLength={2500} value={text} onChange={event => setText(event.target.value)} />
      <small className="count">{text.length} / 2500</small>
      <label className="labelled"><span>Pace {pace.toFixed(1)}×</span><input type="range" min="0.5" max="2" step="0.1" value={pace} onChange={event => setPace(Number(event.target.value))} /></label>
      <button type="button" className="button primary run" disabled={task.busy || !text.trim()} onClick={() => void speak()}>Generate speech</button>
      <Problem text={task.error} />
    </Playground>
  )
}

export function Transcribe() {
  const [mode, setMode] = useState('transcribe')
  const [language, setLanguage] = useState('unknown')
  const [transcript, setTranscript] = useState('')
  const [microphone, setMicrophone] = useState<'idle' | 'starting' | 'recording'>('idle')
  const [tab, setTab] = useState<'output' | 'code'>('code')
  const recorder = useRef<MediaRecorder | null>(null)
  const choices = useRef({ mode, language })
  choices.current = { mode, language }
  const task = useTask()
  // Leaving the page discards the recording and releases the microphone.
  useEffect(() => () => {
    const active = recorder.current
    if (!active) return
    active.onstop = null
    if (active.state !== 'inactive') active.stop()
    for (const track of active.stream.getTracks()) track.stop()
  }, [])
  const send = (clip: Blob, name: string) => task.run(async () => {
    setTranscript(''); setTab('output')
    const reply = await studio<{ transcript?: string }>('stt', { ...await upload(clip, name), ...choices.current })
    setTranscript(reply.transcript || 'No speech was recognised.')
    track('Speech to text', 1, 'clips')
  })
  const record = async () => {
    task.setError(''); setMicrophone('starting')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const live = stream
      const release = () => { for (const track of live.getTracks()) track.stop() }
      if (!task.alive.current) return release()
      const next = new MediaRecorder(live)
      const chunks: Blob[] = []
      // The REST endpoint accepts clips under 30 seconds.
      const timer = setTimeout(() => { if (next.state === 'recording') next.stop() }, 29_000)
      next.ondataavailable = event => chunks.push(event.data)
      next.onstop = () => {
        clearTimeout(timer); release(); setMicrophone('idle')
        void send(new Blob(chunks, { type: next.mimeType }), next.mimeType.includes('mp4') ? 'clip.mp4' : 'clip.webm')
      }
      recorder.current = next
      next.start()
      setMicrophone('recording')
    } catch {
      for (const track of stream?.getTracks() ?? []) track.stop()
      setMicrophone('idle')
      task.setError('The microphone is unavailable. Allow access, or upload a file instead.')
    }
  }
  const code = formExample('/speech-to-text', 'audio.wav', { model: 'saaras:v4', mode, language_code: language }, 'transcript')
  return (
    <Playground heading="Speech to Text" reference={REFERENCES.transcribe} code={code} tab={tab} onTab={setTab}
      output={task.busy ? <p className="status">Transcribing…</p> : transcript && <TextResult text={transcript} />}>
      <Drop caption="Choose or drop an audio file" hint="Under 30 seconds" accept="audio/*" disabled={task.busy || microphone !== 'idle'} onFile={file => void send(file, file.name)} />
      <div className="pair"><Select caption="Spoken language" value={language} options={[['unknown', 'Detect automatically'], ...LANGUAGES]} onChange={setLanguage} /><Select caption="Output" value={mode} options={MODES} onChange={setMode} /></div>
      <button type="button" className="button primary run" disabled={task.busy || microphone === 'starting'} onClick={() => { if (microphone === 'recording') recorder.current?.stop(); else void record() }}>
        {microphone === 'recording' ? 'Stop recording' : 'Record from microphone'}
      </button>
      <Problem text={task.error} />
    </Playground>
  )
}

export function Translate() {
  const [text, setText] = useState('')
  const [source, setSource] = useState('en-IN')
  const [target, setTarget] = useState('hi-IN')
  const [output, setOutput] = useState('')
  const [tab, setTab] = useState<'output' | 'code'>('code')
  const task = useTask()
  // A result no longer matches once its text or languages change.
  const edit = (change: () => void) => { change(); setOutput(''); task.setError('') }
  const translate = () => task.run(async () => {
    setOutput(''); setTab('output')
    const reply = await studio<{ translated_text?: string }>('translate', { text, source, target })
    if (reply.translated_text === undefined) throw new Error('Sarvam returned no translation.')
    setOutput(reply.translated_text)
    track('Translate', text.length, 'chars')
  })
  const code = jsonExample('/translate', { model: 'sarvam-translate:v1', input: text, source_language_code: source, target_language_code: target }, 'translated_text')
  return (
    <Playground heading="Translate" reference={REFERENCES.translate} code={code} tab={tab} onTab={setTab}
      output={task.busy ? <p className="status">Translating…</p> : output && <TextResult text={output} />}>
      <div className="pair">
        <Select caption="From" value={source} options={LANGUAGES} onChange={value => edit(() => setSource(value))} />
        <button type="button" className="button swap" disabled={task.busy} onClick={() => edit(() => { setSource(target); setTarget(source); if (output) setText(output) })}>Swap</button>
        <Select caption="To" value={target} options={LANGUAGES} onChange={value => edit(() => setTarget(value))} />
      </div>
      <textarea className="prose" aria-label="Text to translate" placeholder="Type or paste text" rows={9} maxLength={2000} value={text} readOnly={task.busy} onChange={event => edit(() => setText(event.target.value))} />
      <small className="count">{text.length} / 2000</small>
      <button type="button" className="button primary run" disabled={task.busy || !text.trim() || text.length > 2000 || source === target} onClick={() => void translate()}>Translate</button>
      <Problem text={task.error} />
    </Playground>
  )
}

interface Parsed { documents?: { pages?: { page_num: number; blocks?: { text: string; reading_order: number }[] }[] }[] }

const documentText = (results: Parsed) => (results.documents ?? []).flatMap(document => (document.pages ?? []).map(page => [
  `— Page ${page.page_num} —`, ...[...page.blocks ?? []].sort((a, b) => a.reading_order - b.reading_order).map(block => block.text),
].join('\n\n'))).join('\n\n')

/**
 * Read a PDF, image or DOCX with Sarvam Document Intelligence: upload, poll the job (about five minutes at most), return its text.
 * @param file - the document.
 * @param name - its file name.
 * @param language - the document's main language, such as `en-IN` or `hi-IN`.
 * @param onProgress - called with a short status line while the job runs.
 * @param alive - polling stops once this returns false.
 * @returns the text in reading order, and whether some pages could not be read.
 */
export async function parseDocument(
  file: Blob,
  name: string,
  language: string,
  onProgress: (status: string) => void,
  alive: () => boolean = () => true,
): Promise<{ text: string; partial: boolean }> {
  onProgress('Uploading…')
  const job = await studio<{ job_id: string }>('parse', { ...await upload(file, name), language })
  for (let attempt = 0; attempt < 100 && alive(); attempt++) {
    const state = await studio<{ status: string; usage?: { pages_processed?: number; pages_total?: number } }>(`job/${job.job_id}`)
    if (state.status === 'failed' || state.status === 'rejected') throw new Error(`The document was ${state.status}.`)
    if (state.status === 'completed' || state.status === 'partially_completed') {
      const parsed = await studio<Parsed>(`results/${job.job_id}`)
      track('Document intelligence', (parsed.documents ?? []).reduce((sum, document) => sum + (document.pages?.length ?? 0), 0), 'pages')
      return { text: documentText(parsed), partial: state.status === 'partially_completed' }
    }
    onProgress(`Reading page ${state.usage?.pages_processed ?? 0} of ${state.usage?.pages_total ?? '?'}…`)
    await new Promise(resolve => setTimeout(resolve, 3000))
  }
  throw new Error('The document is still processing. Try again in a few minutes.')
}

export function Documents() {
  const [language, setLanguage] = useState('en-IN')
  const [status, setStatus] = useState('')
  const [output, setOutput] = useState('')
  const [tab, setTab] = useState<'output' | 'code'>('code')
  const task = useTask()
  const parse = (file: File) => task.run(async () => {
    setOutput(''); setTab('output')
    try {
      const result = await parseDocument(file, file.name, language, setStatus, () => task.alive.current)
      setOutput(result.text || 'No text was found.')
      if (result.partial) task.setError('Some pages could not be read.')
    } finally {
      setStatus('')
    }
  })
  const code = [formExample('/doc-ai/v1/job/parse', 'document.pdf', { language, output_format: 'json' }, 'job_id'), '// Poll /doc-ai/v1/job/{job_id}/status, then read /doc-ai/v1/job/{job_id}/results.'].join('\n')
  return (
    <Playground heading="Documents" reference={REFERENCES.documents} code={code} tab={tab} onTab={setTab}
      output={status ? <p className="status">{status}</p> : output && <TextResult text={output} />}>
      <Drop caption="Choose or drop a document" hint={`PDF, image or DOCX · up to 20 pages and ${UPLOAD_LIMIT_MB} MB`} accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.docx" disabled={task.busy} onFile={file => void parse(file)} />
      <Select caption="Document language" value={language} options={LANGUAGES} onChange={setLanguage} />
      <Problem text={task.error} />
    </Playground>
  )
}

export function Voices() {
  const [voices, setVoices] = useState<readonly Voice[]>([])
  const [tab, setTab] = useState<'all' | 'favourites'>('all')
  const [query, setQuery] = useState('')
  const [use, setUse] = useState('all')
  const [playing, setPlaying] = useState('')
  const [error, setError] = useState('')
  const player = useRef<HTMLAudioElement>(null)
  const unsaved = () => setError('This browser could not save your voices; changes last until you leave.')
  useEffect(() => {
    let shown = true
    browserVoices.load().then((saved) => {
      if (shown) setVoices(added => [...saved.filter(({ id }) => !added.some(voice => voice.id === id)), ...added])
    }, unsaved)
    return () => { shown = false }
  }, [])
  const current = voices.find(({ id }) => id === playing)
  const source = useMemo(() => current && URL.createObjectURL(current.audio), [current?.audio])
  useEffect(() => () => { if (source) URL.revokeObjectURL(source) }, [source])
  const save = (voice: Voice) => {
    setVoices(all => all.some(({ id }) => id === voice.id) ? all.map(old => old.id === voice.id ? voice : old) : [...all, voice])
    browserVoices.put(voice).catch(unsaved)
  }
  const remove = (voice: Voice) => {
    if (!window.confirm(`Delete "${voice.name}" from this browser? This cannot be undone.`)) return
    setVoices(all => all.filter(({ id }) => id !== voice.id))
    browserVoices.remove(voice.id).catch(unsaved)
  }
  const uses = USES.map(id => [id, title(id)] as const)
  const rows = voices.filter(voice => (tab === 'all' || voice.favourite) && (use === 'all' || voice.use === use) && voice.name.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Page title="Voice Library" heading="Voice Library">
      <p className="lead">Your own audio files, kept only in this browser. Nothing is uploaded.</p>
      <Drop caption="Add an audio file" hint="Saved to this browser" accept="audio/*" onFile={file => save({
        id: crypto.randomUUID(), name: file.name.replace(/\.[^.]+$/, ''), use: use === 'all' ? 'audiobooks' : use as Voice['use'], gender: 'unspecified', favourite: false, audio: file,
      })} />
      <Problem text={error} />
      <div className="filters">
        <div className="tabs" role="tablist">{(['all', 'favourites'] as const).map(id => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{title(id)}</button>)}</div>
        <input className="field" placeholder="Search voices" aria-label="Search voices" value={query} onChange={event => setQuery(event.target.value)} />
        <Dropdown label="Filter by use" value={use} onChange={setUse} options={languages([['all', 'Any use'], ...uses])} />
      </div>
      {rows.length === 0 && <p className="status">{voices.length === 0 ? 'No voices yet.' : 'No voice matches.'}</p>}
      <ul className="voices">
        {rows.map(voice => (
          <li key={voice.id}>
            <button className="button" aria-label={`Play ${voice.name}`} onClick={() => { if (playing === voice.id) void player.current?.play(); else setPlaying(voice.id) }}>Play</button>
            <input className="field" aria-label="Voice name" value={voice.name} onChange={event => save({ ...voice, name: event.target.value })} />
            <Dropdown label={`Use of ${voice.name}`} value={voice.use} onChange={value => save({ ...voice, use: value as Voice['use'] })} options={languages(uses)} />
            <Dropdown label={`Gender of ${voice.name}`} value={voice.gender} onChange={value => save({ ...voice, gender: value as Voice['gender'] })} options={GENDERS.map(id => ({ value: id, label: title(id) }))} />
            <button className="icon-button" aria-pressed={voice.favourite} aria-label={`Favourite ${voice.name}`} onClick={() => save({ ...voice, favourite: !voice.favourite })}>{voice.favourite ? '♥' : '♡'}</button>
            <button className="icon-button" aria-label={`Delete ${voice.name}`} onClick={() => remove(voice)}><Icon name="trash" /></button>
          </li>
        ))}
      </ul>
      {current && <div className="player"><strong>{current.name}</strong><audio key={current.id} ref={player} controls autoPlay src={source} /></div>}
    </Page>
  )
}

/** Record from the microphone and return the clip; stops itself before the 30 second REST limit. */
export function useRecorder(onClip: (clip: Blob, name: string) => void) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle')
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  useEffect(() => () => {
    const active = recorder.current
    if (!active) return
    active.onstop = null
    if (active.state !== 'inactive') active.stop()
    for (const track of active.stream.getTracks()) track.stop()
  }, [])
  const start = async () => {
    setError(''); setState('starting')
    try {
      const live = await navigator.mediaDevices.getUserMedia({ audio: true })
      const next = new MediaRecorder(live)
      const chunks: Blob[] = []
      const timer = setTimeout(() => { if (next.state === 'recording') next.stop() }, 29_000)
      next.ondataavailable = event => chunks.push(event.data)
      next.onstop = () => {
        clearTimeout(timer)
        for (const track of live.getTracks()) track.stop()
        setState('idle')
        onClip(new Blob(chunks, { type: next.mimeType }), next.mimeType.includes('mp4') ? 'clip.mp4' : 'clip.webm')
      }
      recorder.current = next
      next.start()
      setState('recording')
    } catch {
      setState('idle')
      setError('The microphone is unavailable. Allow access in the browser and try again.')
    }
  }
  return { state, error, start, stop: () => recorder.current?.stop() }
}

/** Transcribe one clip with Saaras; used by Dictate and by the chat composer's microphone. */
export async function transcribe(clip: Blob, name: string, mode = 'transcribe', language = 'unknown'): Promise<string> {
  const reply = await studio<{ transcript?: string }>('stt', { ...await upload(clip, name), mode, language })
  track('Speech to text', 1, 'clips')
  return reply.transcript ?? ''
}

export function Dictate() {
  const [text, setText] = useState('')
  const [language, setLanguage] = useState('unknown')
  const [mode, setMode] = useState('transcribe')
  const [tab, setTab] = useState<'output' | 'code'>('output')
  const task = useTask()
  const recorder = useRecorder((clip, name) => void task.run(async () => {
    const said = await transcribe(clip, name, mode, language)
    setText(current => (current ? `${current.trimEnd()} ` : '') + said)
  }))
  const code = formExample('/speech-to-text', 'clip.webm', { model: 'saaras:v4', mode, language_code: language }, 'transcript')
  return (
    <Playground heading="Dictate" reference={REFERENCES.transcribe} code={code} tab={tab} onTab={setTab}
      output={<><textarea className="prose" rows={12} aria-label="Dictated text" placeholder="Your words appear here. Each recording is added to the end." value={text} onChange={event => setText(event.target.value)} />{text && <Copy text={text} />}</>}>
      <p className="lead">Speak for up to 30 seconds at a time. Each recording is transcribed by Saaras and added to your text.</p>
      <div className="pair"><Select caption="Language" value={language} options={[['unknown', 'Detect automatically'], ...LANGUAGES]} onChange={setLanguage} /><Select caption="Mode" value={mode} options={MODES} onChange={setMode} /></div>
      <button type="button" className="button primary run" disabled={task.busy || recorder.state === 'starting'} onClick={() => recorder.state === 'recording' ? recorder.stop() : void recorder.start()}>
        {recorder.state === 'recording' ? 'Stop and transcribe' : task.busy ? 'Transcribing…' : 'Start dictating'}
      </button>
      <Problem text={task.error || recorder.error} />
    </Playground>
  )
}
