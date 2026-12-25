/** Speech to text: record or upload a short clip and read the transcript. */
import { useEffect, useRef, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { NS } from '../i18n.ts'
import { studio, upload } from './api.ts'
import { DropZone, Language, Playground, Problem, Result, Select, useTask, type ResultTab } from './parts.tsx'
import { formExample, REFERENCES } from './snippets.ts'
import css from './Studio.module.css'

const MODES = ['transcribe', 'translate', 'codemix', 'translit', 'verbatim'] as const

/** The REST endpoint accepts clips under 30 seconds. */
const LIMIT_MS = 29_000

/**
 * The speech-to-text panel.
 * @param props - the translator.
 * @returns the page.
 */
export function TranscribePage({ t }: PropsLocale<typeof NS>) {
  const [mode, setMode] = useState('transcribe')
  const [language, setLanguage] = useState('unknown')
  const [transcript, setTranscript] = useState('')
  const [recording, setRecording] = useState(false)
  const [starting, setStarting] = useState(false)
  const [tab, setTab] = useState<ResultTab>('code')
  const recorder = useRef<MediaRecorder | null>(null)
  const mounted = useRef(true)
  // The choices at the moment a recording ends, not when it started.
  const choices = useRef({ mode, language })
  choices.current = { mode, language }
  const task = useTask(t)

  // Leaving the page discards the recording and releases the microphone.
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const active = recorder.current
      if (active === null) return
      active.onstop = null
      if (active.state !== 'inactive') active.stop()
      for (const track of active.stream.getTracks()) track.stop()
    }
  }, [])

  const send = (clip: Blob, name: string) => task.run(async () => {
    setTranscript('')
    setTab('output')
    const reply = await studio<{ transcript?: string }>('stt', { ...await upload(clip, name), ...choices.current })
    setTranscript(reply.transcript || t('transcribe.empty'))
  })

  const record = async (): Promise<void> => {
    task.setError('')
    setStarting(true)
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const live = stream
      // Permission can arrive after the page was left.
      if (!mounted.current) {
        for (const track of live.getTracks()) track.stop()
        return
      }
      const next = new MediaRecorder(live)
      const chunks: Blob[] = []
      const timer = setTimeout(() => { if (next.state === 'recording') next.stop() }, LIMIT_MS)
      next.ondataavailable = (event) => { chunks.push(event.data) }
      next.onstop = () => {
        clearTimeout(timer)
        for (const track of live.getTracks()) track.stop()
        setRecording(false)
        void send(new Blob(chunks, { type: next.mimeType }), next.mimeType.includes('mp4') ? 'clip.mp4' : 'clip.webm')
      }
      recorder.current = next
      next.start()
      setRecording(true)
    } catch (_unavailable) {
      // A denied, missing or unsupported microphone leads to the same advice.
      for (const track of stream?.getTracks() ?? []) track.stop()
      task.setError(t('transcribe.microphone'))
    } finally {
      setStarting(false)
    }
  }

  const code = formExample('/speech-to-text', 'audio.wav', { model: 'saaras:v4', mode, language_code: language }, 'transcript')
  return (
    <Playground
      t={t}
      heading={t('transcribe.title')}
      lead={t('transcribe.lead')}
      reference={REFERENCES.transcribe}
      code={code}
      tab={tab}
      onTab={setTab}
      output={task.busy
        ? <p role="status" className={css.empty}>{t('transcribe.working')}</p>
        : transcript !== '' && <Result key={transcript} text={transcript} t={t} />}
    >
      <DropZone
        caption={t('transcribe.choose')}
        hint={t('transcribe.hint')}
        browse={t('drop.browse')}
        accept="audio/*"
        disabled={task.busy || recording || starting}
        onFile={(file) => { void send(file, file.name) }}
      />
      <div className={css.pair}>
        <Language caption={t('transcribe.spoken')} value={language} auto={['unknown', t('transcribe.detect')]} onChange={setLanguage} />
        <Select caption={t('transcribe.output')} value={mode} options={MODES.map(id => [id, t(`mode.${id}`)] as const)} onChange={setMode} />
      </div>
      <button
        type="button"
        className={css.primary}
        disabled={task.busy || starting}
        onClick={() => { if (recording) recorder.current?.stop(); else void record() }}
      >
        {recording ? t('transcribe.stop') : t('transcribe.start')}
      </button>
      <Problem message={task.error} />
    </Playground>
  )
}
