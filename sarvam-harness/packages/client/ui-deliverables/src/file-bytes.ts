/** Serve a Session-readable file's bytes with HTTP ranges, so a page can show images, video, audio and PDF in place. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-workspace-files'
import type {} from '@deepseek-ai/dsh-client-connection'
import type { WorkspaceFileScope as Scope } from '@deepseek-ai/dsh-api-workspace-files'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { remoteErrorOf } from '@deepseek-ai/dsh-typert-protocol'

export const FILE_BYTES_PATH = '/api/workspace-file.raw'

/** Bytes read from the file at a time while streaming a response. Stays under the service's window cap. */
const CHUNK = 1024 * 1024

/** Only types a browser renders without running script in this origin; anything else downloads. */
const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  ico: 'image/x-icon', avif: 'image/avif', svg: 'image/svg+xml',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
  pdf: 'application/pdf',
}

/** The byte span a `Range` header asks for, or undefined when no byte of the file satisfies it. */
function spanOf(header: string, size: number): { start: number; end: number } | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (match === null || (!match[1] && !match[2])) return undefined
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1
  return start <= end ? { start, end } : undefined
}

/**
 * Stream one span, a window at a time as the client takes it. A media element needs the whole
 * range it asked for: over the desktop's application scheme a shortened one does not play.
 */
function streamSpan(ctx: Context, scope: Scope, path: string, start: number, end: number, signal: AbortSignal): ReadableStream<Uint8Array> {
  let offset = start
  return new ReadableStream({
    async pull(controller) {
      const length = Math.min(CHUNK, end - offset + 1)
      const { data } = await ctx.workspaceFiles.readBytes(scope, path, { range: { offset, length } }, signal)
      if (data.length === 0) throw new Error(`file-bytes: "${path}" became shorter while being sent`)
      controller.enqueue(new Uint8Array(data))
      offset += data.length
      if (offset > end) controller.close()
    },
  })
}

/**
 * Answer one file request. Reading goes through `workspaceFiles`, so the path rules are exactly
 * those of the existing `readBytes` Remote.
 */
async function handleFileBytes(ctx: Context, request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams
  const id = query.get('sessionId')
  const path = query.get('path')
  if (!id || !path) return new Response('Invalid file coordinates.', { status: 400 })
  try {
    const scope = await ctx.workspaceFiles.scopeOf(id as SessionId, request.signal)
    if (scope === undefined) return new Response('File Session not found.', { status: 404 })
    const { bytes: size } = await ctx.workspaceFiles.stat(scope, path, request.signal)
    const extension = /\.([^./\\]+)$/.exec(path)?.[1]?.toLowerCase() ?? ''
    const type = MEDIA_TYPES[extension]
    const headers = new Headers({
      'content-type': type ?? 'application/octet-stream',
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      'accept-ranges': 'bytes',
    })
    if (type === undefined) headers.set('content-disposition', 'attachment')
    // An SVG opened as its own document could run script with this origin's cookie.
    if (type === 'image/svg+xml') headers.set('content-security-policy', 'sandbox; default-src \'none\'; style-src \'unsafe-inline\'')
    const range = request.headers.get('range')
    if (size === undefined) {
      const file = await ctx.workspaceFiles.readBytes(scope, path, {}, request.signal)
      return new Response(new Uint8Array(file.data), { headers })
    }
    const span = range === null ? { start: 0, end: size - 1 } : spanOf(range, size)
    if (span === undefined || range !== null && span.start >= size) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
    }
    const { start, end } = span
    headers.set('content-length', String(end - start + 1))
    if (range !== null) headers.set('content-range', `bytes ${start}-${end}/${size}`)
    const body = end < start ? null : streamSpan(ctx, scope, path, start, end, request.signal)
    return new Response(body, { status: range === null ? 200 : 206, headers })
  } catch (error: unknown) {
    request.signal.throwIfAborted()
    const code = remoteErrorOf(error)?.code
    const status = code === 'workspace-file/too-large' ? 413
      : code === 'session/not-found' || code === 'workspace-file/not-found' || code === 'workspace-file/not-regular-file' ? 404 : 500
    return new Response('File unavailable.', { status })
  }
}

/**
 * Register the byte route inside Connection's authentication fence.
 * @param ctx - host context carrying file and connection services.
 */
export function registerFileBytes(ctx: Context): void {
  ctx.connection.fetch.register({
    path: FILE_BYTES_PATH, methods: ['GET'], requestBody: 'buffered',
    fetch: request => handleFileBytes(ctx, request),
  })
}
