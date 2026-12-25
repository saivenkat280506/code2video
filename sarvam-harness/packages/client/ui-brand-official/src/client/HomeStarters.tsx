/** Starting points under the composer on the empty home. */
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { CAPABILITIES, type CapabilityActions } from './capabilities.tsx'
import type { NS } from './i18n.ts'
import css from './HomeStarters.module.css'

/** The capabilities the home offers first. */
const STARTERS = ['files', 'commands', 'web', 'language']

/**
 * Render the starters as chips; choosing one places its request in the composer.
 * @param props - the translator and the card actions.
 * @returns the chip row.
 */
export function HomeStarters({ t, startWith }: PropsLocale<typeof NS> & Pick<CapabilityActions, 'startWith'>) {
  return (
    <nav className={css.starters} aria-label={t('home.starters')}>
      {CAPABILITIES.filter(([id]) => STARTERS.includes(id)).map(([id, Icon]) => (
        <button key={id} type="button" className={css.chip} onClick={() => { startWith(t(`cap.${id}.prompt`)) }}>
          <Icon size={16} />
          {t(`cap.${id}.title`)}
        </button>
      ))}
    </nav>
  )
}
