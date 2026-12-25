/** Layout and controls shared by the Studio pages. */
import { useState, type ReactNode } from 'react'
import { CodeBlock, IconBrowseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { StudioTranslate } from '../i18n.ts'
import { LANGUAGES, StudioFailure, UPLOAD_LIMIT_MB } from './api.ts'
import css from './Studio.module.css'

/** Which side of a result column is shown. */
export type ResultTab = 'code' | 'output'

/**
 * Playground frame: a title bar, the request form, and its example code beside the result.
 * @param props - copy, the example, the chosen tab, the result and the form.
 * @returns the framed page.
 */
export function Playground({ t, heading, lead, reference, code, tab, onTab, output, children }: {
  t: StudioTranslate
  heading: string
  lead: string
  reference: string
  code: string
  tab: ResultTab
  onTab: (tab: ResultTab) => void
  /** The result; absent shows what to do to get one. */
  output: ReactNode
  children: ReactNode
}) {
  return (
    <div className={css.page}>
      <header className={css.bar}>
        <h1 className={css.title}>{heading}</h1>
        <a className={css.secondary} href={reference} target="_blank" rel="noreferrer">
          <IconBrowseOutlineRegular />
          {t('playground.reference')}
        </a>
      </header>
      <div className={css.columns}>
        <div className={css.grid}>
          <div className={css.form}>
            <p className={css.lead}>{lead}</p>
            {children}
          </div>
          <div className={css.result}>
            <div className={css.tabs} role="tablist">
              {(['code', 'output'] as const).map(id => (
                <button key={id} type="button" role="tab" className={css.tab} aria-selected={tab === id} onClick={() => { onTab(id) }}>
                  {t(`playground.${id}`)}
                </button>
              ))}
            </div>
            <div key={tab} className={css.panel} role="tabpanel">
              {tab === 'code'
                ? <CodeBlock code={code} lang="javascript" lineNumbers copyLabel={t('playground.copyCode')} copiedLabel={t('common.copied')} />
                : output || <p className={css.empty}>{t('playground.empty')}</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * A file target that accepts a drop or a click.
 * @param props - copy, accepted types, availability and the file handler.
 * @returns the target.
 */
export function DropZone({ caption, hint, browse, accept, disabled, onFile }: {
  caption: string
  hint: string
  browse: string
  accept: string
  disabled: boolean
  onFile: (file: File) => void
}) {
  return (
    <label
      className={css.drop}
      data-disabled={disabled || undefined}
      onDragOver={(event) => { event.preventDefault() }}
      onDrop={(event) => {
        event.preventDefault()
        const file = event.dataTransfer.files[0]
        if (file && !disabled) onFile(file)
      }}
    >
      <span className={css.dropText}>
        <span>{caption}</span>
        <span className={css.hint}>{hint}</span>
      </span>
      <span className={css.browse} aria-hidden="true">{browse}</span>
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) onFile(file)
        }}
      />
    </label>
  )
}

/**
 * Labelled select.
 * @param props - caption, current value, choices and change handler.
 * @returns the control.
 */
export function Select({ caption, value, options, onChange }: {
  caption: string
  value: string
  options: readonly (readonly [string, string])[]
  onChange: (value: string) => void
}) {
  return (
    <label className={`${css.field} ${css.choice}`}>
      <span>{caption}</span>
      <select value={value} onChange={(event) => { onChange(event.target.value) }}>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  )
}

/**
 * Language select, optionally led by an automatic choice.
 * @param props - caption, current value, automatic choice and change handler.
 * @returns the control.
 */
export function Language(props: { caption: string; value: string; auto?: [string, string]; onChange: (value: string) => void }) {
  const options = props.auto === undefined ? LANGUAGES : [props.auto, ...LANGUAGES]
  return <Select caption={props.caption} value={props.value} options={options} onChange={props.onChange} />
}

/**
 * Word one failure for the reader.
 * @param reason - what the task threw.
 * @param t - the translator.
 * @returns the message to show.
 */
export function describeFailure(reason: unknown, t: StudioTranslate): string {
  if (!(reason instanceof StudioFailure)) return reason instanceof Error ? reason.message : String(reason)
  if (reason.message !== '') return reason.message
  switch (reason.kind) {
    case 'request': return t('error.request', { status: String(reason.status) })
    case 'network': return t('error.network')
    case 'file': return t('error.file')
    case 'tooLarge': return t('error.tooLarge', { limit: String(UPLOAD_LIMIT_MB) })
  }
}

/**
 * Busy and error state around one asynchronous action.
 * @param t - the translator that words failures.
 * @returns the state and the runner.
 */
export function useTask(t: StudioTranslate) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (task: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (reason) {
      setError(describeFailure(reason, t))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run, setError }
}

/**
 * Error line, announced to assistive technology.
 * @param props - the message; an empty one renders nothing.
 * @returns the line.
 */
export function Problem({ message }: { message: string }) {
  return message === '' ? null : <p role="alert" className={css.error}>{message}</p>
}

/**
 * Result text with a copy button.
 * @param props - the text and the translator.
 * @returns the block.
 */
export function Result({ text, t }: { text: string; t: StudioTranslate }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch (_refused) {
      // A refused or missing clipboard is reported beside the button.
      setState('failed')
    }
  }
  return (
    <section className={css.card} aria-live="polite">
      <pre className={css.output}>{text}</pre>
      <button type="button" className={css.secondary} onClick={() => { void copy() }}>
        {state === 'copied' ? t('common.copied') : t('common.copy')}
      </button>
      <Problem message={state === 'failed' ? t('error.copy') : ''} />
    </section>
  )
}
