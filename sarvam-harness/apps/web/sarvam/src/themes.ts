/**
 * Colour themes. Each id is a `data-theme` value whose tokens live in styles.css; `data-mode` carries light or dark
 * for rules that only depend on brightness. Themes come in light/dark pairs so the rail's switch keeps the family.
 */
export interface Theme {
  id: string
  label: string
  description: string
  dark: boolean
  /** The other half of this theme's light/dark pair. */
  pair: string
  /** Colours shown in the Settings picker: background, surface, accent, second accent. */
  swatch: readonly [string, string, string, string]
}

export const THEMES: readonly Theme[] = [
  { id: 'light', label: 'Sarvam', description: 'Clean light, one warm orange accent', dark: false, pair: 'dark', swatch: ['#f5f5f5', '#ffffff', '#e6651b', '#141414'] },
  { id: 'dark', label: 'Sarvam Dark', description: 'Deep charcoal with the Sarvam orange', dark: true, pair: 'light', swatch: ['#0d0d0e', '#161617', '#f08a4b', '#f1f0ee'] },
  { id: 'kesari', label: 'Kesari', description: 'Saffron on handmade paper, indigo and marigold weave', dark: false, pair: 'neel', swatch: ['#f6eedf', '#fffaf1', '#e6651b', '#26276f'] },
  { id: 'neel', label: 'Neel', description: 'Indigo night with saffron and marigold', dark: true, pair: 'kesari', swatch: ['#0b0c24', '#121433', '#f08a4b', '#f2a950'] },
  { id: 'tiranga', label: 'Tiranga', description: 'Flag colours on white: saffron, India green and Ashoka navy', dark: false, pair: 'tiranga-night', swatch: ['#f7f7f4', '#ff9933', '#138808', '#000080'] },
  { id: 'tiranga-night', label: 'Tiranga Night', description: 'Ashoka navy night with saffron and green', dark: true, pair: 'tiranga', swatch: ['#070a1f', '#ff9933', '#ffffff', '#4cc23f'] },
  { id: 'mayura', label: 'Mayura', description: 'Peacock teal and deep blue', dark: false, pair: 'mayura-night', swatch: ['#eef5f4', '#ffffff', '#0a7f79', '#1d4ed8'] },
  { id: 'mayura-night', label: 'Mayura Night', description: 'Peacock feathers after dark', dark: true, pair: 'mayura', swatch: ['#051416', '#0a1f22', '#2dd4bf', '#60a5fa'] },
  { id: 'kamal', label: 'Kamal', description: 'Lotus rose on soft cream', dark: false, pair: 'kamal-night', swatch: ['#f9f0f2', '#fffbfc', '#c0265c', '#2f7a3e'] },
  { id: 'kamal-night', label: 'Kamal Night', description: 'Lotus pond at dusk', dark: true, pair: 'kamal', swatch: ['#16080f', '#210d18', '#f472b6', '#86efac'] },
  { id: 'vana', label: 'Vana', description: 'Forest green and sandalwood', dark: false, pair: 'vana-night', swatch: ['#f1f3ea', '#fdfef9', '#3f7d20', '#8a5a2b'] },
  { id: 'vana-night', label: 'Vana Night', description: 'Moonlit forest', dark: true, pair: 'vana', swatch: ['#0a1008', '#10180d', '#8fd45f', '#e0b070'] },
  { id: 'ratri', label: 'Ratri', description: 'Quiet violet daylight', dark: false, pair: 'ratri-night', swatch: ['#f2f1f8', '#ffffff', '#6d4aff', '#c0265c'] },
  { id: 'ratri-night', label: 'Ratri Night', description: 'Violet midnight', dark: true, pair: 'ratri', swatch: ['#0b0914', '#12101f', '#a78bfa', '#f472b6'] },
  { id: 'contrast', label: 'High Contrast', description: 'Black on white, strongest legibility', dark: false, pair: 'contrast-night', swatch: ['#ffffff', '#ffffff', '#8f3d00', '#00359e'] },
  { id: 'contrast-night', label: 'High Contrast Dark', description: 'White on black, strongest legibility', dark: true, pair: 'contrast', swatch: ['#000000', '#000000', '#ffb000', '#8ab4ff'] },
]

export const themeById = (id: string): Theme => THEMES.find(theme => theme.id === id) ?? THEMES[0]!

/** Apply a theme to the document. */
export function applyTheme(id: string) {
  const theme = themeById(id)
  document.documentElement.dataset.theme = theme.id
  document.documentElement.dataset.mode = theme.dark ? 'dark' : 'light'
  // The desktop shell watches this to keep native menus, dialogs and window material in the same mode.
  document.documentElement.dataset.dsThemeSource = theme.dark ? 'dark' : 'light'
}
