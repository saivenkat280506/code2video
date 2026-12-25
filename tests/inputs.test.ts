import { deflateSync } from 'node:zlib'
import test from 'node:test'
import assert from 'node:assert/strict'
import { handleApi } from '../src/api.ts'
import { handlePublic } from '../src/public.ts'
import { memoryCounters } from '../src/limits.ts'
import { SarvamError } from '../src/sarvam.ts'
import { bodyLimit, handleInputs, plainText, trimText, cutWav, lastWord, pdfPages } from '../src/inputs.ts'

function wav(seconds: number, rate = 16000) {
  const out = Buffer.alloc(44 + Math.round(seconds * rate) * 2)
  out.write('RIFF', 0)
  out.writeUInt32LE(out.length - 8, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(rate, 24)
  out.writeUInt32LE(rate * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(out.length - 44, 40)
  return out.toString('base64')
}
const clip = { audio: wav(2), mime: 'audio/wav' }
const png = { file: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]).toString('base64'), mime: 'image/png' }
function fake(replies: Record<string, unknown> = {}) {
  const calls: { path: string; body: any }[] = []
  const all: Record<string, unknown> = {
    '/v2/dictate': { text: 'How do boats float?', language_code: 'or-IN' },
    '/doc-ai/v1/job/parse': { job_id: 'job-1', status: 'pending' },
    '/doc-ai/v1/job/job-1/status': { status: 'completed' },
    '/doc-ai/v1/job/job-1/results': {
      documents: [
        {
          page_count: 2,
          pages: [
            {
              page_num: 1,
              blocks: [
                { text: 'Boats **float** because water pushes up.', layout_tag: 'paragraph', reading_order: 2 },
                { text: '# Floating', layout_tag: 'section-title', reading_order: 1 },
                { text: 'Chapter 4', layout_tag: 'header', reading_order: 0 },
              ],
            },
            { page_num: 2, blocks: [{ text: 'SECOND PAGE', layout_tag: 'paragraph', reading_order: 1 }] },
          ],
        },
      ],
    },
    '/voices/clone': { audio_b64: wav(1, 24000) },
    ...replies,
  }
  return {
    calls,
    async call(path: string, init: RequestInit) {
      calls.push({ path, body: init.body })
      const value = all[path]
      if (value instanceof Error) throw value
      return new Response(JSON.stringify(value))
    },
    async words() {
      return []
    },
    async speak() {
      return { audios: [wav(1, 24000)] }
    },
  }
}

test('dictation asks for clean text in the spoken language and maps Odia', async () => {
  const s = fake()
  const r = await handleInputs('/api/dictate', clip, s)
  assert.deepEqual(r, { status: 200, body: { text: 'How do boats float?', language: 'od-IN' } })
  const form = s.calls[0].body as FormData
  assert.equal(form.get('language_code'), 'auto')
  assert.equal(form.get('mode'), 'codemix')
  assert.equal(form.get('style'), '{"preset":"clean"}')
  const quiet = await handleInputs('/api/dictate', clip, fake({ '/v2/dictate': { text: '', language_code: null } }))
  assert.deepEqual(quiet.body, { text: '' })
})

test('bad recordings and files are refused before Sarvam is called', async () => {
  const s = fake()
  for (const [path, body] of [
    ['/api/dictate', null],
    ['/api/dictate', { ...clip, mime: 'audio/webm' }],
    ['/api/dictate', { ...clip, audio: 'not base64!' }],
    ['/api/dictate', { ...clip, audio: Buffer.from('hello there').toString('base64') }],
    ['/api/dictate', { ...clip, audio: wav(31) }],
    ['/api/page', { ...png, mime: 'image/gif' }],
    ['/api/page', { ...png, mime: 'application/pdf' }],
    ['/api/page', { ...png, file: Buffer.alloc(3 * 1024 * 1024 + 1).toString('base64') }],
    ['/api/page', { ...png, language: 'xx' }],
  ] as const)
    assert.equal((await handleInputs(path, body, s)).status, 400)
  assert.equal(s.calls.length, 0)
})

test('a page is read through a signed job, first page only, as plain text', async () => {
  const s = fake()
  const { body } = await handleInputs('/api/page', { ...png, language: 'hi-IN' }, s)
  assert.equal((s.calls[0].body as FormData).get('language'), 'hi-IN')
  const done = await handleInputs('/api/page', { job: body.job }, s)
  assert.deepEqual(done.body, { status: 'done', text: 'Floating Boats float because water pushes up.', trimmed: false, pages: 2 })
  const before = s.calls.length
  for (const job of ['job-1', `${body.job}x`, `x${body.job}`, 7])
    assert.equal((await handleInputs('/api/page', { job }, s)).status, 403)
  assert.equal(s.calls.length, before)
})

test('a job still running asks for no results, and a failed one says so', async () => {
  for (const [status, expected] of [['running', 200], ['failed', 422]] as const) {
    const s = fake({ '/doc-ai/v1/job/job-1/status': { status } })
    const { body } = await handleInputs('/api/page', png, s)
    assert.equal((await handleInputs('/api/page', { job: body.job }, s)).status, expected)
    assert.equal(s.calls.length, 2)
  }
})

test('page text is cleaned and cut at a sentence end', () => {
  assert.equal(plainText('<table><tr><th>A</th><td>1 &amp; 2</td></tr></table>\n- [link](http://x) x<y'), 'A 1 & 2 link x<y')
  assert.deepEqual(trimText('One two. Three four. Five six seven.', 24), { text: 'One two. Three four.', trimmed: true })
  assert.deepEqual(trimText('एक दो। तीन चार पांच छह', 10), { text: 'एक दो।', trimmed: true })
})

test('own voice needs consent and sends the clip inline, never creating a voice', async () => {
  const s = fake()
  const body = { text: 'A boat floats.', language: 'ta-IN', ref: { audio: wav(12, 24000), mime: 'audio/wav', consent: true } }
  for (const ref of [null, { ...body.ref, consent: 'true' }, { ...body.ref, consent: undefined }, { ...body.ref, audio: wav(16) }])
    assert.equal((await handleApi('/api/voice', { ...body, ref }, s)).status, 400)
  assert.equal(s.calls.length, 0)
  const r = await handleApi('/api/voice', body, s)
  assert.equal(r.status, 200)
  assert.deepEqual(Object.keys(r.body as object), ['audio', 'duration', 'words'])
  assert.deepEqual(s.calls.map((c) => c.path), ['/voices/clone'])
  const form = s.calls[0].body as FormData
  assert.equal(form.get('language_code'), 'ta-IN')
  assert.equal(form.get('speech_sample_rate'), '24000')
  assert.ok(form.get('ref_audio'))
  const busy = fake({ '/voices/clone': new SarvamError('Sarvam request failed (429).', 429) })
  assert.match(((await handleApi('/api/voice', body, busy)).body as any).error, /\(429\)/)
})

test('the public site limits dictations and pages, and refunds failures', async () => {
  const counters = memoryCounters()
  const ask = (path: string, body: unknown, sarvam = fake()) =>
    handlePublic(path, body, { ip: '203.0.113.9', host: 'x.test' }, { sarvam, counters, secret: 's' })
  const down = fake({ '/v2/dictate': new SarvamError('Sarvam took too long to answer.') })
  // Two failures a day are given back.
  for (let i = 0; i < 2; i++) assert.equal((await ask('/api/dictate', clip, down)).status, 500)
  for (let i = 0; i < 10; i++) assert.equal((await ask('/api/dictate', clip)).status, 200)
  assert.equal((await ask('/api/dictate', clip)).status, 429)
  let job = ''
  for (let i = 0; i < 3; i++) job = (await ask('/api/page', png)).body.job
  assert.equal((await ask('/api/page', png)).status, 429)
  // Polling costs no page.
  assert.equal((await ask('/api/page', { job })).status, 200)
})

test('only the input paths take larger bodies, all under Vercel limits', () => {
  assert.equal(bodyLimit('/api/plan'), 200 * 1024)
  assert.ok(bodyLimit('/api/page') > (3 * 1024 * 1024 * 4) / 3 && bodyLimit('/api/page') < 4.5 * 1024 * 1024)
})

test('sounds after the last word of a cloned voice are found and cut', () => {
  const hear = (text: string) => text.split(' ').map((word) => ({ text: word }))
  assert.equal(lastWord('Saving adds up to a lot.', hear('Saving adds up to a lot. eighteen four seven nt')).last, 5)
  assert.equal(lastWord('रोज़ थोड़ा बचाएँ।', hear('रोज़ थोड़ा बचाएँ। आई आई आई')).last, 2)
  assert.equal(lastWord('It is one lot', hear('It is one lot')).last, 3)
  assert.ok(lastWord('Saving adds up to a lot.', hear('आई आई आई आई')).wrong > 0.5)
  const wav = Buffer.alloc(44 + 48000)
  wav.write('RIFF', 0); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(48000, 40)
  const cut = cutWav(wav, 0.5)
  assert.equal(cut.length, 44 + 24000)
  assert.equal(new DataView(cut.buffer).getUint32(40, true), 24000)
})

test('a recording is measured by its real size, and only a one-page PDF is read', async () => {
  const wav = (rate: number, seconds: number, byteRate = rate * 2) => {
    const b = Buffer.alloc(44 + rate * 2 * seconds)
    b.write('RIFF', 0); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
    b.writeUInt32LE(rate, 24); b.writeUInt32LE(byteRate, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40)
    return b.toString('base64')
  }
  const say = async (audio: string) => (await handleInputs('/api/dictate', { audio, mime: 'audio/wav' }, fake())).status
  assert.equal(await say(wav(16000, 5)), 200)
  assert.equal(await say(wav(8000, 60, 96000)), 400)
  assert.equal(await say(wav(8000, 60)), 400)
  const page = '/Type /Page /Parent 1 0 R'
  assert.equal(pdfPages(Buffer.from(`%PDF-1.4 /Type /Pages ${page}`)), 1)
  assert.equal(pdfPages(Buffer.from(`%PDF-1.4 ${page} ${page}`)), 2)
  const packed = deflateSync(Buffer.from(`${page} ${page} ${page}`))
  assert.equal(pdfPages(Buffer.concat([Buffer.from('%PDF-1.5 << /Type /ObjStm /N 3 /Filter /FlateDecode >>\nstream\n'), packed, Buffer.from('\nendstream')])), 3)
})
