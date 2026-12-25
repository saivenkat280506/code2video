/** Voice library: add your own audio files, file and favourite them, and play them. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { randomUUID } from '@deepseek-ai/dsh-util-crypto'
import type { NS } from '../i18n.ts'
import { DropZone, Problem, Select } from './parts.tsx'
import { browserVoices, GENDERS, USES, type Voice, type VoiceStore } from './voice-store.ts'
import studio from './Studio.module.css'
import css from './Voices.module.css'

/**
 * The voice library panel.
 * @param props - the translator and, for tests, where voices are kept.
 * @returns the page.
 */
export function VoicesPage({ t, store = browserVoices }: PropsLocale<typeof NS> & { store?: VoiceStore }) {
  const [voices, setVoices] = useState<readonly Voice[]>([])
  const [featured, setFeatured] = useState<Voice['use']>('audiobooks')
  const [tab, setTab] = useState<'all' | 'favourites'>('all')
  const [query, setQuery] = useState('')
  const [use, setUse] = useState('all')
  const [gender, setGender] = useState('all')
  const [playing, setPlaying] = useState('')
  const [unsaved, setUnsaved] = useState(false)
  const player = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    let shown = true
    store.load().then(
      (saved) => { if (shown) setVoices(added => [...saved.filter(({ id }) => !added.some(voice => voice.id === id)), ...added]) },
      () => { if (shown) setUnsaved(true) },
    )
    return () => { shown = false }
  }, [store])

  const current = voices.find(({ id }) => id === playing)
  const source = useMemo(() => current && URL.createObjectURL(current.audio), [current?.audio])
  useEffect(() => () => { if (source) URL.revokeObjectURL(source) }, [source])

  const keep = (work: Promise<void>): void => { work.catch(() => { setUnsaved(true) }) }
  const save = (voice: Voice): void => {
    setVoices(all => all.some(({ id }) => id === voice.id) ? all.map(old => old.id === voice.id ? voice : old) : [...all, voice])
    keep(store.put(voice))
  }
  const remove = (id: string): void => {
    setVoices(all => all.filter(voice => voice.id !== id))
    keep(store.remove(id))
  }
  const add = (file: File): void => {
    save({
      id: randomUUID(),
      name: file.name.replace(/\.[^.]+$/u, ''),
      use: featured,
      gender: 'unspecified',
      favourite: false,
      audio: file,
    })
  }

  const useNames = USES.map(id => [id, t(`voices.use.${id}`)] as const)
  const genderNames = GENDERS.map(id => [id, t(`voices.gender.${id}`)] as const)
  const favourites = voices.filter(voice => voice.favourite && voice.use === featured)
  const rows = voices.filter(voice => (tab === 'all' || voice.favourite)
    && (use === 'all' || voice.use === use)
    && (gender === 'all' || voice.gender === gender)
    && voice.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))

  return (
    <div className={studio.page}>
      <header className={studio.bar}><h1 className={studio.title}>{t('voices.title')}</h1></header>
      <div className={studio.columns}>
        <div className={css.column}>
          <div className={css.heading}>
            <h2 className={css.section}>{t('voices.featured')}</h2>
            <div className={css.chips} role="group" aria-label={t('voices.featured')}>
              {useNames.map(([id, name]) => (
                <button key={id} type="button" className={css.chip} aria-pressed={featured === id} onClick={() => { setFeatured(id) }}>
                  {name}
                </button>
              ))}
            </div>
          </div>
          {favourites.length === 0
            ? <p className={studio.empty}>{t('voices.featured.empty')}</p>
            : <ul className={css.cards}>
              {favourites.map(voice => (
                <li key={voice.id}>
                  <button type="button" className={css.card} onClick={() => { setPlaying(voice.id) }}>
                    <span className={css.art} aria-hidden="true">{voice.name.charAt(0).toLocaleUpperCase()}</span>
                    <span className={css.name}>{voice.name}</span>
                    <span className={css.detail}>{t(`voices.use.${voice.use}`)}</span>
                  </button>
                </li>
              ))}
            </ul>}

          <h2 className={css.section}>{t('voices.list')}</h2>
          <DropZone caption={t('voices.add')} hint={t('voices.add.hint')} browse={t('drop.browse')} accept="audio/*" disabled={false} onFile={add} />
          <Problem message={unsaved ? t('voices.unsaved') : ''} />
          <div className={studio.tabs} role="tablist">
            {(['all', 'favourites'] as const).map(id => (
              <button key={id} type="button" role="tab" className={studio.tab} aria-selected={tab === id} onClick={() => { setTab(id) }}>
                {t(`voices.tab.${id}`)}
              </button>
            ))}
          </div>
          <div className={css.filters}>
            <input
              type="search"
              className={css.search}
              aria-label={t('voices.search')}
              placeholder={t('voices.search')}
              value={query}
              onChange={(event) => { setQuery(event.target.value) }}
            />
            <Select caption={t('voices.column.use')} value={use} options={[['all', t('voices.any')], ...useNames]} onChange={setUse} />
            <Select caption={t('voices.column.gender')} value={gender} options={[['all', t('voices.any')], ...genderNames]} onChange={setGender} />
          </div>
          {rows.length === 0
            ? <p className={studio.empty}>{voices.length === 0 ? t('voices.empty') : t('voices.none')}</p>
            : <ul className={css.rows}>
              {rows.map(voice => (
                <li key={voice.id} className={css.row}>
                  <button
                    type="button"
                    className={css.play}
                    aria-label={t('voices.play', { name: voice.name })}
                    aria-current={playing === voice.id ? 'true' : undefined}
                    onClick={() => {
                      if (playing === voice.id) void player.current?.play()
                      else setPlaying(voice.id)
                    }}
                  >
                    <span className={css.triangle} aria-hidden="true" />
                  </button>
                  <input
                    className={css.rename}
                    aria-label={t('voices.name')}
                    value={voice.name}
                    onChange={(event) => { save({ ...voice, name: event.target.value }) }}
                  />
                  <select
                    className={css.pick}
                    aria-label={t('voices.use.of', { name: voice.name })}
                    value={voice.use}
                    onChange={(event) => { save({ ...voice, use: USES.find(id => id === event.target.value) ?? voice.use }) }}
                  >
                    {useNames.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                  <select
                    className={css.pick}
                    aria-label={t('voices.gender.of', { name: voice.name })}
                    value={voice.gender}
                    onChange={(event) => { save({ ...voice, gender: GENDERS.find(id => id === event.target.value) ?? voice.gender }) }}
                  >
                    {genderNames.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                  <button
                    type="button"
                    className={css.action}
                    aria-pressed={voice.favourite}
                    aria-label={t('voices.favourite', { name: voice.name })}
                    onClick={() => { save({ ...voice, favourite: !voice.favourite }) }}
                  >
                    <span aria-hidden="true">{voice.favourite ? '♥' : '♡'}</span>
                  </button>
                  <button type="button" className={css.action} aria-label={t('voices.remove', { name: voice.name })} onClick={() => { remove(voice.id) }}>
                    <span aria-hidden="true">✕</span>
                  </button>
                </li>
              ))}
            </ul>}
        </div>
      </div>
      {current && (
        <footer className={css.player}>
          <span className={css.name}>{current.name}</span>
          <audio key={current.id} ref={player} controls autoPlay src={source} />
        </footer>
      )}
    </div>
  )
}
