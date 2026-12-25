/** Thumbnails of the pictures in a chat, each opening full size in a lightbox. */
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { call, useLoad, type Harness } from './harness.ts'
import type { ImageItem } from './transcript.ts'
import { Icon } from './icons.tsx'
import './image-view.css'

/** The Session whose attachment reads the thumbnails below use. */
export const SessionImages = createContext<{ harness: Harness; sessionId: string } | undefined>(undefined)

// Attachment ids are content addresses, so one read serves every place that shows the picture.
const cache = new Map<string, Promise<string>>()

function imageUrl(harness: Harness, sessionId: string, image: ImageItem): Promise<string> {
  if (image.data !== undefined) return Promise.resolve(`data:${image.mediaType};base64,${image.data}`)
  const id: string = image.attachment.attachmentId
  let url = cache.get(id)
  if (url === undefined) {
    url = call<{ data: string }>(harness.remote.session.attachment({ sessionId, attachment: image.attachment }))
      .then(value => `data:${image.mediaType};base64,${value.data}`)
    cache.set(id, url)
    url.catch(() => cache.delete(id))
  }
  return url
}

function Lightbox({ url, name, onClose }: { url: string; name: string; onClose(): void }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    close.current?.focus()
    // Captured first, so Escape closes only the picture. The close button is the one control, so Tab stays on it.
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Tab') return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('keydown', key, true); before?.focus() }
  }, [])
  // Portalled: the work panel and tool cards would otherwise clip a fixed overlay.
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={name} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <button ref={close} type="button" className="icon-button" aria-label="Close image" onClick={onClose}><Icon name="close" /></button>
      <img src={url} alt={name} />
    </div>,
    document.body,
  )
}

function Thumb({ image }: { image: ImageItem }) {
  const session = useContext(SessionImages)!
  const loaded = useLoad(() => imageUrl(session.harness, session.sessionId, image), [session.harness, session.sessionId, image.attachment?.attachmentId, image.data])
  const [open, setOpen] = useState(false)
  const name = image.name ?? 'image'
  if (loaded.error !== undefined) return <button type="button" className="thumb failed" title={loaded.error} onClick={() => void loaded.reload()}>Image unavailable. Retry</button>
  return (
    <>
      <button type="button" className="thumb" aria-label={`Open ${name}`} title={name} disabled={!loaded.data} onClick={() => setOpen(true)}>
        {loaded.data ? <img src={loaded.data} alt="" /> : 'Loading…'}
      </button>
      {open && loaded.data && <Lightbox url={loaded.data} name={name} onClose={() => setOpen(false)} />}
    </>
  )
}

export function Thumbnails({ images }: { images: readonly ImageItem[] }) {
  return <div className="thumbs">{images.map((image, index) => <Thumb key={image.attachment?.attachmentId ?? index} image={image} />)}</div>
}
