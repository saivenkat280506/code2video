/** The work panel's file viewer: pictures, video, audio, PDF, Markdown and text of any file the chat can read. */
import { useEffect, useState } from 'react'
import { call, useLoad, type Harness } from './harness.ts'
import { Markdown, Status, useAction } from './ui.tsx'
import { closeFile } from './viewer-store.ts'
import { BrowserFileActions } from '../../../../packages/client/ui-file-actions/src/client/files.ts'
import type { DesktopFileActions } from '../../../../packages/client/ui-file-actions/src/types.ts'
import './file-viewer.css'

let fileActions: BrowserFileActions | undefined
const files = () => fileActions ??= new BrowserFileActions((window as { dshDesktop?: { fileActions?: DesktopFileActions } }).dshDesktop?.fileActions)

const KINDS: readonly (readonly [RegExp, 'image' | 'video' | 'audio' | 'pdf' | 'markdown'])[] = [
  [/\.(png|jpe?g|gif|webp|bmp|ico|avif|svg)$/i, 'image'],
  [/\.(mp4|m4v|mov|webm|ogv)$/i, 'video'],
  [/\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i, 'audio'],
  [/\.pdf$/i, 'pdf'],
  [/\.(md|markdown)$/i, 'markdown'],
]

const size = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`

export function FileViewer({ harness, sessionId, path }: { harness: Harness; sessionId: string; path: string }) {
  const kind = KINDS.find(([pattern]) => pattern.test(path))?.[1]
  const media = kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'pdf'
  const info = useLoad<any>(() => call(harness.remote.workspaceFiles.stat(sessionId, path)), [sessionId, path])
  const content = useLoad<any>(
    () => media ? Promise.resolve(undefined) : call(harness.remote.workspaceFiles.read(sessionId, path, {})), [sessionId, path])
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [path, info.data?.version])
  const action = useAction()
  const [actualSize, setActualSize] = useState(false)
  const [wrap, setWrap] = useState(false)
  const [copied, setCopied] = useState(false)
  const src = `api/workspace-file.raw?${new URLSearchParams({ sessionId, path, v: String(info.data?.version ?? '') })}`
  const name = path.split(/[/\\]/).pop() || path
  // Text that is binary, or media this browser cannot decode.
  const unpreviewable = failed || (!media && content.error !== undefined)
  const reload = () => { setFailed(false); void info.reload(); if (!media) void content.reload() }
  const reveal = () => call(harness.remote.session.openWorkspacePath({ path: info.data.absolutePath, action: 'reveal' }))
  const openDefault = () => call(harness.remote.session.openWorkspacePath({ path: info.data.absolutePath }))
  const copyPath = async () => {
    await navigator.clipboard.writeText(info.data.absolutePath)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const download = () => files().save({
    url: new URL(src, window.location.href).href, name,
    read: async (signal) => {
      const response = await fetch(src, { signal })
      if (!response.ok) throw new Error('The file could not be downloaded.')
      return response.blob()
    },
  }, files().canSaveAs ? 'saveAs' : 'download')
  return (
    <div className="viewer">
      <div className="pane-bar">
        <button className="button" onClick={closeFile}>Back</button>
        <span className="viewer-name" title={info.data?.absolutePath ?? path}><strong>{name}</strong><small>{path}</small></span>
        <span className="grow" />
        <button className="button" onClick={reload}>Reload</button>
      </div>
      {info.data && <div className="pane-bar viewer-tools">
        <button className="button" onClick={() => void action.run(copyPath)}>{copied ? 'Copied' : 'Copy path'}</button>
        <button className="button" disabled={action.busy} onClick={() => void action.run(download)}>Download</button>
        <button className="button" disabled={action.busy} title="Open with the default app of the computer running the harness" onClick={() => void action.run(openDefault)}>Open in app</button>
        <button className="button" disabled={action.busy} onClick={() => void action.run(reveal)}>Reveal</button>
        {!unpreviewable && kind === 'image' && <button className="button" aria-pressed={actualSize} onClick={() => setActualSize(!actualSize)}>Actual size</button>}
        {!unpreviewable && !media && kind !== 'markdown' && <button className="button" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>Wrap lines</button>}
      </div>}
      <Status loading={info.loading || content.loading} error={info.error ?? action.error} />
      {info.data && (unpreviewable ? (
        <div className="panel-notice">
          <p><strong>{name}</strong>{info.data.bytes === undefined ? '' : ` · ${size(info.data.bytes)}`}</p>
          <small>Can't preview this file.{content.error ? ` ${content.error}` : ''}</small>
        </div>
      ) : kind === 'image' ? <div className={`viewer-stage${actualSize ? ' actual' : ''}`}><img src={src} alt={name} onError={() => setFailed(true)} /></div>
        : kind === 'video' ? <div className="viewer-stage"><video key={src} src={src} controls playsInline onError={() => setFailed(true)} /></div>
          : kind === 'audio' ? <div className="viewer-stage"><audio key={src} src={src} controls onError={() => setFailed(true)} /></div>
            : kind === 'pdf' ? <iframe className="viewer-frame" src={src} title={name} />
              : content.data && (
                <div className="viewer-text">
                  {kind === 'markdown'
                    ? <Markdown text={content.data.text} base={path} />
                    : <pre className={`viewer-code${wrap ? ' wrap' : ''}`}>{content.data.text.split('\n').map((line: string, index: number) => <span key={index}>{line || ' '}</span>)}</pre>}
                  {!content.data.eof && <p className="status">Only the first {content.data.lines} lines are shown.</p>}
                </div>
              ))}
    </div>
  )
}
