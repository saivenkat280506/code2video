/** Translation between Indian languages and English. */
import { useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { NS } from '../i18n.ts'
import { studio, StudioFailure } from './api.ts'
import { Language, Playground, Problem, Result, useTask, type ResultTab } from './parts.tsx'
import { jsonExample, REFERENCES } from './snippets.ts'
import css from './Studio.module.css'

const LIMIT = 2000

/**
 * The translation panel.
 * @param props - the translator.
 * @returns the page.
 */
export function TranslatePage({ t }: PropsLocale<typeof NS>) {
  const [text, setText] = useState('')
  const [source, setSource] = useState('en-IN')
  const [target, setTarget] = useState('hi-IN')
  const [output, setOutput] = useState('')
  const [tab, setTab] = useState<ResultTab>('code')
  const task = useTask(t)
  const translate = () => task.run(async () => {
    setOutput('')
    setTab('output')
    const reply = await studio<{ translated_text?: string }>('translate', { text, source, target })
    if (reply.translated_text === undefined) throw new StudioFailure('request', '', 502)
    setOutput(reply.translated_text)
  })
  // A result no longer matches once its text or languages change.
  const edit = (change: () => void): void => {
    change()
    setOutput('')
    task.setError('')
  }
  const code = jsonExample('/translate', {
    model: 'sarvam-translate:v1', input: text, source_language_code: source, target_language_code: target,
  }, 'translated_text')
  return (
    <Playground
      t={t}
      heading={t('translate.title')}
      lead={t('translate.lead')}
      reference={REFERENCES.translate}
      code={code}
      tab={tab}
      onTab={setTab}
      output={output !== '' && <Result key={output} text={output} t={t} />}
    >
      <div className={css.swapRow}>
        <Language caption={t('translate.from')} value={source} onChange={(value) => { edit(() => { setSource(value) }) }} />
        <button
          type="button"
          className={css.secondary}
          disabled={task.busy}
          onClick={() => {
            edit(() => {
              setSource(target)
              setTarget(source)
              if (output) setText(output)
            })
          }}
        >
          {t('translate.swap')}
        </button>
        <Language caption={t('translate.to')} value={target} onChange={(value) => { edit(() => { setTarget(value) }) }} />
      </div>
      <textarea
        aria-label={t('translate.input')}
        placeholder={t('translate.placeholder')}
        rows={8}
        maxLength={LIMIT}
        value={text}
        readOnly={task.busy}
        onChange={(event) => { edit(() => { setText(event.target.value) }) }}
      />
      <span className={css.count}>{text.length} / {LIMIT}</span>
      <button
        type="button"
        className={css.primary}
        disabled={task.busy || text.trim() === '' || text.length > LIMIT || source === target}
        onClick={() => { void translate() }}
      >
        {task.busy ? t('translate.working') : t('translate.action')}
      </button>
      <Problem message={task.error} />
    </Playground>
  )
}
