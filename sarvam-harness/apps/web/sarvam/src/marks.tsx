/** Sarvam's agent flower, the area glyphs of the icon rail, and the working indicator. */
import badge from './assets/sarvam-badge.png'
import { useEffect, useId, useState } from 'react'

export type Tone = 'blue' | 'green' | 'pink' | 'orange' | 'grey'

/** Gradient stops per colour family, light petal tips to a deep centre, as in the agent palette. */
const TONES: Record<Tone, readonly [string, string, string]> = {
  blue: ['#e9ecff', '#a9b4ff', '#4b52e0'],
  green: ['#f5f1c8', '#a8cf7a', '#4d8a3a'],
  pink: ['#ffd9ec', '#f07fb4', '#b8235d'],
  orange: ['#ffe7b0', '#f6a24a', '#d4541c'],
  grey: ['#d6d6d4', '#b4b4b1', '#8f8f8c'],
}

export const TONE_LIST: readonly Tone[] = ['orange', 'blue', 'pink', 'green']

export function toneOf(name: string): Tone {
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return TONE_LIST[hash % TONE_LIST.length]!
}

/** Four overlapping petals; the notches between them come from the union of four circles. */
const PETALS = (
  <>
    <circle cx="12" cy="6.6" r="5.6" />
    <circle cx="17.4" cy="12" r="5.6" />
    <circle cx="12" cy="17.4" r="5.6" />
    <circle cx="6.6" cy="12" r="5.6" />
    <rect x="7" y="7" width="10" height="10" />
  </>
)

export function Flower({ tone = 'orange', size = 24, eyes = false, spin = 0 }: { tone?: Tone; size?: number; eyes?: boolean; spin?: number }) {
  const id = useId().replace(/:/g, '')
  const [light, mid, deep] = TONES[tone]
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="flower" style={spin ? { transform: `rotate(${spin}deg)` } : undefined}>
      <defs>
        <clipPath id={`c${id}`}>{PETALS}</clipPath>
        <linearGradient id={`g${id}`} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor={light} /><stop offset="0.55" stopColor={mid} /><stop offset="1" stopColor={deep} />
        </linearGradient>
        <radialGradient id={`h${id}`} cx="0.42" cy="0.38" r="0.5">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#c${id})`}>
        <rect width="24" height="24" fill={`url(#g${id})`} />
        <rect width="24" height="24" fill={`url(#h${id})`} />
      </g>
      {eyes && <g fill="#2a2420" opacity="0.82"><rect x="9.1" y="9.6" width="1.9" height="3.6" rx="0.95" /><rect x="13" y="9.6" width="1.9" height="3.6" rx="0.95" /></g>}
    </svg>
  )
}

/** The working indicator: the flower turns and changes colour, like the steps in Indus. */
export function FlowerSpinner({ size = 14 }: { size?: number }) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => setStep(value => value + 1), 450)
    return () => clearInterval(timer)
  }, [])
  return <span className="flower-spinner" role="img" aria-label="Working"><Flower tone={TONE_LIST[step % 4]} size={size} spin={step * 45} /></span>
}

/** Rail glyphs, drawn filled; the active area shows its own gradient. */
const GLYPHS: Record<string, string> = {
  braces: 'M9 3.5c-2 0-3 1-3 3v2.6c0 1.2-.7 1.9-1.9 1.9v2c1.2 0 1.9.7 1.9 1.9v2.6c0 2 1 3 3 3h.8v-2.1H9c-.7 0-1-.4-1-1.2v-3c0-1.2-.5-2-1.4-2.2.9-.3 1.4-1 1.4-2.2v-3c0-.8.3-1.2 1-1.2h.8V3.5H9Zm6 0h-.8v2.1h.8c.7 0 1 .4 1 1.2v3c0 1.2.5 1.9 1.4 2.2-.9.2-1.4 1-1.4 2.2v3c0 .8-.3 1.2-1 1.2h-.8v2.1h.8c2 0 3-1 3-3v-2.6c0-1.2.7-1.9 1.9-1.9v-2c-1.2 0-1.9-.7-1.9-1.9V6.5c0-2-1-3-3-3Z',
  voicebot: 'M12 3a1.4 1.4 0 0 1 1.4 1.4V5h2.4A4.2 4.2 0 0 1 20 9.2v1.3h.6c.8 0 1.4.6 1.4 1.4v2.4c0 .8-.6 1.4-1.4 1.4H20A4.2 4.2 0 0 1 15.8 20H8.2A4.2 4.2 0 0 1 4 15.7h-.6c-.8 0-1.4-.6-1.4-1.4v-2.4c0-.8.6-1.4 1.4-1.4H4V9.2A4.2 4.2 0 0 1 8.2 5h2.4v-.6C10.6 3.6 11.2 3 12 3Zm-3 8.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm6 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z',
  cog: 'M10.3 2.6h3.4l.6 2.4 1.6.9 2.4-.7 1.7 2.9-1.8 1.7v1.9l1.8 1.7-1.7 2.9-2.4-.7-1.6.9-.6 2.4h-3.4l-.6-2.4-1.6-.9-2.4.7-1.7-2.9 1.8-1.7v-1.9L4.1 8.1l1.7-2.9 2.4.7 1.6-.9.5-2.4ZM10.4 9v6l5-3-5-3Z',
  lotus: 'M12 5.5c1.6 1.7 2.4 3.6 2.4 5.8 0 1.4-.4 2.7-1.2 3.8H11c-.8-1.1-1.2-2.4-1.2-3.8 0-2.2.8-4.1 2.2-5.8ZM4 9.6c2.4.2 4.4 1.3 5.6 3.2.5.8.8 1.6.9 2.4-2.7.2-5-.8-6.2-3-.4-.8-.5-1.7-.3-2.6Zm16 0c.2.9.1 1.8-.3 2.6-1.2 2.2-3.5 3.2-6.2 3h-.1c.1-.8.4-1.6.9-2.4 1.2-1.9 3.3-3 5.7-3.2ZM3 16.6h18v2H3v-2Z',
  brackets: 'M5 3.5h5v2.6H7.6v11.8H10v2.6H5v-17Zm9 0h5v17h-5v-2.6h2.4V6.1H14V3.5Z',
  asterisk: 'M10.8 3h2.4v6.3l5.5-3.2 1.2 2.1L14.4 11.4l5.5 3.2-1.2 2.1-5.5-3.2V21h-2.4v-7.5l-5.5 3.2-1.2-2.1 5.5-3.2-5.5-3.2 1.2-2.1 5.5 3.2V3Z',
  film: 'M4.6 4h14.8A2.6 2.6 0 0 1 22 6.6v10.8a2.6 2.6 0 0 1-2.6 2.6H4.6A2.6 2.6 0 0 1 2 17.4V6.6A2.6 2.6 0 0 1 4.6 4Zm5.2 4.3v7.4l6.2-3.7-6.2-3.7Z',
  gear: 'M10.3 2.6h3.4l.6 2.4 1.6.9 2.4-.7 1.7 2.9-1.8 1.7v1.9l1.8 1.7-1.7 2.9-2.4-.7-1.6.9-.6 2.4h-3.4l-.6-2.4-1.6-.9-2.4.7-1.7-2.9 1.8-1.7v-1.9L4.1 8.1l1.7-2.9 2.4.7 1.6-.9.5-2.4ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
}

export function Glyph({ name, tone, size = 22 }: { name: string; tone?: Tone; size?: number }) {
  const id = useId().replace(/:/g, '')
  if (name === 'cowork') return <Flower tone={tone ?? 'grey'} size={size} eyes />
  const fill = tone ? `url(#r${id})` : 'currentColor'
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {tone && <defs><linearGradient id={`r${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={TONES[tone][1]} /><stop offset="1" stopColor={TONES[tone][2]} /></linearGradient></defs>}
      <path d={GLYPHS[name] ?? GLYPHS.asterisk} fill={fill} fillRule="evenodd" />
    </svg>
  )
}

/** The Sarvam rosette, drawn inline so it renders with the page, follows the text colour and stays sharp. */
/** The Sarvam Harness badge, tinted with the current text colour so it follows the theme. */
export function SarvamMark({ size = 24 }: { size?: number }) {
  const mask = `url(${badge}) center / contain no-repeat`
  return <span aria-hidden="true" className="sarvam-mark" style={{ display: 'block', width: size, height: size, background: 'currentColor', WebkitMask: mask, mask }} />
}
