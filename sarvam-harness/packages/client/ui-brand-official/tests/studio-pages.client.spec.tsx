// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { en } from '../src/client/locales.ts'
import { upload, UPLOAD_LIMIT_MB } from '../src/client/studio/api.ts'
import { documentText, DocumentsPage } from '../src/client/studio/DocumentsPage.tsx'
import { SpeechPage } from '../src/client/studio/SpeechPage.tsx'
import { TranscribePage } from '../src/client/studio/TranscribePage.tsx'
import { TranslatePage } from '../src/client/studio/TranslatePage.tsx'

const dictionary: Record<string, string> = en
const t: ComponentProps<typeof TranslatePage>['t'] = (key, params = {}) =>
  Object.entries(params).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), dictionary[key] ?? key)
const props: ComponentProps<typeof TranslatePage> = { t }

/** Answer each fetch with the next reply. */
function replies(...next: [number, unknown][]) {
  const fetch = vi.fn(async () => {
    const [status, body] = next.shift() ?? [500, {}]
    return new Response(JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const type = (label: string, value: string): void => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
const click = (name: string): void => { fireEvent.click(screen.getByRole('button', { name })) }
const choose = (label: RegExp, file: File): void => { fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } }) }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('shows the request as code, with the key left to the environment, until a result arrives', () => {
  render(<SpeechPage {...props} />)
  expect(document.querySelector('pre')?.textContent).toContain('process.env.SARVAM_API_KEY')
  expect(document.querySelector('pre')?.textContent).toContain('"language_code": "hi-IN"')
  fireEvent.click(screen.getByRole('tab', { name: 'Output' }))
  expect(screen.getByText(en['playground.empty'])).toBeTruthy()
})

describe('translate page', () => {
  it('translates, then drops the result once the text changes', async () => {
    const fetch = replies([200, { translated_text: 'नमस्ते' }])
    render(<TranslatePage {...props} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Translate' }).disabled).toBe(true)
    type(en['translate.input'], 'hello')
    click('Translate')
    expect(await screen.findByText('नमस्ते')).toBeTruthy()
    expect(fetch).toHaveBeenCalledOnce()
    type(en['translate.input'], 'hello there')
    expect(screen.queryByText('नमस्ते')).toBeNull()
  })

  it('disables an over-long swapped result and shows the host message', async () => {
    replies([200, { translated_text: 'अ'.repeat(2001) }], [502, { message: 'Sarvam returned 400: no' }])
    render(<TranslatePage {...props} />)
    type(en['translate.input'], 'hello')
    click('Translate')
    await screen.findByRole('button', { name: 'Copy' })
    click('Swap')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Translate' }).disabled).toBe(true)
    type(en['translate.input'], 'short')
    click('Translate')
    expect(await screen.findByText('Sarvam returned 400: no')).toBeTruthy()
  })

  it('words an unreachable server and a refused clipboard', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    render(<TranslatePage {...props} />)
    type(en['translate.input'], 'hello')
    click('Translate')
    expect(await screen.findByText(en['error.network'])).toBeTruthy()
    replies([200, { translated_text: 'ok' }])
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => { throw new Error('denied') } } })
    click('Translate')
    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }))
    expect(await screen.findByText(en['error.copy'])).toBeTruthy()
  })
})

describe('speech page', () => {
  it('plays and offers the generated audio, and reports an empty reply', async () => {
    replies([200, { audios: ['AAAA'] }], [200, { audios: [] }])
    render(<SpeechPage {...props} />)
    click('Generate speech')
    expect((await screen.findByRole('link', { name: 'Download WAV' })).getAttribute('href')).toBe('data:audio/wav;base64,AAAA')
    click('Generate speech')
    expect(await screen.findByText(en['speech.empty'])).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Download WAV' })).toBeNull()
  })
})

describe('speech to text page', () => {
  it('transcribes a dropped file', async () => {
    replies([200, { transcript: 'dropped words' }])
    render(<TranscribePage {...props} />)
    const file = new File(['x'], 'a.wav', { type: 'audio/wav' })
    fireEvent.drop(screen.getByText(en['transcribe.choose']), { dataTransfer: { files: [file] } })
    expect(await screen.findByText('dropped words')).toBeTruthy()
  })

  it('transcribes a chosen file', async () => {
    replies([200, { transcript: 'hello world' }])
    render(<TranscribePage {...props} />)
    choose(/choose an audio file/i, new File(['x'], 'a.wav', { type: 'audio/wav' }))
    expect(await screen.findByText('hello world')).toBeTruthy()
  })

  it('releases a microphone granted after the page was left', async () => {
    const stop = vi.fn()
    let grant: (stream: unknown) => void = () => {}
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((resolve) => { grant = resolve }) } })
    const view = render(<TranscribePage {...props} />)
    click('Start recording')
    // A second request cannot start while the first waits for permission.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Start recording' }).disabled).toBe(true)
    view.unmount()
    await act(async () => { grant({ getTracks: () => [{ stop }] }) })
    expect(stop).toHaveBeenCalledOnce()
  })

  it('advises uploading when the microphone is refused', async () => {
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => { throw new Error('denied') } } })
    render(<TranscribePage {...props} />)
    click('Start recording')
    expect(await screen.findByText(en['transcribe.microphone'])).toBeTruthy()
  })
})

describe('documents page', () => {
  it('shows parsed pages in reading order and flags a partial job', async () => {
    replies(
      [200, { job_id: 'job' }],
      [200, { status: 'partially_completed' }],
      [200, { documents: [{ pages: [{ page_num: 1, blocks: [{ text: 'second', reading_order: 2 }, { text: 'first', reading_order: 1 }] }] }] }],
    )
    render(<DocumentsPage {...props} />)
    choose(/choose a file/i, new File(['x'], 'a.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText(en['documents.partial'])).toBeTruthy()
    expect(document.querySelector('pre')?.textContent).toBe('— Page 1 —\n\nfirst\n\nsecond')
  })

  it('reports a failed job', async () => {
    replies([200, { job_id: 'job' }], [200, { status: 'failed' }])
    render(<DocumentsPage {...props} />)
    choose(/choose a file/i, new File(['x'], 'a.pdf'))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toContain('failed') })
  })

  it('reads results that omit pages', () => {
    expect(documentText({}, String)).toBe('')
    expect(documentText({ documents: [{ pages: [{ page_num: 2 }] }] }, String)).toBe('2')
  })
})

it('refuses a file over the upload limit before reading it', async () => {
  const large = { size: UPLOAD_LIMIT_MB * 1024 * 1024 + 1, type: '' } as Blob
  await expect(upload(large, 'large.pdf')).rejects.toMatchObject({ kind: 'tooLarge' })
})
