import type { ArtStyle, Layout, Look } from './types.ts'

/**
 * Art directions and their colours. The Director picks by name, so every video starts from colours that were chosen
 * by eye and are easy to read. Keep the styles in step with web/kit.js, which draws them.
 */
export const ART_STYLES: Record<ArtStyle, { when: string; draw: string }> = {
  paper: {
    when: 'layered paper cut-outs; nature, food, everyday life, stories',
    draw: 'Layered paper cut-outs. Big simple shapes with no outlines, stacked in 3 or 4 layers from back to front, each layer a different tint. Put class="lift" on a <g> to lift it off the page with a soft shadow.',
  },
  poster: {
    when: 'bold screen-printed poster; surprising facts, money, comparisons',
    draw: 'A bold screen-printed poster. Few, very large shapes, flat colour, thick var(--ink) outlines of 6 to 8px, strong diagonals. Put class="lift" on a <g> for a hard offset shadow.',
  },
  blueprint: {
    when: 'engineer drawing on a grid; machines, buildings, how a device works',
    draw: 'An engineer\'s blueprint. Shapes have 4px var(--ink) or var(--soft) outlines and a see-through fill (fill-opacity 0.16 to 0.35); the one part that matters is solid var(--accent). Cut-away views, dashed construction lines and dimension arrows fit well. Draw lines on with tl.draw.',
  },
  glow: {
    when: 'glowing shapes in the dark; space, energy, light, computers',
    draw: 'Glowing shapes in the dark. Fill shapes with the g- gradients, add thin light edges, and put class="lift" on the <g> that gives off light. Use a few small particles, and keep large areas dark.',
  },
  folk: {
    when: 'Indian textile and folk painting; farming, seasons, craft, food, history',
    draw: 'An Indian folk painting (block print and Warli). Flat shapes with 4px var(--ink) outlines, and every large shape decorated inside with a row of dots, small triangles or petals. Rhythm by repeating small figures.',
  },
  science: {
    when: 'clean textbook or journal figure; biology, medicine, chemistry, cells, organs and the body',
    draw: 'A clean scientific figure, as in a good textbook or journal. Accurate, rounded forms, softly shaded with the g- gradients, a soft highlight, and a thin 2 to 3px edge in the -dark shade of the same colour. Membranes and vessels are smooth double lines. Plenty of quiet space, no thick outlines, no decoration.',
  },
}

export const isArtStyle = (value: unknown): value is ArtStyle => typeof value === 'string' && Object.hasOwn(ART_STYLES, value)
export const STYLE_ERROR = `style must be one of ${Object.keys(ART_STYLES).join(', ')}.`

type Colours = Omit<Look, 'style'>
export const PALETTES: Record<ArtStyle, Record<string, Colours>> = {
  paper: {
    mango: { bg: '#fdf0d9', ink: '#2b2118', accent: '#e4572e', soft: '#f3b562', pop: '#2a7f78' },
    monsoon: { bg: '#dfeaf0', ink: '#16303f', accent: '#1f6f8b', soft: '#9cc4d4', pop: '#f2a03d' },
    garden: { bg: '#eef3df', ink: '#203322', accent: '#3f8f4f', soft: '#b5d196', pop: '#e9724c' },
  },
  poster: {
    chilli: { bg: '#c9202f', ink: '#fff6e9', accent: '#ffd23f', soft: '#ee6a52', pop: '#27a797' },
    marigold: { bg: '#ffc233', ink: '#1c1a17', accent: '#d1381f', soft: '#ffdf8a', pop: '#1d4e89' },
    peacock: { bg: '#0b5563', ink: '#fff8ea', accent: '#ffb627', soft: '#2f9ea8', pop: '#ff7a59' },
  },
  blueprint: {
    cobalt: { bg: '#123a7a', ink: '#f1f7ff', accent: '#ffd166', soft: '#6b9ae0', pop: '#7fe0d0' },
    slate: { bg: '#16323a', ink: '#eefaf6', accent: '#ff9f6b', soft: '#5a9aa0', pop: '#f7e27a' },
  },
  glow: {
    midnight: { bg: '#0e1030', ink: '#f7f3ff', accent: '#ff8a5c', soft: '#5257c0', pop: '#5ce1e6' },
    forest: { bg: '#08231f', ink: '#effff7', accent: '#ffd25e', soft: '#2c7a62', pop: '#7df0b2' },
  },
  folk: {
    kalamkari: { bg: '#f6e7c9', ink: '#3a1c14', accent: '#a63a24', soft: '#d9a45b', pop: '#2f5d62' },
    ajrakh: { bg: '#1d2c54', ink: '#fbeedb', accent: '#e06a4c', soft: '#6480c2', pop: '#e9b44c' },
    warli: { bg: '#7b3524', ink: '#fff3e2', accent: '#f7c873', soft: '#a85c42', pop: '#a9d8c8' },
  },
  science: {
    journal: { bg: '#ffffff', ink: '#1d2b3a', accent: '#d65a6f', soft: '#8db6dd', pop: '#2f9e8f' },
    atlas: { bg: '#f7f4ee', ink: '#24303a', accent: '#c2553d', soft: '#9bb8a8', pop: '#4a6fb0' },
    microscope: { bg: '#0b1420', ink: '#eaf4fb', accent: '#ff8fa6', soft: '#4a7fb5', pop: '#6fe3c1' },
  },
}
export const ART_CHOICES = Object.entries(PALETTES).flatMap(([style, set]) => Object.keys(set).map((name) => `${style}/${name}`))

/** The Director's choice as a look, within the `style` the viewer chose, if any. A choice that does not exist still gives one, the same every time for the same title. */
export function lookFrom(choice: unknown, title: string, style?: ArtStyle): Look {
  let picked = String(choice ?? '').trim().toLowerCase()
  if (style && !picked.startsWith(`${style}/`)) picked = style
  if (!ART_CHOICES.includes(picked)) {
    const known = ART_CHOICES.filter((x) => x.startsWith(`${picked.split('/')[0]}/`))
    const from = known.length ? known : ART_CHOICES
    picked = from[[...title].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % from.length]
  }
  const [chosen, name] = picked.split('/') as [ArtStyle, string]
  return { style: chosen, ...PALETTES[chosen][name] }
}

/**
 * Where the heading and the picture go. The page places the heading; the picture gets its own box, so the two
 * cannot meet. Boxes are x, y, width, height on the 1280 x 720 stage, above the captions.
 */
export const LAYOUTS: Record<Layout, { art: [number, number, number, number]; heading: string; use: string }> = {
  left: { art: [560, 0, 720, 624], heading: 'on the left', use: 'one large object, close up' },
  right: { art: [0, 0, 720, 624], heading: 'on the right', use: 'one large object, close up' },
  top: { art: [64, 172, 1152, 440], heading: 'across the top', use: 'steps, flows, comparisons, charts' },
  wide: { art: [0, 160, 1280, 464], heading: 'at the top left', use: 'a landscape or place that runs from edge to edge' },
  low: { art: [64, 40, 1152, 456], heading: 'across the bottom', use: 'something tall or something in the sky' },
}
const LAYOUT_NAMES = Object.keys(LAYOUTS) as Layout[]
export const isLayout = (value: unknown): value is Layout => LAYOUT_NAMES.includes(value as Layout)

/** No two scenes in a row share a layout. */
export function layoutsFrom(wanted: unknown[]): Layout[] {
  const out: Layout[] = []
  wanted.forEach((value, i) => {
    let layout = isLayout(value) ? value : LAYOUT_NAMES[i % LAYOUT_NAMES.length]
    if (layout === out.at(-1)) {
      const others = LAYOUT_NAMES.filter((x) => x !== out.at(-1) && x !== wanted[i + 1])
      layout = others.find((x) => !out.includes(x)) ?? others[0]
    }
    out.push(layout)
  })
  return out
}
