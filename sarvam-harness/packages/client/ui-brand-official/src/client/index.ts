/** Harness brand occupants, home shortcuts and Studio pages for the shared sidebar, home and main panel. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { HarnessBrandMark, HarnessBrandName, HarnessHeroBrandMark } from './Brand.tsx'
import type { CapabilityActions } from './capabilities.tsx'
import { ExplorePage } from './ExplorePage.tsx'
import { HomeStarters } from './HomeStarters.tsx'
import { NS } from './i18n.ts'
import { de, en, es, fr, ja, pt, ru, zh } from './locales.ts'
import { SpeechPage } from './studio/SpeechPage.tsx'
import { TranscribePage } from './studio/TranscribePage.tsx'
import { TranslatePage } from './studio/TranslatePage.tsx'
import { DocumentsPage } from './studio/DocumentsPage.tsx'
import { VoicesPage } from './studio/VoicesPage.tsx'
import { DocumentIcon, glyph, SpeechIcon, TranscribeIcon, TranslateIcon, VoicesIcon } from './studio/icons.tsx'

export type { StudioLocaleKey } from './locales.ts'

const STUDIO = [
  ['studio-speech', 'speech.title', SpeechPage, SpeechIcon],
  ['studio-transcribe', 'transcribe.title', TranscribePage, TranscribeIcon],
  ['studio-translate', 'translate.title', TranslatePage, TranslateIcon],
  ['studio-documents', 'documents.title', DocumentsPage, DocumentIcon],
  ['studio-voices', 'voices.title', VoicesPage, VoicesIcon],
] as const

const ExploreIcon = glyph('M8 14A6 6 0 108 2a6 6 0 000 12zM10.500 5.500L9 9l-3.500 1.500L7 7z')

/** Required services: the shared UI slot registry and the dictionaries. */
export const inject = ['slots', 'locale']

/**
 * Replace the built-in artwork with the Harness identity and add the Studio pages with their home shortcuts.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-brand-official: dictionaries')
  const t = ctx.locale.bind(NS)
  const actions = (): CapabilityActions => ({
    startWith: (prompt) => { ctx.get('uiWorkspace')?.startSession(undefined, { prompt, whenDraftExists: 'append' }) },
    openPanel: (panel) => { ctx.get('layout')?.selectPanel(panel) },
  })
  ctx.slots.inject('conversation.hero.footer', () => ctx.slots.register({
    name: 'conversation.hero.footer', id: 'home-starters', locale: NS, inject: actions,
  }, HomeStarters))
  const explore = 'explore' as MainPanelId
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: explore, locale: NS, inject: actions }, ExplorePage))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist', id: explore, order: 30, label: () => t('explore.title'),
  }, ExploreIcon))
  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({
    name: 'conversation.hero.brand.mark',
  }, HarnessHeroBrandMark))
  for (const [index, [id, title, Page, Icon]] of STUDIO.entries()) {
    const key = id as MainPanelId
    ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key, locale: NS }, Page))
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
      name: 'sidebar.panellist', id: key, order: 20 + index, label: () => t(title),
    }, Icon))
  }
  if (process.env.DSH_CLIENT_BUILD_PROFILE !== 'official') return
  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, HarnessBrandMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name', locale: NS }, HarnessBrandName)
    }))
}
