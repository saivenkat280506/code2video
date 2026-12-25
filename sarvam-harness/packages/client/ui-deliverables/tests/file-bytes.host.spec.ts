/** The byte route: ranges, content types and the refusals. */
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { WorkspaceFiles } from '@deepseek-ai/dsh-api-workspace-files'
import { ConnectionAuthentication, HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import { afterEach, describe, expect, it } from 'vitest'
import { FILE_BYTES_PATH, registerFileBytes } from '../src/file-bytes.ts'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
  cleanups.length = 0
})

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'dsh-file-bytes-'))
  cleanups.push(() => rm(root, { recursive: true, force: true }))
  const cwd = join(root, 'workspace')
  await mkdir(cwd)
  await writeFile(join(cwd, 'a.mp4'), '0123456789')
  await writeFile(join(cwd, 'a.svg'), '<svg/>')
  await writeFile(join(cwd, 'a.html'), '<script></script>')
  await writeFile(join(cwd, 'big.bin'), Buffer.alloc(200))
  await writeFile(join(cwd, 'long.mp4'), Buffer.alloc(3 * 1024 * 1024 + 5, 7))
  const ctx = new Context()
  cleanups.push(() => ctx.fiber.dispose())
  await ctx.plugin(LocalFileSystem, { cwd })
  ctx.provide('sandboxPolicy', { workspaceRoot: cwd, resolve: () => ({ workspaceRoot: cwd }) } as never)
  ctx.provide('sessions', { get: (id: string) => id === 'owner' ? {} : undefined } as never)
  await ctx.plugin({
    inject: ['fs', 'sandboxPolicy'],
    apply: (scope) => {
      new WorkspaceFiles(scope, {
        maxBytes: 2 * 1024 * 1024, maxFileBytes: 100, maxLines: 100, maxEntries: 100,
        search: { maxResults: 100, maxEntries: 1000, graceMs: 3000, timeoutMs: 30000, stderrMaxBytes: 65536 },
      })
    },
  })
  new ConnectionAuthentication(ctx)
  const connection = new HostConnectionService(ctx, [])
  await ctx.plugin({ inject: ['connection', 'workspaceFiles'], apply: registerFileBytes })
  const handler = connection.createSharedFetchHandler('/api')
  return (path: string, range?: string, sessionId = 'owner') => handler.fetch(new Request(
    `http://localhost${FILE_BYTES_PATH}?${new URLSearchParams({ sessionId, path })}`,
    range === undefined ? {} : { headers: { range } }), connection.browserPeer)
}

describe('file byte route', () => {
  it('answers whole files and byte ranges with a media type', async () => {
    const get = await fixture()
    const whole = await get('a.mp4')
    expect([whole.status, whole.headers.get('content-type'), await whole.text()]).toEqual([200, 'video/mp4', '0123456789'])
    for (const [range, span, body] of [['bytes=2-4', '2-4', '234'], ['bytes=7-', '7-9', '789'], ['bytes=-2', '8-9', '89']]) {
      const part = await get('a.mp4', range)
      expect([part.status, part.headers.get('content-range'), await part.text()]).toEqual([206, `bytes ${span}/10`, body])
    }
    expect((await get('a.mp4', 'bytes=10-')).status).toBe(416)
    // Longer than one read window and the whole-file cap: still the full requested span.
    const long = await get('long.mp4', 'bytes=1-')
    expect([long.headers.get('content-length'), (await long.arrayBuffer()).byteLength]).toEqual(['3145732', 3145732])
  })

  it('never serves a script-capable document and refuses what it cannot read', async () => {
    const get = await fixture()
    const html = await get('a.html')
    expect([html.headers.get('content-type'), html.headers.get('content-disposition')]).toEqual(['application/octet-stream', 'attachment'])
    expect((await get('a.svg')).headers.get('content-security-policy')).toContain('sandbox')
    expect((await (await get('big.bin')).arrayBuffer()).byteLength).toBe(200)
    expect((await get('missing.png')).status).toBe(404)
    expect((await get('a.mp4', undefined, 'other')).status).toBe(404)
  })
})
