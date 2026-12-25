/** Product identity: the name with its model attribution; the brand carries no logo artwork. */
import { IconPanelLeftOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { NS } from './i18n.ts'
import css from './Brand.module.css'

/**
 * Occupy the sidebar mark. The collapsed rail shows this panel glyph on its expand control; the sidebar hides the
 * mark beside the name.
 * @returns the rail-only glyph.
 */
export function HarnessBrandMark() {
  return <span data-rail-only=""><IconPanelLeftOutlineRegular size={18} /></span>
}

/**
 * Occupy the home mark with nothing, so the built-in fallback artwork is not drawn.
 * @returns nothing.
 */
export function HarnessHeroBrandMark() {
  return null
}

/**
 * The product name with an explicit Sarvam attribution.
 * @param props - the translator.
 * @returns the wordmark text.
 */
export function HarnessBrandName({ t }: PropsLocale<typeof NS>) {
  return (
    <span className={css.wordmark}>
      <span className={css.name}>{t('brand.name')}</span>
      <span className={css.attribution}>{t('brand.attribution')}</span>
    </span>
  )
}
