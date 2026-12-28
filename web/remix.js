/**
 * "Tell the film what to change": what a visitor may change in a film of the home page, and the code that does it.
 * A remix is plain data, { parts: { heart: { colour: 'blue', move: 'dance' } }, light: 'night' }, and every value is on a list below.
 * So neither a model nor a link can bring in code of its own.
 */
export const FILMS = {
  'heart-play': { heart: 'heart', lungs: 'lungs', 'red-blood-cell': 'blood cell' },
  'seed-story': { seed: 'seed', root: 'root', worm: 'worm' },
  bees: { bee: 'bee', flower: 'flower', hive: 'hive' },
}
/** Dark, middle and light of each colour. The drawing keeps its shading. */
const COLOURS = {
  red: ['#5c0a12', '#e02d33', '#ffd0c9'], orange: ['#6b2600', '#f57a14', '#ffe3c2'], yellow: ['#6b4700', '#f7c21a', '#fff6cf'],
  green: ['#0b3d1e', '#2fa84f', '#d3f5d6'], blue: ['#0a1f5c', '#2f6fed', '#d3e6ff'], purple: ['#2f0f5c', '#8b45e0', '#ecdcff'],
  pink: ['#6b0f45', '#f0569f', '#ffe0ef'], gold: ['#4d2f00', '#d99a1c', '#fff0b8'], white: ['#77808c', '#e8edf2', '#ffffff'], black: ['#050507', '#2c2d36', '#8f93a3'],
}
const SIZES = { tiny: 0.45, small: 0.7, big: 1.4, huge: 1.9 }
const MOVES = {
  dance: (el) => `tl.sway('${el}',{rotation:16,y:18,period:.8})`,
  jump: (el) => `tl.sway('${el}',{y:55,period:.9})`,
  shake: (el) => `tl.sway('${el}',{x:14,rotation:5,period:.4})`,
  spin: (el) => `tl.spin('${el}',{period:3})`,
  pulse: (el) => `tl.sway('${el}',{scale:.25,period:.9})`,
}
const LIGHTS = {
  night: 'linear-gradient(#5a68d6,#a3a0f0)',
  sunset: 'linear-gradient(#ff8a5c,#ffc46b)',
  underwater: 'linear-gradient(#5fd3e8,#1f7fae)',
}
export const CHOICES = { colour: Object.keys(COLOURS), size: Object.keys(SIZES), move: Object.keys(MOVES), count: ['many'], light: Object.keys(LIGHTS) }
const KINDS = ['colour', 'size', 'move', 'count']
const has = (list, value) => typeof value === 'string' && list.includes(value)

/** Only what is on the lists, for this film. Anything else is left out. */
export function cleanRemix(film, remix) {
  const names = Object.hasOwn(FILMS, film) ? Object.keys(FILMS[film]) : []
  const parts = {}
  for (const name of names) {
    const given = remix?.parts && Object.hasOwn(remix.parts, name) ? remix.parts[name] : undefined
    const kept = Object.fromEntries(KINDS.filter((kind) => has(CHOICES[kind], given?.[kind])).map((kind) => [kind, given[kind]]))
    if (Object.keys(kept).length) parts[name] = kept
  }
  return { parts, ...(has(CHOICES.light, remix?.light) ? { light: remix.light } : {}) }
}
export const isEmpty = (remix) => !remix?.light && !Object.keys(remix?.parts ?? {}).length

/** An answer of /api/direct put on top of what was changed before. */
export function addChanges(film, remix, { changes = [], light, undo = [] }) {
  const next = structuredClone(cleanRemix(film, remix))
  for (const name of undo)
    if (name === 'all') {
      next.parts = {}
      delete next.light
    } else delete next.parts[name]
  for (const { part, ...change } of changes) next.parts[part] = { ...next.parts[part], ...change }
  if (light === 'day') delete next.light
  else if (light) next.light = light
  return cleanRemix(film, next)
}

/** heart-play and { heart: blue, dance } is "heart-play_heart.blue.dance". The values of all lists differ, so none needs its kind. */
export function toCode(film, remix) {
  const { parts, light } = cleanRemix(film, remix)
  return [film, ...Object.entries(parts).map(([name, change]) => [name, ...Object.values(change)].join('.')), ...(light ? [light] : [])].join('_')
}
export function fromCode(text) {
  const [film, ...rest] = String(text ?? '').slice(0, 300).split('_')
  if (!Object.hasOwn(FILMS, film)) return
  const remix = { parts: {} }
  for (const piece of rest) {
    const [name, ...values] = piece.split('.')
    if (has(CHOICES.light, name)) remix.light = name
    else if (Object.hasOwn(FILMS[film], name))
      remix.parts[name] = Object.fromEntries(values.flatMap((value) => KINDS.filter((kind) => has(CHOICES[kind], value)).map((kind) => [kind, value])))
  }
  const clean = cleanRemix(film, remix)
  return { film, remix: clean }
}

const channel = (colours, at) => colours.map((hex) => (parseInt(hex.slice(at, at + 2), 16) / 255).toFixed(3)).join(' ')
const dye = (name) => {
  const c = COLOURS[name]
  return `<filter id="dye-${name}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0"/><feComponentTransfer><feFuncR type="table" tableValues="${channel(c, 1)}"/><feFuncG type="table" tableValues="${channel(c, 3)}"/><feFuncB type="table" tableValues="${channel(c, 5)}"/></feComponentTransfer></filter>`
}
/** Where the smaller copies stand: moved by a share of the drawing's size, and how large. */
const COPIES = [[-0.42, -0.3, 0.5], [0.92, -0.22, 0.45], [0.86, 0.5, 0.5]]
const number = (attributes, name) => Number(new RegExp(`\\b${name}="(-?[\\d.]+)"`).exec(attributes)?.[1])

/** One scene's code with the remix in it, and the new lines, to be shown. The scene that comes in is not changed. */
export function applyRemix(code, remix) {
  const lines = []
  const moves = []
  const dyes = new Set()
  let { stage, style, animation } = code
  for (const [name, { colour, size, move, count }] of Object.entries(remix?.parts ?? {})) {
    let found = false
    let copies = ''
    // Every drawing gets a layer of its own, inside whatever moves it already.
    stage = stage.replace(new RegExp(`<use href="#${name}"([^>]*?)/?>(?:</use>)?`, 'g'), (whole, attributes) => {
      found = true
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map((key) => number(attributes, key))
      const more = count && [x, y, w, h].every(Number.isFinite)
        ? COPIES.map(([dx, dy, s]) => `<use href="#${name}" x="${Math.round(x + dx * w)}" y="${Math.round(y + dy * h)}" width="${Math.round(w * s)}" height="${Math.round(h * s)}"/>`).join('')
        : ''
      copies ||= more
      return `<g class="my-${name}">${whole}${more}</g>`
    })
    if (!found) continue
    const rules = [...(colour ? [`filter:url(#dye-${colour})`] : []), ...(size ? [`scale:${SIZES[size]}`] : [])]
    if (colour) dyes.add(colour)
    if (rules.length) lines.push(`.my-${name}{${rules.join(';')}}`)
    if (copies) lines.push(copies.slice(0, copies.indexOf('/>') + 2))
    if (move) moves.push(MOVES[move](`.my-${name}`))
  }
  // The copies are in the picture already; only rules go into the style.
  const css = lines.filter((line) => line[0] === '.')
  if (css.length || moves.length) css.push('[class^="my-"]{transform-box:fill-box;transform-origin:center}')
  if (remix?.light) {
    const rule = `#stage::after{background:${LIGHTS[remix.light]}}`
    lines.push(rule)
    css.push(rule, '#stage::after{content:"";position:absolute;inset:0;z-index:9;mix-blend-mode:multiply;pointer-events:none}')
  }
  if (dyes.size) stage = stage.replace(/<svg[^>]*>/, (open) => `${open}<defs>${[...dyes].map(dye).join('')}</defs>`)
  return {
    code: { ...code, stage, style: style + css.join(''), animation: [animation, ...moves].join(moves.length ? '\n' : '') },
    added: [...lines, ...moves],
  }
}

/** Whether a scene shows any of the drawings that are changed. */
export const touches = (code, remix) => !!remix?.light || Object.keys(remix?.parts ?? {}).some((name) => code.stage.includes(`href="#${name}"`))

const SAY = { many: 'more of them', dance: 'dancing', jump: 'jumping', shake: 'shaking', spin: 'spinning', pulse: 'pulsing', underwater: 'under water' }
/** "Heart: blue, dancing. Night." */
export function describe(film, remix) {
  const { parts, light } = cleanRemix(film, remix)
  const upper = (text) => text[0].toUpperCase() + text.slice(1)
  return [...Object.entries(parts).map(([name, change]) => `${upper(FILMS[film][name])}: ${Object.values(change).map((v) => SAY[v] ?? v).join(', ')}.`), ...(light ? [`${upper(SAY[light] ?? light)}.`] : [])].join(' ')
}

const WORDS = {
  bigger: 'big', large: 'big', larger: 'big', giant: 'huge', enormous: 'huge', smaller: 'small', little: 'small', dancing: 'dance', jumping: 'jump', bounce: 'jump', shaking: 'shake', spinning: 'spin', rotate: 'spin',
  golden: 'gold', violet: 'purple', more: 'many', dark: 'night', lungs: 'lungs', lung: 'lungs', hearts: 'heart', bees: 'bee', flowers: 'flower', hives: 'hive', seeds: 'seed', roots: 'root', worms: 'worm', cell: 'red-blood-cell', cells: 'red-blood-cell',
}
const FILLER = new Set('make the a an it its to and please turn colour color in into of let set at be add'.split(' '))
/** Simple English is understood here, at once and without a model. Answers undefined when there is any word it does not know. */
export function understand(film, text) {
  const words = String(text).toLowerCase().replace(/[^\p{L}\p{M}\s-]/gu, ' ').split(/\s+/).filter(Boolean)
  const found = { changes: [], undo: [] }
  let part
  for (const said of words) {
    const word = WORDS[said] ?? said
    if (Object.hasOwn(FILMS[film] ?? {}, word)) {
      // "Bigger and blue heart, dancing bee": what comes before the first name belongs to it as well.
      if (!part || found.changes.at(-1).part) found.changes.push({ ...(part ? {} : found.changes.pop()), part: word })
      else found.changes.at(-1).part = word
      part = word
    } else if (has(CHOICES.light, word)) found.light = word
    else {
      const kind = KINDS.find((k) => has(CHOICES[k], word))
      if (kind) {
        if (!found.changes.length) found.changes.push({})
        if (found.changes.at(-1)[kind]) return
        found.changes.at(-1)[kind] = word
      } else if (!FILLER.has(word)) return
    }
  }
  if (found.changes.some(({ part: name, ...rest }) => !name || !Object.keys(rest).length)) return
  return found.changes.length || found.light ? found : undefined
}
