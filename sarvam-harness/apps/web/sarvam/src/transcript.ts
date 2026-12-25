/** Folds a Session's event window into the rows the chat view renders. */
import { attachedDocumentName } from './harness.ts'
/** A picture in the chat: a stored attachment reference from the log, or inline base64 bytes. */
export interface ImageItem { name?: string; mediaType: string; attachment?: any; data?: string }

export type Row =
  | { kind: 'user'; key: string; text: string; images: ImageItem[]; documents: string[] }
  | { kind: 'context'; key: string; label: string; text: string; images: ImageItem[] }
  | { kind: 'assistant'; key: string; text: string; reasoning: string; live: boolean }
  | { kind: 'tool'; key: string; callId: string; name: string; args: string; result?: string; failed?: boolean; running: boolean; meta?: any; images?: ImageItem[] }
  | { kind: 'notice'; key: string; text: string; tone: 'info' | 'error' }

const textOf = (content: readonly any[] | undefined, type = 'text'): string =>
  (content ?? []).filter(block => block.type === type).map(block => block.text).join('\n')

const imagesOf = (content: readonly any[] | undefined): ImageItem[] =>
  (content ?? []).filter(block => block.type === 'image').map(block => ({
    mediaType: block.attachment?.mediaType ?? block.mediaType, name: block.attachment?.name ?? block.name,
    attachment: block.attachment, data: block.data,
  }))

/** One picture can arrive twice (a call's result and its nested delivery); show it once. */
const mergeImages = (current: readonly ImageItem[], added: readonly ImageItem[]): ImageItem[] =>
  [...new Map([...current, ...added].map(image => [image.attachment?.attachmentId ?? image.data, image])).values()]

export function buildTranscript(entries: readonly any[]): Row[] {
  const rows: Row[] = []
  const tools = new Map<string, Extract<Row, { kind: 'tool' }>>()
  const live = new Map<string, Extract<Row, { kind: 'assistant' }>>()

  const toolRow = (callId: string, name: string, args: string) => {
    let row = tools.get(callId)
    if (row === undefined) {
      row = { kind: 'tool', key: `tool-${callId}`, callId, name, args, running: true }
      tools.set(callId, row)
      rows.push(row)
    }
    return row
  }

  for (const entry of entries) {
    const { type, data, seq } = entry.event
    if (type === 'user/message') {
      const blocks: any[] = data.content ?? []
      const documents = blocks.filter(block => block.type === 'text').map(block => attachedDocumentName(block.text)).filter((name): name is string => name !== undefined)
      const text = blocks.filter(block => block.type === 'text' && attachedDocumentName(block.text) === undefined).map(block => block.text).join('\n')
      const images = imagesOf(blocks)
      if (data.source?.kind === 'user') rows.push({ kind: 'user', key: `u-${seq}`, text, images, documents })
      else {
        // Nested tool calls (code execution) deliver their screenshots this way, after the call that made them.
        const tool = images.length > 0 ? [...tools.values()].at(-1) : undefined
        if (tool) tool.images = mergeImages(tool.images ?? [], images)
        rows.push({ kind: 'context', key: `c-${seq}`, label: data.source?.summary ?? data.source?.kind ?? 'context', text, images: tool ? [] : images })
      }
    } else if (type === 'assistant/live-chunk') {
      const { attemptId, chunk } = data
      let row = live.get(attemptId)
      if (row === undefined) {
        row = { kind: 'assistant', key: `live-${attemptId}`, text: '', reasoning: '', live: true }
        live.set(attemptId, row)
        rows.push(row)
      }
      if (chunk.type === 'text-delta') row.text += chunk.text
      else if (chunk.type === 'reasoning-delta') row.reasoning += chunk.text
    } else if (type === 'assistant/message') {
      const text = textOf(data.message.content)
      const reasoning = textOf(data.message.content, 'reasoning')
      if (text !== '' || reasoning !== '') rows.push({ kind: 'assistant', key: `a-${seq}`, text, reasoning, live: false })
      if (data.interrupted) rows.push({ kind: 'notice', key: `i-${seq}`, text: 'Stopped', tone: 'info' })
    } else if (type === 'tool/call') {
      toolRow(data.callId, data.name, data.arguments)
    } else if (type === 'tool/result') {
      const row = toolRow(data.message.toolCallId, 'tool', '')
      row.running = false
      row.failed = data.message.isError === true
      row.result = textOf(data.message.content) || data.error?.reason || ''
      row.meta = data.meta
      const images = imagesOf(data.message.content)
      if (images.length > 0) row.images = mergeImages(row.images ?? [], images)
    } else if (type === 'turn/end') {
      for (const row of tools.values()) row.running = false
      const reason = data.reason
      if (reason?.kind === 'error' || reason?.kind === 'failed') {
        rows.push({ kind: 'notice', key: `e-${seq}`, tone: 'error', text: reason.error?.message ?? reason.message ?? 'The turn failed.' })
      }
    }
  }
  return rows
}

export function parseArgs(raw: string): Record<string, any> {
  try {
    const value = JSON.parse(raw)
    return value !== null && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

const KINDS: Array<[RegExp, string, string, string]> = [
  [/bash|shell|pwsh|command|terminal|exec/i, 'terminal', 'Ran', 'Running'],
  [/web_?search/i, 'globe', 'Searched the web for', 'Searching the web for'],
  [/web_?fetch|browser|fetch/i, 'globe', 'Opened', 'Opening'],
  [/search|grep|glob|find/i, 'search', 'Searched', 'Searching'],
  [/write|edit|patch|replace|create_file/i, 'edit', 'Edited', 'Editing'],
  [/read|view|list|^ls$/i, 'file', 'Read', 'Reading'],
  [/todo|plan/i, 'check', 'Updated the plan', 'Updating the plan'],
  [/ask_user/i, 'chat', 'Asked you', 'Asking you'],
  [/skill/i, 'skill', 'Used skill', 'Using skill'],
  [/agent|subagent|task/i, 'agent', 'Delegated', 'Delegating'],
]

export function toolSummary(row: Extract<Row, { kind: 'tool' }>) {
  const args = parseArgs(row.args)
  const subject = args.command ?? args.path ?? args.file_path ?? args.filePath ?? args.pattern ?? args.query ?? args.url ?? args.name ?? args.description ?? ''
  const match = KINDS.find(([pattern]) => pattern.test(row.name))
  const path: unknown = args.file_path ?? args.filePath ?? args.path
  return {
    args,
    icon: match?.[1] ?? 'tool',
    verb: match ? (row.running ? match[3] : match[2]) : row.name.replace(/_/g, ' '),
    subject: typeof subject === 'string' ? subject.split('\n')[0] : '',
    file: typeof path === 'string' && /[^/\\]\.[\w-]+$/.test(path) ? path : undefined,
    command: match?.[1] === 'terminal' && typeof args.command === 'string' ? args.command : '',
  }
}

/** A background job of this Session, folded from its `job/*` events. */
export interface Job { id: string; kind: string; label: string; callId?: string; status: string; detail?: string }

/** Jobs that outlive their tool call (or have none); a job that ends within its call is already shown by that call. */
export function buildJobs(entries: readonly any[]): Job[] {
  const jobs = new Map<string, Job>()
  const returned = new Set<string>()
  const background = new Set<string>()
  for (const { event: { type, data } } of entries) {
    if (type === 'tool/result') returned.add(data.message.toolCallId)
    else if (type === 'job/registered' || type === 'job/settled') {
      const callId: string | undefined = data.toolCall?.callId
      jobs.set(data.jobId, { id: data.jobId, kind: data.kind, label: data.label, callId, status: type === 'job/settled' ? data.status : 'running', detail: data.detail })
      if (callId === undefined || returned.has(callId)) background.add(data.jobId)
    }
  }
  return [...jobs.values()].filter(job => background.has(job.id) || (job.status === 'running' && returned.has(job.callId!)))
}
