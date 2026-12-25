/** One dropdown for every choice in the app: a button that opens a listbox popover, searchable when long. */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons.tsx'

export interface Option { value: string; label: string; group?: string; hint?: string; icon?: ReactNode }

/** Grouped options from `[group, [[value, label], …]]` pairs, used for model lists. */
export const grouped = (groups: readonly (readonly [string, readonly (readonly [string, string])[]])[]): Option[] =>
  groups.flatMap(([group, items]) => items.map(([value, label]) => ({ value, label, group })))

export const plain = (items: readonly (readonly [string, string])[]): Option[] => items.map(([value, label]) => ({ value, label }))

const ENGLISH: Record<string, string> = {
  'en-IN': 'English', 'hi-IN': 'Hindi', 'bn-IN': 'Bengali', 'gu-IN': 'Gujarati', 'kn-IN': 'Kannada', 'ml-IN': 'Malayalam',
  'mr-IN': 'Marathi', 'od-IN': 'Odia', 'pa-IN': 'Punjabi', 'ta-IN': 'Tamil', 'te-IN': 'Telugu',
}

/** Language choices labelled in their own script, with the English name beside them so search finds either. */
export const languages = (items: readonly (readonly [string, string])[]): Option[] =>
  items.map(([value, label]) => ({ value, label, ...ENGLISH[value] && ENGLISH[value] !== label ? { hint: ENGLISH[value] } : {} }))

export function Dropdown({ value, options, onChange, label, icon, variant = 'pill', placeholder, disabled, searchable, footer, className, onOpen }: {
  value: string
  options: readonly Option[]
  onChange(value: string): void
  /** Accessible name; also the caption of the `field` variant. */
  label: string
  icon?: ReactNode
  variant?: 'pill' | 'quiet' | 'field' | 'small'
  placeholder?: string
  disabled?: boolean
  /** Extra class on the button; also gives it a tooltip, for places that collapse it to its icon. */
  className?: string
  /** Runs each time the menu opens, such as to refresh the options. */
  onOpen?(): void
  /** Shows a filter box; defaults to on for more than eight options. */
  searchable?: boolean
  /** Extra action rows below the options, such as "Add folder…". */
  footer?: readonly { label: string; icon?: string; run(): void }[]
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number }>()
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const current = options.find(option => option.value === value)
  const filter = searchable ?? options.length > 8
  const shown = useMemo(() => {
    const text = query.trim().toLowerCase()
    return text ? options.filter(option => `${option.label} ${option.value} ${option.group ?? ''} ${option.hint ?? ''}`.toLowerCase().includes(text)) : options
  }, [options, query])
  const rows = shown.length + (footer?.length ?? 0)

  // Fixed positioning in a portal keeps the menu clear of scrolling and clipped containers; it opens upward near the bottom.
  useLayoutEffect(() => {
    if (!open || !trigger.current) return
    const measure = () => {
      const box = trigger.current!.getBoundingClientRect()
      const below = window.innerHeight - box.bottom - 12
      const above = box.top - 12
      const width = Math.max(box.width, 220)
      const left = Math.min(box.left, window.innerWidth - width - 8)
      setPlace(below >= 260 || below >= above
        ? { left, top: box.bottom + 6, width, maxHeight: Math.min(380, below) }
        : { left, bottom: window.innerHeight - box.top + 6, width, maxHeight: Math.min(380, above) })
    }
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => { window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true) }
  }, [open])

  useEffect(() => {
    if (!open) return
    onOpen?.()
    setQuery('')
    setActive(Math.max(0, options.findIndex(option => option.value === value)))
    const close = (event: MouseEvent) => {
      if (!trigger.current?.contains(event.target as Node) && !list.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  // A refresh can add options above the current one; keep the highlight on the selection.
  useEffect(() => { if (open && !query) setActive(Math.max(0, options.findIndex(option => option.value === value))) }, [options.length])
  useEffect(() => { list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' }) }, [active, open])

  const commit = (index: number) => {
    if (index < shown.length) { const option = shown[index]!; if (option.value !== value) onChange(option.value) }
    else footer?.[index - shown.length]?.run()
    setOpen(false)
    trigger.current?.focus()
  }
  const keys = (event: React.KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) { event.preventDefault(); setOpen(true) }
      return
    }
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus() }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(rows - 1, index + 1)) }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, index - 1)) }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0) }
    else if (event.key === 'End') { event.preventDefault(); setActive(rows - 1) }
    else if (event.key === 'Enter') { event.preventDefault(); if (rows > 0) commit(active) }
    else if (event.key === 'Tab') setOpen(false)
  }

  let lastGroup: string | undefined
  const button = (
    <button ref={trigger} type="button" className={`dropdown ${variant}${className ? ` ${className}` : ''}`} title={className ? `${label}: ${current?.label ?? placeholder ?? 'none'}` : undefined} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
      aria-label={`${label}: ${current?.label ?? placeholder ?? 'none'}`} disabled={disabled} onClick={() => setOpen(!open)} onKeyDown={keys}>
      {icon ?? current?.icon}
      <span className="dropdown-value">{current?.label ?? placeholder ?? 'Choose'}</span>
      <Icon name="down" size={14} />
    </button>
  )
  return (
    <>
      {variant === 'field' ? <div className="labelled"><span>{label}</span>{button}</div> : button}
      {open && place && createPortal(
        <div ref={list} className="dropdown-menu" style={{ left: place.left, top: place.top, bottom: place.bottom, width: place.width, maxHeight: place.maxHeight }} onKeyDown={keys}>
          {filter && <label className="dropdown-search"><Icon name="search" size={14} /><input autoFocus placeholder="Search" aria-label={`Search ${label}`} value={query} onChange={(event) => { setQuery(event.target.value); setActive(0) }} /></label>}
          <div id={id} role="listbox" aria-label={label} className="dropdown-options">
            {shown.map((option, index) => {
              const heading = option.group && option.group !== lastGroup ? option.group : undefined
              lastGroup = option.group
              return (
                <div key={`${option.group ?? ''}-${option.value}`}>
                  {heading && <div className="dropdown-group">{heading}</div>}
                  <button type="button" role="option" data-index={index} aria-selected={option.value === value} className={index === active ? 'active' : ''}
                    onMouseEnter={() => setActive(index)} onClick={() => commit(index)}>
                    {option.icon}
                    <span className="dropdown-text"><span>{option.label}</span>{option.hint && <small>{option.hint}</small>}</span>
                    {option.value === value && <Icon name="check" size={14} />}
                  </button>
                </div>
              )
            })}
            {shown.length === 0 && <p className="status">Nothing matches.</p>}
          </div>
          {footer && footer.length > 0 && <div className="dropdown-footer">{footer.map((item, index) => (
            <button key={item.label} type="button" data-index={shown.length + index} className={shown.length + index === active ? 'active' : ''}
              onMouseEnter={() => setActive(shown.length + index)}
              onClick={() => commit(shown.length + index)}>{item.icon && <Icon name={item.icon} size={14} />} {item.label}</button>
          ))}</div>}
        </div>,
        document.body,
      )}
    </>
  )
}
