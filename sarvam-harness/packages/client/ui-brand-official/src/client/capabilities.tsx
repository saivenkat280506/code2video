/** What the harness can do, each with an example request; shown on the home and the Explore page. */
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { glyph } from './studio/icons.tsx'

/** The kinds of work the Explore page filters by. */
export const CATEGORIES = ['code', 'research', 'planning', 'language'] as const

/** Capabilities that open a new conversation with an example request, each with the kind of work it belongs to. */
export const CAPABILITIES = [
  ['commands', glyph('M2 3h12v10H2zM4.500 6l2 2-2 2M8 10.500h3.500'), 'code'],
  ['files', glyph('M4 2h5l3 3v9H4zM9 2v3h3M6 9.500h4'), 'code'],
  ['search', glyph('M7 12a5 5 0 100-10 5 5 0 000 10zM10.600 10.600L14 14'), 'code'],
  ['web', glyph('M8 14A6 6 0 108 2a6 6 0 000 12zM2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12'), 'research'],
  ['plan', glyph('M3 4l1 1 2-2M3 9l1 1 2-2M8.500 4.500H13M8.500 9.500H13M8.500 13H13'), 'planning'],
  ['language', glyph('M2 4h7M5.500 2.500V4m2 0c-.7 3-2.500 4.800-5 6m2-4c1 1.800 2.300 3 4 3.800M8.500 14l2.750-6.500L14 14m-4.500-2h3.500'), 'language'],
  ['schedule', glyph('M8 14A6 6 0 108 2a6 6 0 000 12zM8 4.500V8l2.500 1.500'), 'planning'],
] as const

/** The glyph of the card that leads to connectors. */
export const ToolsIcon = glyph('M6 2v3M10 2v3M4.500 5h7v3a3.500 3.500 0 01-7 0zM8 11.500V14')

/** One capability id. */
export type CapabilityId = (typeof CAPABILITIES)[number][0]

/** What the cards do. */
export interface CapabilityActions {
  /** Open a new conversation with this request in its composer. */
  startWith: (prompt: string) => void
  /** Open one page in the main panel. */
  openPanel: (panel: MainPanelId) => void
}
