import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildJobs, buildTranscript } from './src/transcript.ts'

let seq = 0
const entry = (type: string, data: any) => ({ event: { type, seq: ++seq, data } })
const ref = { attachmentId: 'sha256:abc', mediaType: 'image/png', bytes: 3, width: 1, height: 1, name: 'shot.png' }
const block = { type: 'image', attachment: ref }
const call = (callId: string) => entry('tool/call', { callId, name: 'read', arguments: '{"file_path":"a.png"}' })
const result = (callId: string, content: any[]) => entry('tool/result', { message: { toolCallId: callId, content, isError: false } })

test('keeps the images of user messages, tool results and nested screenshots', () => {
  const rows = buildTranscript([
    entry('user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: 'look' }, block] }),
    call('c1'), result('c1', [{ type: 'text', text: '<type>image</type>' }, block]),
    entry('user/message', { source: { kind: 'ptc-mode' }, content: [block] }),
  ])
  const [user, tool, context] = rows as any[]
  assert.deepEqual(user.images.map((image: any) => [image.attachment.attachmentId, image.mediaType, image.name]), [['sha256:abc', 'image/png', 'shot.png']])
  assert.equal(tool.images.length, 1)
  assert.equal(context.images.length, 0)
})

test('lists only jobs that outlive their tool call', () => {
  const job = (type: string, jobId: string, callId: string, status?: string) => entry(type, { jobId, kind: 'bash', label: jobId, toolCall: { callId }, status })
  const jobs = buildJobs([
    call('c1'), job('job/registered', 'quick', 'c1'), job('job/settled', 'quick', 'c1', 'completed'), result('c1', []),
    call('c2'), job('job/registered', 'server', 'c2'), result('c2', []),
  ])
  assert.deepEqual(jobs.map(item => [item.id, item.status]), [['server', 'running']])
})
