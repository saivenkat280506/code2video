/** Sidebar glyphs for the Studio entries. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Make a 16-unit line glyph.
 * @param path - SVG path data.
 * @returns the glyph component.
 */
export const glyph = (path: string) => function StudioIcon({ size }: Pick<PropsRuntime<'sidebar.panellist'>, 'size'>) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

export const SpeechIcon = glyph('M2.5 6v4h2.5l3.5 3V3L5 6H2.5zm8.5-.5a3.5 3.5 0 010 5m1.8-7a6 6 0 010 9')
export const TranscribeIcon = glyph('M8 2a2 2 0 012 2v4a2 2 0 01-4 0V4a2 2 0 012-2zM3.5 8a4.5 4.5 0 009 0M8 12.5V14')
export const TranslateIcon = glyph('M2 4h7M5.5 2.5V4m2 0c-.7 3-2.5 4.8-5 6m2-4c1 1.8 2.3 3 4 3.8M8.500 14l2.750-6.500L14 14m-4.500-2h3.500')
export const VoicesIcon = glyph('M2.500 7v2M5 4.500v7M8 2.500v11M11 5v6M13.500 7v2')
export const DocumentIcon = glyph('M4 2h5l3 3v9H4V2zm5 0v3h3M6 8.500h4M6 11h4')
