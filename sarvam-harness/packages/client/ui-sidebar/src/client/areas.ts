/**
 * Product areas of the official build's two-level sidebar: a rail of areas beside a panel that lists the chosen
 * area's pages. A main panel belongs to the first area that claims its id, and to the agent area otherwise.
 */
import type { ComponentType } from 'react'
import {
  IconGlobeOutlineRegular, IconMicrophoneOutlineRegular, IconNewChatOutlineRegular, IconPluginPinwheelOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SidebarKey } from './locales.ts'

/** The areas the rail offers. */
export type SidebarAreaId = 'agent' | 'studio' | 'explore' | 'extend'

/** One rail area. */
export interface SidebarArea {
  readonly id: SidebarAreaId
  /** Dictionary key of its name. */
  readonly label: SidebarKey
  readonly Icon: ComponentType<{ size?: number }>
  /** Whether this area claims a main panel. */
  readonly claims: (panelId: string) => boolean
}

/** Every area, in rail order. */
export const SIDEBAR_AREAS: readonly SidebarArea[] = [
  { id: 'agent', label: 'area.agent', Icon: IconNewChatOutlineRegular, claims: () => false },
  { id: 'studio', label: 'area.studio', Icon: IconMicrophoneOutlineRegular, claims: id => id.startsWith('studio-') },
  { id: 'explore', label: 'area.explore', Icon: IconGlobeOutlineRegular, claims: id => id === 'explore' },
  { id: 'extend', label: 'area.extend', Icon: IconPluginPinwheelOutlineRegular, claims: id => id === 'plugins' },
]

/**
 * Name the area one main panel belongs to.
 * @param panelId - the panel; null is the conversation.
 * @returns the claiming area, or the agent area.
 */
export function areaOf(panelId: string | null): SidebarAreaId {
  return panelId === null ? 'agent' : SIDEBAR_AREAS.find(area => area.claims(panelId))?.id ?? 'agent'
}
