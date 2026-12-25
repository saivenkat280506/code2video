/** Document parsing: upload a PDF or image and read the extracted text. */
import { useEffect, useRef, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { NS } from '../i18n.ts'
import { studio, StudioFailure, upload } from './api.ts'
import { DropZone, Language, Playground, Problem, Result, useTask, type ResultTab } from './parts.tsx'
import { formExample, REFERENCES } from './snippets.ts'
import css from './Studio.module.css'

/** The parsed pages of a finished job. */
export interface Results {
  documents?: { pages?: { page_num: number; blocks?: { text: string; reading_order: number }[] }[] }[]
}

const FINISHED = ['completed', 'partially_completed', 'failed', 'rejected']

/** Delay between two status reads. */
const POLL_MS = 3000

/** Status reads before giving up: about five minutes. */
const POLLS = 100

/**
 * Flatten parsed blocks into readable text, page by page.
 * @param results - the job results.
 * @param heading - the line that opens a page.
 * @returns the document text.
 */
export function documentText(results: Results, heading: (page: number) => string): string {
  return (results.documents ?? []).flatMap(document => (document.pages ?? []).map(page => [
    heading(page.page_num),
    ...[...page.blocks ?? []].sort((a, b) => a.reading_order - b.reading_order).map(block => block.text),
  ].join('\n\n'))).join('\n\n')
}

/**
 * The document panel.
 * @param props - the translator.
 * @returns the page.
 */
export function DocumentsPage({ t }: PropsLocale<typeof NS>) {
  const [language, setLanguage] = useState('en-IN')
  const [status, setStatus] = useState('')
  const [output, setOutput] = useState('')
  const [partial, setPartial] = useState(false)
  const [tab, setTab] = useState<ResultTab>('code')
  const alive = useRef(true)
  const task = useTask(t)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const parse = (file: File) => task.run(async () => {
    setOutput('')
    setPartial(false)
    setTab('output')
    setStatus(t('documents.uploading'))
    try {
      const job = await studio<{ job_id: string }>('parse', { ...await upload(file, file.name), language })
      for (let attempt = 0; attempt < POLLS && alive.current; attempt++) {
        const state = await studio<{ status: string; usage?: { pages_processed?: number; pages_total?: number } }>(`job/${job.job_id}`)
        if (FINISHED.includes(state.status)) {
          if (state.status === 'failed' || state.status === 'rejected') {
            throw new StudioFailure('request', t('documents.failed', { status: state.status }))
          }
          const results = await studio<Results>(`results/${job.job_id}`)
          setPartial(state.status === 'partially_completed')
          setOutput(documentText(results, page => t('documents.page', { page: String(page) })))
          return
        }
        setStatus(t('documents.reading', {
          done: String(state.usage?.pages_processed ?? 0), total: String(state.usage?.pages_total ?? '?'),
        }))
        await new Promise(resolve => setTimeout(resolve, POLL_MS))
      }
      throw new StudioFailure('request', t('documents.pending'))
    } finally {
      setStatus('')
    }
  })

  const code = [
    formExample('/doc-ai/v1/job/parse', 'document.pdf', { language, output_format: 'json' }, 'job_id'),
    '// Poll /doc-ai/v1/job/{job_id}/status, then read /doc-ai/v1/job/{job_id}/results.',
  ].join('\n')
  return (
    <Playground
      t={t}
      heading={t('documents.title')}
      lead={t('documents.lead')}
      reference={REFERENCES.documents}
      code={code}
      tab={tab}
      onTab={setTab}
      output={status !== ''
        ? <p role="status" className={css.empty}>{status}</p>
        : output !== '' && <Result key={output} text={output} t={t} />}
    >
      <DropZone
        caption={t('documents.choose')}
        hint={t('documents.hint')}
        browse={t('drop.browse')}
        accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff,.docx"
        disabled={task.busy}
        onFile={(file) => { void parse(file) }}
      />
      <Language caption={t('documents.language')} value={language} onChange={setLanguage} />
      <Problem message={task.error || (partial ? t('documents.partial') : '')} />
    </Playground>
  )
}
