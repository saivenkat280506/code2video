/** The dictionary namespace this plugin owns, and the translator its components receive. */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { StudioLocaleKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Harness brand, home shortcut and Studio page copy. */
    'harnessStudio': StudioLocaleKey
  }
}

/** Namespace of this plugin's dictionaries. */
export const NS = 'harnessStudio'

/** The translator a component registered under {@link NS} receives. */
export type StudioTranslate = PropsLocale<typeof NS>['t']
