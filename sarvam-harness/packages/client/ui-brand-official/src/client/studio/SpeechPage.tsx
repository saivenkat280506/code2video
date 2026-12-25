/** Text to speech: type, choose a voice, listen and download. */
import { useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { NS } from '../i18n.ts'
import { studio, StudioFailure } from './api.ts'
import { Language, Playground, Problem, Select, useTask, type ResultTab } from './parts.tsx'
import { jsonExample, REFERENCES } from './snippets.ts'
import css from './Studio.module.css'

const VOICES = ['shubh', 'aditya', 'ritu', 'priya', 'neha', 'rahul', 'pooja', 'rohan', 'simran', 'kavya', 'amit', 'dev']
  .map(id => [id, id.charAt(0).toUpperCase() + id.slice(1)] as const)

/** Starting sample, in the starting language. */
const SAMPLE = 'नमस्ते! आज हम क्या बनाएँ?'

const LIMIT = 2500

/**
 * The text-to-speech panel.
 * @param props - the translator.
 * @returns the page.
 */
export function SpeechPage({ t }: PropsLocale<typeof NS>) {
  const [text, setText] = useState(SAMPLE)
  const [language, setLanguage] = useState('hi-IN')
  const [speaker, setSpeaker] = useState('shubh')
  const [pace, setPace] = useState(1)
  const [audio, setAudio] = useState('')
  const [tab, setTab] = useState<ResultTab>('code')
  const task = useTask(t)
  const speak = () => task.run(async () => {
    setAudio('')
    setTab('output')
    const reply = await studio<{ audios?: string[] }>('tts', { text, language, speaker, pace })
    const first = reply.audios?.[0]
    if (first === undefined) throw new StudioFailure('request', t('speech.empty'))
    setAudio(`data:audio/wav;base64,${first}`)
  })
  const code = jsonExample('/text-to-speech', {
    model: 'bulbul:v3', text, language_code: language, speaker, pace, output_audio_codec: 'wav',
  }, 'audios')
  return (
    <Playground
      t={t}
      heading={t('speech.title')}
      lead={t('speech.lead')}
      reference={REFERENCES.speech}
      code={code}
      tab={tab}
      onTab={setTab}
      output={audio !== '' && (
        <section className={css.card}>
          <audio controls autoPlay src={audio} />
          <a className={css.secondary} href={audio} download="speech.wav">{t('speech.download')}</a>
        </section>
      )}
    >
      <div className={css.pair}>
        <Language caption={t('common.language')} value={language} onChange={setLanguage} />
        <Select caption={t('speech.voice')} value={speaker} options={VOICES} onChange={setSpeaker} />
      </div>
      <textarea
        aria-label={t('speech.input')}
        rows={7}
        maxLength={LIMIT}
        value={text}
        onChange={(event) => { setText(event.target.value) }}
      />
      <span className={css.count}>{text.length} / {LIMIT}</span>
      <label className={css.field}>
        <span>{t('speech.pace', { pace: pace.toFixed(1) })}</span>
        <input type="range" min="0.5" max="2" step="0.1" value={pace} onChange={(event) => { setPace(Number(event.target.value)) }} />
      </label>
      <button type="button" className={css.primary} disabled={task.busy || text.trim() === ''} onClick={() => { void speak() }}>
        {task.busy ? t('speech.generating') : t('speech.generate')}
      </button>
      <Problem message={task.error} />
    </Playground>
  )
}
