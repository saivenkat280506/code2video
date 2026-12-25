/** The Explore page: every capability as a card that starts a conversation. */
import { useState } from 'react'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { CAPABILITIES, CATEGORIES, ToolsIcon, type CapabilityActions } from './capabilities.tsx'
import type { NS } from './i18n.ts'
import css from './ExplorePage.module.css'

/**
 * Render the capability cards.
 * @param props - the translator and the card actions.
 * @returns the page.
 */
export function ExplorePage({ t, startWith, openPanel }: PropsLocale<typeof NS> & CapabilityActions) {
  const [shown, setShown] = useState<'all' | (typeof CATEGORIES)[number]>('all')
  const cards = CAPABILITIES.filter(([, , category]) => shown === 'all' || shown === category)
  return (
    <div className={css.page}>
      <div className={css.column}>
        <h1 className={css.title}>{t('explore.title')}</h1>
        <p className={css.lead}>{t('explore.lead')}</p>
        <div className={css.filters} role="group" aria-label={t('explore.filter')}>
          {(['all', ...CATEGORIES] as const).map(id => (
            <button key={id} type="button" className={css.filter} aria-pressed={shown === id} onClick={() => { setShown(id) }}>
              {t(`explore.filter.${id}`)}
            </button>
          ))}
        </div>
        <ul key={shown} className={css.grid}>
          {cards.map(([id, Icon]) => (
            <li key={id}>
              <button type="button" className={css.card} onClick={() => { startWith(t(`cap.${id}.prompt`)) }}>
                <span className={css.icon} aria-hidden="true"><Icon size={20} /></span>
                <span className={css.name}>{t(`cap.${id}.title`)}</span>
                <span className={css.detail}>{t(`cap.${id}.detail`)}</span>
                <span className={css.example}>{t(`cap.${id}.prompt`)}</span>
                <span className={css.action}>{t('explore.try')}</span>
              </button>
            </li>
          ))}
          {shown === 'all' && (
            <li>
              <button type="button" className={css.card} onClick={() => { openPanel('plugins' as MainPanelId) }}>
                <span className={css.icon} aria-hidden="true"><ToolsIcon size={20} /></span>
                <span className={css.name}>{t('cap.tools.title')}</span>
                <span className={css.detail}>{t('cap.tools.detail')}</span>
                <span className={css.action}>{t('explore.open')}</span>
              </button>
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}
