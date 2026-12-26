// Ready-made scientific drawings, in the shapes-only format that symbolFrom takes.
// All of them are original: flat colour, a shade shape lit from the top left, a highlight and a thin edge of the same hue.

export type Drawing = { id: string; group: 'cell' | 'body' | 'microbe' | 'molecule' | 'plant' | 'lab'; draw: string; also: string[]; svg: string }

type Pt = [number, number]
type Hue = { base: string; dark: string; light: string; edge: string }
const hue = (base: string, dark: string, light: string, edge: string): Hue => ({ base, dark, light, edge })

const red = hue('#e4574f', '#bf3b40', '#f59a8e', '#8f2a33')
const blue = hue('#5b8fe0', '#3f6cbd', '#9cc0f5', '#2c4c8c')
const purple = hue('#9b76cf', '#7854ac', '#c6aaea', '#553a80')
const pink = hue('#f09aaa', '#d77189', '#fbc9d1', '#a24861')
const green = hue('#6fb65a', '#4d9143', '#a9da8c', '#326530')
const teal = hue('#45b5aa', '#2e8f8a', '#8fdbd0', '#1f6663')
const gold = hue('#f2b843', '#d29328', '#fbdb8a', '#96661a')
const peach = hue('#f7c9a0', '#e3a377', '#fde6cd', '#a96d48')
const brown = hue('#a9543f', '#86392e', '#cd8069', '#5e271f')
const grey = hue('#bcc7d6', '#8e9bb0', '#e4eaf2', '#5a677e')
const cream = hue('#fbedc4', '#ebd391', '#fff8e2', '#a98f4c')

const n = (v: number) => +v.toFixed(0)
const paint = (fill: string, edge?: string, w = 3) => `fill="${fill}"${edge ? ` stroke="${edge}" stroke-width="${w}" stroke-linejoin="round"` : ''}`
const P = (d: string, fill: string, edge?: string, w?: number) => `<path d="${d}" ${paint(fill, edge, w)}/>`
const L = (d: string, colour: string, w: number) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const E = (cx: number, cy: number, rx: number, ry: number, fill: string, edge?: string, w?: number) => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" ${paint(fill, edge, w)}/>`
const C = (cx: number, cy: number, r: number, fill: string, edge?: string, w?: number) => `<circle cx="${n(cx)}" cy="${n(cy)}" r="${r}" ${paint(fill, edge, w)}/>`
const G = (part: string, ...shapes: string[]) => `<g data-part="${part}">${shapes.join('')}</g>`
const dots = (pts: Pt[], colour: string, w: number) => L(pts.map(([x, y]) => `M${n(x)} ${n(y)}h.1`).join(''), colour, w)
/** A line with a dark edge and a light core, for vessels, strands and filaments. */
const tube = (d: string, c: Hue, w: number) => L(d, c.edge, w + 5) + L(d, c.base, w) + L(d, c.light, Math.max(2, n(w / 4)))

/** A smooth curve through the points. */
function curve(p: Pt[], closed = true) {
  const at = (i: number) => (closed ? p[(i + p.length) % p.length] : p[Math.max(0, Math.min(p.length - 1, i))])
  let d = `M${n(p[0][0])} ${n(p[0][1])}`
  for (let i = 0; i < (closed ? p.length : p.length - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`
  }
  return closed ? `${d}Z` : d
}
const ring = (cx: number, cy: number, rx: number, ry: number, count = 8, turn = 0, wobble: number[] = [1]): Pt[] =>
  Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2
    const w = wobble[i % wobble.length]
    const [x, y, t] = [Math.cos(a) * rx * w, Math.sin(a) * ry * w, (turn * Math.PI) / 180]
    return [cx + x * Math.cos(t) - y * Math.sin(t), cy + x * Math.sin(t) + y * Math.cos(t)]
  })
/** A rounded body through the points, with its shade on the lower right and a gleam on the upper left. */
function solid(p: Pt[], c: Hue, w = 3, gleam = true) {
  const xs = p.map((q) => q[0])
  const ys = p.map((q) => q[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const to = (ax: number, ay: number, k: number) => p.map(([x, y]): Pt => [ax + (x - ax) * k, ay + (y - ay) * k])
  const inner = to(x0 + (x1 - x0) * 0.25, y0 + (y1 - y0) * 0.22, 0.83)
  let out = P(curve(p), c.base) + `<path d="${curve(p)}${curve(inner)}" fill="${c.dark}" fill-rule="evenodd"/>` + L(curve(p), c.edge, w)
  if (gleam) {
    const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2]
    const lit = to(mx, my, 0.76).filter(([x, y]) => x - mx < (x1 - x0) * 0.08 && y - my < (y1 - y0) * 0.08)
    const angle = ([x, y]: Pt) => (Math.atan2(y - my, x - mx) + Math.PI * 2) % (Math.PI * 2)
    lit.sort((a, b) => angle(a) - angle(b))
    if (lit.length > 1) out += L(curve(lit, false), c.light, Math.max(3, n(Math.min(x1 - x0, y1 - y0) / 18)))
  }
  return out
}
const ball = (cx: number, cy: number, r: number, c: Hue, w = 2) => C(cx, cy, r, c.base, c.edge, w) + C(cx - r * 0.3, cy - r * 0.3, n(r * 0.35), c.light)

/** A small bean with folds, as organelle inside a cell. Ellipses keep it short. */
const miniMito = (x: number, y: number, turn: number, k = 1) => {
  const spin = ` transform="rotate(${turn} ${x} ${y})"/>`
  const oval = (rx: number, ry: number, fill: string, edge?: string) => E(x, y, rx * k, ry * k, fill, edge).replace('/>', spin)
  const folds = [-22, -15, -9, -2, 5, 12, 20].map((u, i) => `${n(x + u * k)},${n(y + [0, -8, 7, -8, 7, -7, 1][i] * k)}`).join(' ')
  return oval(32, 17, red.base, red.edge) + oval(25, 11, peach.base) + `<polyline points="${folds}" fill="none" stroke="${red.dark}" stroke-width="3" stroke-linejoin="round"${spin}`
}

function animalCell() {
  const body: Pt[] = [[196, 40], [283, 52], [352, 108], [372, 196], [348, 288], [270, 350], [178, 362], [90, 334], [34, 262], [30, 176], [64, 98], [122, 56]]
  const pores = ring(168, 190, 62, 58, 10)
  return (
    G('membrane', solid(body, pink, 5, false), P(curve(body.map(([x, y]): Pt => [200 + (x - 200) * 0.9, 201 + (y - 201) * 0.89])), peach.light, pink.edge, 3), L('M52 160C58 112 98 76 140 64', pink.light, 6)) +
    G('reticulum', L('M100 148C82 192 90 246 134 272M76 148C56 200 68 262 118 294M164 276C194 284 220 274 238 256', purple.edge, 15), L('M100 148C82 192 90 246 134 272M76 148C56 200 68 262 118 294M164 276C194 284 220 274 238 256', purple.light, 9)) +
    G('nucleus', solid(ring(168, 190, 66, 62), purple, 4), dots(pores, purple.light, 7), C(182, 196, 22, purple.edge), C(176, 190, 8, purple.base)) +
    G('mitochondrion', miniMito(276, 126, 35), miniMito(222, 316, -12), miniMito(110, 100, -30, 0.85)) +
    G('golgi', tube('M262 200Q300 232 262 270', gold, 8), tube('M282 192Q328 232 282 278', gold, 8), tube('M304 192Q350 230 308 276', gold, 7), ball(324, 172, 8, gold), ball(250, 290, 7, gold)) +
    G('lysosome', ball(160, 316, 17, teal), ball(208, 92, 14, teal)) +
    G('ribosome', dots([[154, 92], [162, 104], [240, 170], [250, 180], [236, 186], [110, 304], [124, 316], [296, 300], [306, 290], [186, 118], [70, 222], [262, 92], [330, 214], [174, 334]], pink.edge, 7))
  )
}

function plantCell() {
  const wall = 'M112 42H288Q308 42 318 58L366 184Q374 200 366 216L318 342Q308 358 288 358H112Q92 358 82 342L34 216Q26 200 34 184L82 58Q92 42 112 42Z'
  const inside = 'M119 62H281Q295 62 301 74L345 190Q349 200 345 210L301 326Q295 338 281 338H119Q105 338 99 326L55 210Q51 200 55 190L99 74Q105 62 119 62Z'
  const plast = (x: number, y: number, t: number) => {
    const spin = ` transform="rotate(${t} ${x} ${y})"/>`
    return E(x, y, 30, 17, green.base, green.edge).replace('/>', spin) + L(`M${x - 13} ${y}h26`, green.light, 8).replace('/>', spin) + L(`M${x - 9} ${y - 6}h2M${x + 8} ${y + 6}h2`, green.edge, 5).replace('/>', spin)
  }
  return (
    G('wall', P(wall, green.base, green.edge, 4), P('M366 216L318 342Q308 358 288 358H112Q92 358 82 342L60 284L104 340H290L352 198L356 172L366 184Q374 200 366 216Z', green.dark), L('M46 184L90 68Q98 52 116 52H240', green.light, 7)) +
    G('membrane', P(inside, cream.base, green.edge, 3)) +
    G('vacuole', solid([[150, 130], [220, 112], [288, 144], [308, 214], [272, 280], [196, 294], [150, 270], [172, 224], [134, 178]], blue, 3), L('M168 140Q196 124 226 128', '#dbeafe', 7)) +
    G('nucleus', solid(ring(122, 236, 42, 42), purple, 3), C(128, 240, 14, purple.edge)) +
    G('chloroplast', plast(132, 100, -20), plast(230, 86, 6), plast(306, 134, 60), plast(318, 252, -62), plast(226, 316, -4), plast(136, 308, 20), plast(84, 172, -68)) +
    G('mitochondrion', miniMito(283, 306, -38, 0.7), miniMito(176, 82, 8, 0.6))
  )
}

function nucleus() {
  const pores: Pt[] = [[92, 112], [146, 70], [68, 178], [66, 250], [100, 312], [164, 346], [116, 160], [108, 238], [150, 112], [156, 298]]
  return (
    G('envelope', solid(ring(200, 200, 172, 168, 10), purple, 4), ...pores.map(([x, y]) => E(x, y, 9, 8, purple.edge, purple.light, 4))) +
    // the front quarter is cut away
    G('nucleoplasm', P('M206 190L206 62C290 64 346 130 344 200C344 282 278 340 196 338C186 290 196 240 206 190Z', pink.light, purple.edge, 10), L('M206 190L206 62C290 64 346 130 344 200C344 282 278 340 196 338C186 290 196 240 206 190Z', purple.light, 3)) +
    G('chromatin', L('M230 96c34-8 20 34 52 30s10 36 40 38M224 132c26 14-14 30 12 42M298 208c-22 2-8 30 24 22M214 300c30-26 40 18 68-4s4-34 34-40M228 268c-18-14 10-30-6-46', purple.base, 7)) +
    G('nucleolus', solid(ring(264, 226, 40, 38, 9, 0, [1, 0.93, 1.04]), red, 3), dots([[254, 232], [274, 220], [276, 242]], red.edge, 8))
  )
}

function mitochondrion() {
  const out: Pt[] = [[40, 232], [60, 160], [128, 106], [222, 88], [316, 98], [366, 146], [358, 214], [296, 274], [202, 308], [108, 312], [52, 284]]
  const shrink = (k: number) => out.map(([x, y]): Pt => [204 + (x - 204) * k, 201 + (y - 201) * k])
  // one continuous inner membrane, folded in from the top and the bottom in turn
  const inner = 'M80 222C80 192 96 168 122 156C142 150 132 232 152 232S158 144 180 137L196 133C216 130 202 238 224 238S228 126 250 125L268 126C290 128 270 220 290 220S298 136 312 141C330 150 340 170 336 190C332 216 318 232 300 240C282 248 284 190 262 190S262 262 240 268L224 272C204 276 210 196 188 196S186 282 164 283L140 284C122 282 132 204 112 204S110 278 98 270C84 258 80 240 80 222Z'
  return (
    G('outer-membrane', solid(out, red, 5)) +
    G('intermembrane-space', P(curve(shrink(0.87)), gold.light, red.edge, 3)) +
    G('matrix', P(inner, peach.base)) +
    G('cristae', L(inner, red.edge, 11), L(inner, red.light, 5)) +
    G('ribosome', dots([[96, 232], [180, 158], [250, 150], [248, 170], [164, 258], [140, 262], [312, 180]], red.edge, 7)) +
    G('dna', L('M92 188q14-12 22 0t-6 8q-8-8 4-14', blue.edge, 4))
  )
}

function ribosome() {
  return (
    G('large-subunit', solid([[92, 176], [96, 104], [146, 56], [214, 42], [284, 66], [320, 122], [314, 186], [262, 214], [180, 204], [124, 214]], purple, 4), dots([[150, 96], [224, 80], [270, 130], [180, 140]], purple.light, 14)) +
    G('messenger-rna', tube('M32 244C70 220 100 254 140 238S220 230 260 240S330 262 368 228', teal, 12), L('M52 236l-4-18M84 238l2-19M120 244l-2-19M300 248l4-19M336 246l6-18', teal.base, 6)) +
    G('small-subunit', solid([[108, 268], [146, 248], [210, 260], [272, 250], [300, 282], [278, 328], [212, 348], [142, 336], [106, 302]], blue, 4), dots([[160, 292], [232, 306]], blue.light, 12)) +
    G('protein-chain', ...[[314, 104], [332, 82], [352, 72], [362, 50], [344, 34], [322, 38], [308, 24], [284, 24]].map(([x, y]) => ball(x, y, 13, gold)))
  )
}

function membrane() {
  const heads: Pt[] = []
  let tails = ''
  for (let x = 38; x <= 366; x += 25) {
    if (x > 146 && x < 256) continue
    for (const [y, s] of [[138, 1], [262, -1]]) {
      heads.push([x, y])
      tails += `M${x - 5} ${y}q-5 ${s * 26} 1 ${s * 50}M${x + 5} ${y}q6 ${s * 24} 0 ${s * 50}`
    }
  }
  const half = (x: number, f: number) => `M${x} 112C${x + f * 34} 90 ${x + f * 52} 112 ${x + f * 44} 150C${x + f * 34} 184 ${x + f * 36} 216 ${x + f * 46} 252C${x + f * 52} 292 ${x + f * 26} 308 ${x} 288C${x + f * 12} 236 ${x + f * 12} 164 ${x} 112Z`
  return (
    G('tails', L(tails, gold.dark, 5)) +
    G('heads', ...heads.map(([x, y]) => ball(x, y, 12, red))) +
    G('channel-protein', P(half(194, -1), teal.base, teal.edge, 4), P(half(208, 1), teal.dark, teal.edge, 4), L('M178 112Q158 118 160 150', teal.light, 7)) +
    G('ions', ball(201, 62, 13, purple), ball(201, 200, 13, purple), ball(208, 340, 13, purple), ball(158, 62, 13, purple))
  )
}

function neuron() {
  const branches = 'M108 156Q96 108 54 92L30 62M62 96L26 104M108 156Q140 108 134 66L152 40M134 74L106 44M90 190Q56 188 44 160L22 150M48 168L22 196M100 222Q70 244 68 282L40 304M70 270L86 318M128 224Q150 260 134 298'
  const sheath = (x: number, y: number, t: number) => P(curve(ring(x, y, 27, 17, 10, t, [1, 1.05, 1, 1, 1.05])), gold.base, gold.edge) + L(`M${x - 13} ${y - 8}q11-5 22 1`, gold.light, 5)
  return (
    G('dendrites', tube(branches, purple, 9)) +
    G('axon', tube('M140 208C190 240 230 262 278 270S326 282 340 296', purple, 10)) +
    G('myelin', sheath(178, 232, 30), sheath(230, 257, 21), sheath(287, 273, 14)) +
    G('terminals', tube('M340 296Q372 290 378 262M340 296Q376 310 380 336M340 296Q346 330 326 352', purple, 6), ball(378, 260, 11, teal), ball(380, 338, 11, teal), ball(325, 354, 11, teal)) +
    G('soma', solid([[108, 140], [138, 160], [170, 186], [146, 216], [114, 236], [96, 208], [72, 188], [100, 172]], purple, 3)) +
    G('nucleus', C(116, 188, 20, purple.light, purple.edge), C(121, 192, 7, purple.edge))
  )
}

function synapse() {
  const vesicle = (x: number, y: number) => C(x, y, 19, gold.light, gold.edge, 4) + dots([[x - 6, y - 4], [x + 6, y], [x - 2, y + 7]], red.base, 7)
  return (
    G('axon-terminal', P('M158 24H242C240 66 250 80 290 96C340 116 366 150 362 184Q358 208 322 208H78Q42 208 38 184C34 150 60 116 110 96C150 80 160 66 158 24Z', purple.light, purple.edge, 5), P('M242 24C240 66 250 80 290 96C340 116 366 150 362 184Q358 208 322 208H250C320 200 342 180 330 156C316 124 240 104 228 72V24Z', purple.base), L('M62 168C68 134 96 114 128 102', '#efe5fc', 8)) +
    G('vesicles', vesicle(128, 140), vesicle(194, 118), vesicle(264, 142), vesicle(174, 174), C(230, 206, 19, purple.light, gold.edge, 4)) +
    G('neurotransmitter', dots([[222, 224], [244, 232], [210, 242], [236, 252], [190, 232], [170, 254], [268, 250], [142, 236], [288, 232], [118, 256], [214, 266]], red.base, 11)) +
    G('receptors', ...[92, 148, 204, 260, 316].map((x) => P(`M${x - 17} 264h11q0 14 6 14t6-14h11V306H${x - 17}Z`, teal.base, teal.edge))) +
    G('next-cell', P('M36 298Q120 288 200 296T364 298Q372 350 340 374H60Q28 350 36 298Z', blue.base, blue.edge, 5), P('M364 298Q372 350 340 374H60Q44 362 40 344Q200 366 364 298Z', blue.dark), L('M54 314Q100 308 150 310', blue.light, 7))
  )
}

function redCell() {
  const disc = (x: number, y: number, rx: number, ry: number, t: number) =>
    solid(ring(x, y, rx, ry, 10, t), red, 4) + P(curve(ring(x, y, rx * 0.54, ry * 0.5, 8, t)), red.dark) + P(curve(ring(x + rx * 0.04, y + ry * 0.07, rx * 0.46, ry * 0.4, 8, t)), red.base) + L(curve(ring(x, y, rx * 0.5, ry * 0.46, 8, t).slice(0, 4), false), red.light, 4)
  return G('cell', disc(170, 174, 148, 126, -24)) + G('dimple', L(curve(ring(170, 174, 80, 63, 8, -24)), red.edge, 2)) + G('second-cell', disc(302, 306, 72, 44, 28)) + G('third-cell', disc(322, 82, 52, 40, 40))
}

function whiteCell() {
  const body = ring(200, 200, 170, 166, 22, 0, [1, 0.94])
  return (
    G('membrane', solid(body, grey, 4)) +
    G('cytoplasm', P(curve(ring(196, 196, 138, 134, 10)), '#f1ecfa')) +
    G('nucleus', L('M150 132Q118 190 152 248Q214 288 262 240', purple.edge, 18), solid(ring(164, 124, 52, 44, 8, -30), purple, 4), solid(ring(136, 238, 46, 50, 8, 20), purple, 4), solid(ring(262, 240, 54, 46, 8, -35), purple, 4)) +
    G('granules', dots(([[234, 90], [268, 118], [296, 156], [240, 140], [216, 180], [304, 208], [262, 180], [196, 294], [152, 310], [244, 306], [88, 172], [96, 124], [216, 112], [292, 258], [188, 214], [108, 298]] as Pt[]).filter(([x, y]) => [[164, 124], [136, 238], [262, 240]].every(([a, b]) => Math.hypot(x - a, y - b) > 60)), pink.dark, 10))
  )
}

function platelet() {
  const disc = (x: number, y: number, r: number, t: number) => solid(ring(x, y, r, r * 0.62, 12, t), gold, 4) + dots(ring(x, y, r * 0.5, r * 0.26, 6, t), purple.base, n(r / 9))
  const star = ring(262, 270, 108, 104, 16, 8, [1, 0.45, 0.62, 0.42, 0.9, 0.46, 0.7, 0.44])
  return (
    G('resting-platelet', disc(148, 126, 118, -22)) +
    G('activated-platelet', P(curve(star), gold.base, gold.edge, 4), L('M222 256q14-28 44-32', gold.light, 8)) +
    G('granules', dots([[252, 260], [278, 278], [250, 288], [284, 250]], purple.base, 13)) +
    G('small-platelet', disc(82, 300, 52, 30))
  )
}

function muscleFibre() {
  const bands = (w: number, colour: string, from: number) => {
    let d = ''
    for (let x = from; x < 290; x += 32) d += `M${x} 119q-30 81 0 162`
    return L(d, colour, w)
  }
  const ends: Pt[] = [[292, 150], [325, 138], [350, 164], [318, 172], [290, 198], [322, 208], [352, 204], [298, 244], [332, 248]]
  return (
    G('sarcolemma', P('M70 110H310C390 110 390 290 310 290H70C10 290 10 110 70 110Z', pink.base, pink.edge, 5), P('M24 230C30 268 44 290 70 290H310C340 290 356 270 364 246Q330 266 290 262H70Q40 262 24 230Z', pink.dark), L('M66 126H270', pink.light, 9)) +
    G('striations', bands(13, red.base, 74), bands(3, red.edge, 90)) +
    G('myofibrils', E(318, 200, 52, 87, peach.base, pink.edge, 5), ...ends.map(([x, y]) => ball(x, y, 14, red))) +
    G('nuclei', ...[[88, 128, -6], [196, 273, 4], [240, 127, 3], [106, 270, -5]].map(([x, y, t]) => solid(ring(x, y, 27, 11, 8, t), purple, 3, false)))
  )
}

function dna() {
  const [top, bottom, turn] = [22, 378, 190]
  const x = (y: number, k: number) => 200 + 88 * Math.sin(((y - top) / turn) * Math.PI * 2 + k)
  // with the angle falling in x as y grows, a strand is in front: that makes the helix right-handed
  const front = (y: number, k: number) => Math.cos(((y - top) / turn) * Math.PI * 2 + k) < 0
  const pieces = (k: number, wantFront: boolean) => {
    let d = ''
    let run: Pt[] = []
    for (let y = top; y <= bottom + 0.1; y += (bottom - top) / 48) {
      const is = front(y, k) === wantFront
      if (is) run.push([x(y, k), y])
      if ((!is || y > bottom - 1) && run.length) {
        if (run.length > 1) d += run.map(([a, b], i) => `${i ? 'L' : 'M'}${n(a)} ${n(b)}`).join('')
        run = []
      }
    }
    return d
  }
  const other = 2.5
  const pairs: string[] = ['', '', '', '']
  for (let y = top + 12; y < bottom; y += 21) {
    const [a, b] = [x(y, 0), x(y, other)]
    if (Math.abs(a - b) < 30) continue
    const i = (pairs.join('').split('M').length - 1) % 4 < 2 ? 0 : 2
    const m = (a + b) / 2
    pairs[i] += `M${n(a)} ${n(y)}H${n(m)}`
    pairs[i + 1] += `M${n(m)} ${n(y)}H${n(b)}`
  }
  const strand = (d: string, c: Hue) => L(d, c.edge, 24) + L(d, c.base, 18) + L(d, c.light, 5)
  return (
    G('back-strands', strand(pieces(0, false), blue), strand(pieces(other, false), teal)) +
    G('base-pairs', ...[red, gold, green, purple].map((c, i) => L(pairs[i], c.base, 9))) +
    G('first-strand', strand(pieces(0, true), blue)) +
    G('second-strand', strand(pieces(other, true), teal))
  )
}

function rna() {
  const y = (x: number) => 150 + 62 * Math.sin((x - 30) / 52)
  const base: Record<number, string[]> = { 0: [], 1: [], 2: [], 3: [] }
  const order = [0, 2, 1, 3, 1, 0, 3, 2, 0, 1, 2]
  order.forEach((c, i) => {
    const x = 50 + i * 30
    base[c].push(`M${x} ${n(y(x) + 10)}v78`)
  })
  const d = curve(Array.from({ length: 18 }, (_, i): Pt => [30 + i * 20, y(30 + i * 20)]), false)
  return (
    [['adenine', red], ['uracil', gold], ['guanine', green], ['cytosine', purple]]
      .map(([name, c]: any, i) => G(name, L(base[i].join(''), c.edge, 19), L(base[i].join(''), c.base, 14), L(base[i].join('').replace(/v78/g, 'm-3 24v44'), c.light, 3)))
      .join('') + G('backbone', tube(d, teal, 22), dots(Array.from({ length: 12 }, (_, i): Pt => [42 + i * 29, y(42 + i * 29)]), teal.edge, 9))
  )
}

function protein() {
  // a ribbon: helices as coils, a sheet as flat arrows, joined by loops
  const coil = (x0: number, y0: number, x1: number, y1: number, turns: number, c: Hue) => {
    const [dx, dy] = [(x1 - x0) / turns, (y1 - y0) / turns]
    const len = Math.hypot(x1 - x0, y1 - y0)
    const [px, py] = [(-(y1 - y0) / len) * 38, ((x1 - x0) / len) * 38]
    let back = ''
    let near = ''
    for (let i = 0; i < turns; i++) {
      const [x, y] = [x0 + i * dx, y0 + i * dy]
      near += `M${n(x - px)} ${n(y - py)}C${n(x - px + dx * 0.6)} ${n(y - py + dy * 0.6)} ${n(x + px + dx * 0.1)} ${n(y + py + dy * 0.1)} ${n(x + px + dx * 0.5)} ${n(y + py + dy * 0.5)}`
      back += `M${n(x + px + dx * 0.5)} ${n(y + py + dy * 0.5)}C${n(x + px + dx * 0.9)} ${n(y + py + dy * 0.9)} ${n(x - px + dx * 0.4)} ${n(y - py + dy * 0.4)} ${n(x - px + dx)} ${n(y - py + dy)}`
    }
    return L(back, c.edge, 22) + L(back, c.dark, 16) + L(near, c.edge, 28) + L(near, c.base, 22) + L(near, c.light, 6)
  }
  const arrow = (d: string, c: Hue) => P(d, c.base, c.edge, 4)
  return (
    G('loops', tube('M62 92C30 40 110 14 152 48M128 266C150 330 196 368 232 330M232 122C228 70 262 40 298 62M308 288C318 346 382 336 378 262S344 140 294 112', grey, 10)) +
    G('alpha-helix', coil(64, 96, 120, 262, 4, red)) +
    G('second-helix', coil(150, 52, 290, 110, 4, gold)) +
    G('beta-sheet', arrow('M214 328L228 188L212 186L248 122L280 196L264 194L250 332Z', blue), arrow('M290 68L326 70L324 224L342 224L306 292L272 222L288 222Z', teal), L('M234 190l-12 128M298 80v136', '#e6f4ff', 6))
  )
}

function antibody() {
  const heavy = 'M112 74L190 196V350M288 74L210 196V350'
  const light = 'M85 91L137 173M315 91L263 173'
  const tip = 'M112 74L126 96M288 74L274 96M85 91L99 113M315 91L301 113'
  return (
    G('heavy-chains', tube(heavy, blue, 30)) +
    G('light-chains', tube(light, teal, 26)) +
    G('binding-sites', tube(tip, gold, 28)) +
    G('antigens', ball(79, 53, 27, red), ball(321, 53, 27, red)) +
    G('disulfide-bonds', L('M192 236h16M192 272h16M131 150l16-10M269 150l-16-10', gold.edge, 8), L('M192 236h16M192 272h16M131 150l16-10M269 150l-16-10', gold.light, 4))
  )
}

function enzyme() {
  const body = 'M150 120C172 112 176 118 180 146Q184 170 200 170T220 146C224 118 232 112 254 118C322 134 366 188 362 244C356 326 290 374 204 374C106 374 38 326 38 246C38 186 84 134 150 120Z'
  return (
    G('enzyme', P(body, teal.base, teal.edge, 5), P('M362 244C356 326 290 374 204 374C130 374 70 346 48 292C100 340 250 354 310 290C336 262 342 214 320 164C348 186 364 214 362 244Z', teal.dark), L('M68 236C74 188 104 156 144 142', teal.light, 12)) +
    G('active-site', L('M177 126Q178 138 180 146Q184 170 200 170T220 146Q222 134 223 126', gold.base, 9)) +
    G('substrate', P('M180 62Q180 40 200 40T220 62C222 82 218 108 212 114Q200 124 188 114C182 108 178 82 180 62Z', red.base, red.edge, 4), L('M192 62q0-10 9-11', red.light, 7)) +
    G('arrow', L('M254 46Q292 56 282 98M268 84l13 17 15-15', grey.edge, 13), L('M254 46Q292 56 282 98M268 84l13 17 15-15', gold.light, 6))
  )
}

function virus() {
  const spike = ring(200, 200, 1, 1, 14)
  let stems = ''
  const tips: Pt[] = []
  for (const [x, y] of spike) {
    const [dx, dy] = [x - 200, y - 200]
    stems += `M${n(200 + dx * 110)} ${n(200 + dy * 110)}L${n(200 + dx * 158)} ${n(200 + dy * 158)}`
    tips.push([200 + dx * 164, 200 + dy * 164])
  }
  return (
    G('spikes', L(stems, red.edge, 15), L(stems, red.base, 9), ...tips.map(([x, y]) => ball(x, y, 17, red, 3))) +
    G('envelope', solid(ring(200, 200, 126, 126, 12), purple, 5, false), dots(ring(200, 200, 116, 116, 30), purple.light, 7)) +
    G('capsid', P(curve(ring(200, 200, 90, 90, 10)), cream.base, purple.edge, 5), L('M136 172Q150 136 186 126', cream.light, 9)) +
    G('rna', L('M160 176c28-34 40 22 66-4s28 18 6 28-58-14-66 14 42 8 60 16-6 34-40 20', teal.edge, 11), L('M160 176c28-34 40 22 66-4s28 18 6 28-58-14-66 14 42 8 60 16-6 34-40 20', teal.base, 6))
  )
}

function bacterium() {
  // a rod along a slant, built flat and then turned
  const t = -28 * (Math.PI / 180)
  const q = (u: number, v: number): Pt => [224 + (u * Math.cos(t) - v * Math.sin(t)) * 1.08, 166 + (u * Math.sin(t) + v * Math.cos(t)) * 1.08]
  const s = (u: number, v: number) => q(u, v).map(n).join(' ')
  const rod = (w: number, h: number) => `M${s(-w + h, -h)}L${s(w - h, -h)}C${s(w + h * 0.33, -h)} ${s(w + h * 0.33, h)} ${s(w - h, h)}L${s(-w + h, h)}C${s(-w - h * 0.33, h)} ${s(-w - h * 0.33, -h)} ${s(-w + h, -h)}Z`
  let hairs = ''
  for (let u = -70; u <= 80; u += 30) hairs += `M${s(u, -70)}L${s(u - 6, -96)}M${s(u + 12, 70)}L${s(u + 8, 96)}`
  return (
    G('flagella', tube(`M${s(-126, 10)}C${s(-160, -30)} ${s(-166, 60)} ${s(-204, 26)}`, purple, 7), tube(`M${s(-118, 36)}C${s(-138, 90)} ${s(-180, 50)} ${s(-188, 108)}`, purple, 7)) +
    G('pili', L(hairs, green.base, 6)) +
    G('cell-wall', P(rod(130, 72), green.base, green.edge, 5), L(`M${s(-84, -61)}L${s(60, -61)}`, green.light, 7)) +
    G('membrane', P(rod(116, 56), green.light, green.edge, 3)) +
    G('nucleoid', L(curve([q(-52, -6), q(-30, -30), q(-6, 4), q(22, -28), q(50, -8), q(30, 24), q(2, -4), q(-24, 30), q(-50, 14)]), purple.edge, 7)) +
    G('plasmid', E(...q(74, 14), 14, 14, 'none', red.dark, 5)) +
    G('ribosomes', dots([q(-86, -16), q(-76, 22), q(-44, -40), q(16, 36), q(44, 34), q(70, -30), q(-10, -40), q(92, -8), q(-70, 4)], green.edge, 9))
  )
}

function heart() {
  const vessel = (d: string, c: Hue, w: number) => L(d, c.edge, w + 7) + L(d, c.base, w)
  return (
    G('vena-cava', vessel('M92 46V170', blue, 36), vessel('M96 350V270', blue, 34), L('M84 52V130', blue.light, 6)) +
    G('pulmonary-veins', vessel('M352 150H286M356 186L290 182', red, 17), vessel('M42 162H90M44 196L96 188', red, 14)) +
    G('aorta', vessel('M196 100C196 42 292 36 298 100V250', red, 32)) +
    P('M92 138C124 108 170 120 200 142C240 112 312 116 330 158C356 216 340 292 270 370Q254 386 232 374C164 346 92 300 76 228C68 188 74 156 92 138Z', pink.base, pink.edge, 5) +
    P('M330 158C356 216 340 292 270 370Q254 386 232 374C290 342 326 270 320 190Z', pink.dark) +
    G('right-atrium', P('M98 148C124 130 164 136 178 154L170 206Q136 200 96 212C82 188 84 164 98 148Z', blue.base, blue.edge, 4)) +
    G('left-atrium', P('M214 152C242 134 296 136 310 160C322 180 316 198 306 208Q262 198 220 208Z', red.base, red.edge, 4)) +
    G('left-ventricle', P('M214 226Q258 214 300 226C308 270 290 316 254 348C236 318 218 276 214 226Z', red.base, red.edge, 4)) +
    G('aorta', vessel('M226 242C214 186 196 150 196 100C196 74 210 58 232 54', red, 32), L('M228 238L234 256', red.base, 31), L('M206 74C216 58 234 52 254 53', red.base, 32), vessel('M216 62L208 26M246 54V22M276 62L290 30', red, 12), L('M186 112C184 68 208 56 232 52', red.light, 7)) +
    G('right-ventricle', P('M98 230Q132 220 160 224C172 208 176 192 180 174L211 181C206 212 196 232 198 256C204 290 214 320 228 346C170 324 112 288 98 230Z', blue.base, blue.edge, 4)) +
    G('pulmonary-artery', vessel('M195 178C200 156 214 146 214 130Q222 108 186 100L130 94', blue, 28), E(195, 181, 14, 18, blue.base), vessel('M214 128Q232 102 334 108', blue, 22)) +
    ['M98 212Q124 216 136 242Q112 234 98 224Z', 'M170 212Q154 218 144 242Q160 234 172 222Z', 'M214 212Q240 218 250 246Q228 238 215 224Z', 'M304 212Q276 218 264 246Q290 238 303 224Z'].map((d) => P(d, cream.base, cream.edge, 2)).join('')
  )
}

function lungs() {
  const right = 'M168 92C126 70 74 130 52 214C34 280 30 344 56 358C88 370 118 326 176 330C188 270 190 130 168 92Z'
  const left = 'M232 92C274 70 326 130 348 214C366 280 370 344 344 358C312 370 290 338 246 332C236 318 270 300 262 272C256 252 232 258 226 240C218 180 214 112 232 92Z'
  return (
    G('right-lung', P(right, pink.base, pink.edge, 5), L('M70 236Q76 180 118 130', pink.light, 11), L('M48 236Q100 270 150 328M50 206Q120 216 184 208', pink.edge, 4)) +
    G('left-lung', P(left, pink.base, pink.edge, 5), P('M348 214C366 280 370 344 344 358C312 370 290 338 246 332C300 324 338 334 340 294C342 264 342 236 334 182Z', pink.dark), L('M352 236Q300 270 258 328', pink.edge, 4)) +
    G('bronchi', tube('M200 132Q190 168 148 196M200 132Q212 170 256 196', cream, 13), tube('M170 182Q150 186 132 176M150 195Q128 208 126 238M162 190Q168 214 158 246M230 182Q252 186 270 174M252 194Q276 208 274 242M240 188Q234 210 244 232M126 238Q122 256 100 264M132 176Q124 162 104 160M270 174Q278 158 298 156M274 242Q282 262 306 268', cream, 5)) +
    G('trachea', tube('M200 34V134', cream, 28), L('M188 46h24M187 64h26M187 82h26M187 100h26M188 118h24', cream.edge, 5))
  )
}

function brain() {
  const shape: Pt[] = [[36, 206], [42, 144], [84, 92], [144, 58], [222, 50], [294, 70], [348, 118], [370, 180], [354, 234], [304, 256], [262, 250], [240, 282], [176, 292], [122, 270], [106, 238], [60, 236]]
  return (
    G('brainstem', tube('M230 248Q238 300 262 360', peach, 32)) +
    G('cerebellum', solid(ring(304, 278, 62, 44, 10, -12), purple, 4, false), L('M254 270q50-22 102-10M252 290q52-18 100-12M266 306q38-10 70-10', purple.edge, 4)) +
    G('cerebrum', solid(shape, pink, 5)) +
    G('folds', L('M66 196c32 2 20-42 54-44s10-44 46-42M96 122c28 4 36-10 36-34M180 68c-4 28 40 16 38 46s-42 20-34 50-24 26-34 48M262 72c-20 24 12 34 0 62s28 26 16 56M316 108c-28 6-6 36-34 44M344 182c-32-6-24 30-52 30s-12 24-36 26M70 222c24-14 40 8 62-8M222 148c24-4 26 16 42 12M140 176c20 8 12 28 36 32', pink.edge, 6)) +
    G('lateral-fissure', L('M108 240C142 208 184 228 222 210S278 188 298 174', pink.edge, 9))
  )
}

function stomach() {
  const body = 'M170 92C190 108 208 108 220 88C244 44 324 44 352 112C382 190 352 290 278 332C224 364 152 356 116 312Q100 296 80 300L74 246C108 236 130 250 150 262C182 278 210 250 204 208C198 170 170 150 148 126Z'
  return (
    G('oesophagus', tube('M122 30C124 66 136 93 161 110L176 120', peach, 36)) +
    G('duodenum', tube('M98 272C60 266 44 288 46 320S70 372 122 368', gold, 40)) +
    G('body', P(body, pink.base, pink.edge, 5), P('M352 112C382 190 352 290 278 332C224 364 152 356 116 312C180 340 270 320 310 260C340 214 346 160 332 96Z', pink.dark), L('M236 84C256 62 296 62 318 86', pink.light, 12)) +
    G('folds', L('M238 134C270 170 280 232 236 286M278 128C310 180 310 246 268 296M214 168C242 214 228 262 190 288M128 284q34 24 76 24', pink.edge, 5)) +
    G('pylorus', L('M98 244Q88 272 98 300', red.edge, 18), L('M98 244Q88 272 98 300', red.base, 11))
  )
}

function kidney() {
  const out = 'M214 30C310 22 366 108 362 200C358 298 298 374 212 368C140 362 108 308 134 264Q152 236 152 204T134 140C108 92 142 36 214 30Z'
  const pyramid = (a: number, b: number, c: number, d: number, e: number, f: number) => P(`M${a} ${b}Q${(a + c) / 2 + 14} ${(b + d) / 2} ${c} ${d}L${e} ${f}Z`, red.base, red.edge)
  return (
    G('cortex', P(out, brown.base, brown.edge, 6), P('M362 200C358 298 298 374 212 368C160 364 128 336 126 304C170 362 274 362 318 284C346 236 348 180 336 124C354 146 364 172 362 200Z', brown.dark), L('M152 92Q170 50 216 46', brown.light, 11)) +
    G('medulla', P('M208 66C292 60 332 130 330 200S292 334 210 336C166 334 158 292 180 260Q200 204 180 144C158 100 174 70 208 66Z', peach.base)) +
    G('pyramids', pyramid(196, 72, 250, 76, 216, 142), pyramid(274, 90, 310, 130, 238, 164), pyramid(320, 162, 320, 228, 248, 198), pyramid(308, 260, 274, 310, 238, 232), pyramid(248, 326, 194, 328, 214, 256)) +
    G('renal-artery', tube('M30 156C90 156 130 164 186 180', red, 16)) +
    G('renal-vein', tube('M30 190C90 190 130 196 184 202', blue, 18)) +
    G('ureter', tube('M178 230C130 232 100 268 98 370', gold, 17)) +
    G('pelvis', P('M166 214C170 184 190 188 208 168L218 148Q228 164 220 174L236 166Q244 180 226 194L250 198Q246 214 224 210L240 230Q230 244 216 228L218 252Q204 260 200 236C188 228 172 248 166 232Z', gold.light, gold.edge, 4))
  )
}

function liver() {
  return (
    G('bile-duct', tube('M168 270Q184 306 214 316T232 374M230 232Q226 292 214 316', green, 12)) +
    G('right-lobe', P('M222 80C142 60 48 76 28 140C10 204 34 292 76 300C116 300 160 262 232 232C224 180 220 122 222 80Z', brown.base, brown.edge, 5), P('M28 190C28 252 48 296 76 300C116 300 160 262 232 232L228 210C170 232 116 272 82 274C52 274 36 240 28 190Z', brown.dark), L('M54 148C68 106 118 90 176 90', brown.light, 12)) +
    G('left-lobe', P('M222 80C274 96 330 108 376 118Q386 130 366 144C330 180 282 216 232 232C224 180 220 122 222 80Z', brown.base, brown.edge, 5), P('M366 144C330 180 282 216 232 232L230 212C286 196 334 156 366 144Z', brown.dark), L('M244 104Q286 118 322 122', brown.light, 9)) +
    G('ligament', L('M222 80Q216 156 232 232', peach.base, 8)) +
    G('gallbladder', solid([[142, 254], [172, 242], [186, 264], [170, 306], [146, 334], [122, 330], [118, 308]], green, 4)) +
    G('vessels', tube('M270 298Q250 252 236 228', blue, 20), tube('M306 278Q266 246 240 220', red, 13))
  )
}

function intestine() {
  const colon = 'M86 320V100Q86 62 126 60Q200 82 274 60Q316 60 316 100V258C316 322 250 296 222 316Q206 328 206 338'
  const coil = 'M122 126C160 106 180 146 216 130S280 112 280 142S244 172 210 164S128 148 124 182S170 208 204 196S282 184 280 218S236 242 206 232S126 222 128 254S168 290 196 270S236 260 232 286Q190 320 112 298'
  return (
    G('large-intestine', tube(colon, peach, 44), L('M64 280h30M64 236h28M64 192h30M64 146h28M122 40v28M172 50v28M228 50v28M278 40v28M308 130h30M310 178h28M308 224h30', peach.edge, 4)) +
    G('small-intestine', tube(coil, pink, 25)) +
    G('caecum', solid(ring(90, 318, 36, 34, 8), peach, 5)) +
    G('appendix', tube('M84 346Q76 374 112 374', red, 11)) +
    G('rectum', tube('M206 338Q204 352 204 364', peach, 44), P('M186 326L229 334L227 346L183 338Z', peach.base), L('M212 326Q205 340 204 362', peach.light, 11))
  )
}

function eye() {
  return (
    G('sclera', C(208, 200, 150, grey.light, grey.edge, 5), P('M358 200C358 283 291 350 208 350C158 350 114 326 87 289C170 350 340 330 340 180Q340 140 320 108C344 133 358 165 358 200Z', grey.base)) +
    G('vitreous', C(206, 200, 130, '#d8eefa'), L('M140 118Q180 86 236 92', '#ffffff', 12)) +
    G('retina', L('M122 106A127 127 0 1 1 122 294', red.edge, 15), L('M122 106A127 127 0 1 1 122 294', red.base, 10)) +
    G('optic-nerve', tube('M332 224Q358 236 378 252', gold, 38)) +
    G('cornea', P('M92 105C40 116 24 158 24 200S40 284 92 295C68 240 68 160 92 105Z', '#b5e0f5', blue.base, 5), L('M50 156Q40 176 40 198', '#ffffff', 8)) +
    G('lens', L('M92 116L124 144M92 284L124 256', gold.edge, 5), solid(ring(125, 200, 34, 66, 10), cream, 4)) +
    G('iris', P('M82 108Q104 120 100 172Q92 178 82 172Q70 130 82 108ZM82 292Q104 280 100 228Q92 222 82 228Q70 270 82 292Z', teal.base, teal.edge, 4)) +
    G('fovea', C(334, 196, 9, gold.base, red.edge, 4))
  )
}

function leaf() {
  const cells = (y: number, h: number, xs: number[], w: number, c: Hue) => xs.map((x) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" ${paint(c.base, c.edge)}/>`).join('')
  const row = (from: number, step: number, count: number) => Array.from({ length: count }, (_, i) => from + i * step)
  const grains: Pt[] = row(44, 34, 10).flatMap((x): Pt[] => [[x, 108], [x + 6, 138], [x - 2, 166]])
  const spongy: Pt[] = [[52, 214], [98, 228], [142, 208], [318, 214], [352, 244], [304, 256], [70, 260], [118, 270], [162, 248]]
  return (
    G('cuticle', `<rect x="22" y="50" width="356" height="14" rx="7" ${paint(gold.light, gold.edge)}/>`) +
    G('upper-epidermis', cells(64, 28, row(24, 44, 8), 44, cream)) +
    G('palisade-cells', cells(92, 92, row(28, 34.4, 10), 34, green), dots(grains, green.edge, 10)) +
    G('spongy-cells', P('M24 184H376V298H24Z', '#e4f3d6'), ...spongy.map(([x, y]) => ball(x, y, 25, green, 3)), dots(spongy.map(([x, y]): Pt => [x + 7, y + 7]), green.edge, 9)) +
    G('vein', C(232, 232, 48, teal.light, teal.edge, 4), ...[[216, 212], [240, 208], [256, 224], [230, 228]].map(([x, y]) => C(x, y, 11, blue.light, blue.edge, 5)), ...[[212, 252], [230, 262], [250, 252], [234, 247]].map(([x, y]) => C(x, y, 8, gold.base, gold.edge))) +
    G('lower-epidermis', cells(298, 30, [24, 68, 112, 250, 294, 338], 40, cream)) +
    G('stoma', P('M152 298H250V330H152Z', '#e4f3d6')) +
    G('guard-cells', solid(ring(175, 314, 24, 20, 8, 20), teal, 4), solid(ring(227, 314, 24, 20, 8, -20), teal, 4))
  )
}

function syringe() {
  // lying on a slant, needle at the lower left
  const c = Math.SQRT1_2
  const q = (u: number, v: number) => `${n(200 + u * c + v * c)} ${n(200 - u * c + v * c)}`
  const box = (u0: number, u1: number, v: number, fill: string, edge?: string) => P(`M${q(u0, -v)}L${q(u1, -v)}L${q(u1, v)}L${q(u0, v)}Z`, fill, edge, 4)
  let marks = ''
  for (let u = -70, i = 0; u <= 60; u += 16, i++) marks += `M${q(u, -36)}L${q(u, i % 2 ? -24 : -14)}`
  return (
    G('needle', L(`M${q(-240, 0)}L${q(-132, 0)}`, grey.edge, 8), L(`M${q(-236, 0)}L${q(-132, 0)}`, grey.light, 3)) +
    G('barrel', box(-104, 82, 36, '#d6ecfa', blue.edge), box(82, 96, 56, blue.base, blue.edge)) +
    G('liquid', box(-102, 12, 33, teal.base), box(-102, 12, -17, teal.dark), L(`M${q(-96, -22)}L${q(4, -22)}`, teal.light, 8)) +
    G('plunger', box(30, 176, 9, grey.base, grey.edge), box(168, 188, 46, blue.base, blue.edge), box(12, 34, 34, purple.base, purple.edge)) +
    G('scale', L(marks, blue.edge, 4)) +
    G('hub', box(-134, -104, 18, gold.base, gold.edge))
  )
}

function microscope() {
  return (
    G('base', P('M66 346Q70 322 112 322H308Q342 326 344 358Q344 374 326 374H84Q64 374 66 346Z', blue.base, blue.edge, 5), P('M344 358Q344 374 326 374H84Q68 374 66 356Q200 366 344 340Z', blue.dark), E(232, 322, 38, 10, gold.light, gold.edge)) +
    G('arm', P('M194 76C296 66 352 142 338 232C330 286 306 312 292 324H236C276 290 292 250 290 214C288 160 250 126 212 134Z', blue.base, blue.edge, 5), L('M240 94C300 108 328 156 326 204', blue.light, 9)) +
    G('tube', P('M124 62L164 38L238 160L198 184Z', grey.light, grey.edge, 5), P('M150 47L164 38L238 160L224 169Z', grey.base), L('M140 70L188 150', '#ffffff', 7)) +
    G('eyepiece', P('M104 46L152 17L170 46L122 75Z', purple.base, purple.edge, 5), L('M116 46L146 28', purple.light, 7)) +
    G('objective-lens', P('M208 178L228 166L246 202L232 210Z', gold.base, gold.edge, 4)) +
    G('stage', P('M108 246H276V268H108Z', grey.base, grey.edge, 4), P('M198 234H272V246H198Z', '#cdeaf8', teal.edge)) +
    G('focus-knob', C(308, 260, 30, grey.base, grey.edge, 5), C(308, 260, 14, grey.light, grey.dark, 4))
  )
}

/** Moves a finished drawing down, to centre it without a transform. Relative commands stay as they are. */
const down = (svg: string, dy: number) =>
  svg
    .replace(/ (cy|y)="(-?[\d.]+)"/g, (_, key, v) => ` ${key}="${+v + dy}"`)
    .replace(/ d="([^"]*)"/g, (_, d) =>
      ` d="${d.replace(/([MLCQSTV])([^A-Za-z]*)/g, (_, command, rest) => {
        let i = 0
        return command + rest.replace(/-?(\d*\.)?\d+/g, (v) => (command === 'V' || i++ % 2 ? `${+v + dy}` : v))
      })}"`,
    )

const list = (id: string, group: Drawing['group'], also: string, draw: string, svg: string): Drawing => ({ id, group, draw, also: also.split(', '), svg })

export const BIO: Drawing[] = [
  list('animal-cell', 'cell', 'cell, eukaryote', 'An animal cell cut open, with its membrane, nucleus, mitochondria, reticulum, golgi, lysosomes and ribosomes.', animalCell()),
  list('plant-cell', 'plant', 'plantcell', 'A plant cell cut open, with its wall, membrane, large vacuole, nucleus, chloroplasts and mitochondria.', plantCell()),
  list('nucleus', 'cell', 'karyon', 'A nucleus with a quarter cut away, showing the envelope with pores, nucleoplasm, chromatin and nucleolus.', nucleus()),
  list('mitochondrion', 'cell', 'mitochondria, powerhouse', 'A mitochondrion cut open, with outer membrane, intermembrane space, matrix, folded cristae, ribosomes and its own dna.', mitochondrion()),
  list('ribosome', 'cell', 'ribosomes, translation', 'A ribosome making protein, with large subunit, small subunit, messenger rna and the growing protein chain.', down(ribosome(), 20)),
  list('membrane', 'cell', 'bilayer, phospholipid, channel', 'A strip of lipid bilayer with heads and tails, a channel protein and ions passing through.', membrane()),
  list('neuron', 'cell', 'neurone, nerve', 'A nerve cell with dendrites, soma, nucleus, axon wrapped in myelin and terminals.', neuron()),
  list('synapse', 'cell', 'neurotransmitter, synaptic', 'A synapse, with the axon terminal, vesicles, neurotransmitter crossing the gap, receptors and the next cell.', synapse()),
  list('red-blood-cell', 'cell', 'erythrocyte, rbc', 'Red blood cells: round discs with a dimple in the middle and no nucleus.', redCell()),
  list('white-blood-cell', 'cell', 'leukocyte, leucocyte, neutrophil, wbc', 'A white blood cell, with membrane, cytoplasm, a lobed nucleus and granules.', whiteCell()),
  list('platelet', 'cell', 'platelets, thrombocyte', 'Platelets: a resting disc, an activated one with arms, their granules and a small one.', platelet()),
  list('muscle-fibre', 'cell', 'muscle, myocyte, fiber', 'A muscle fibre cut at one end, with sarcolemma, striations, bundled myofibrils and nuclei at the edge.', muscleFibre()),
  list('dna', 'molecule', 'gene, genome, helix', 'A right-handed double helix of two strands joined by base pairs.', dna()),
  list('rna', 'molecule', 'mrna, transcript', 'A single strand of rna: a backbone carrying the bases adenine, uracil, guanine and cytosine.', rna()),
  list('protein', 'molecule', 'polypeptide, folding', 'A folded protein drawn as a ribbon, with an alpha helix, a second helix, a beta sheet and loops.', down(protein(), 19)),
  list('antibody', 'molecule', 'immunoglobulin, antibodies', 'A Y shaped antibody with heavy chains, light chains, binding sites, antigens and disulfide bonds.', down(antibody(), 9)),
  list('enzyme', 'molecule', 'catalyst, substrate', 'An enzyme with its active site and the substrate about to fit into it.', enzyme()),
  list('virus', 'microbe', 'virion, coronavirus', 'A virus with spikes, an envelope, a capsid and rna inside.', virus()),
  list('bacterium', 'microbe', 'bacteria, germ, microbe, prokaryote', 'A rod shaped bacterium with flagella, pili, cell wall, membrane, nucleoid, plasmid and ribosomes.', bacterium()),
  list('heart', 'body', 'cardiac', 'A heart cut open from the front, with both atria, both ventricles, the aorta, vena cava, pulmonary artery and pulmonary veins.', heart()),
  list('lungs', 'body', 'lung, breathing', 'Two lungs with the trachea and bronchi; three lobes on the right lung and a heart notch in the left.', lungs()),
  list('brain', 'body', 'cerebrum', 'A brain from the side, with cerebrum, folds, lateral fissure, cerebellum and brainstem.', brain()),
  list('stomach', 'body', 'gastric, digestion', 'A stomach with oesophagus, body, inner folds, pylorus and duodenum.', stomach()),
  list('kidney', 'body', 'kidneys, renal', 'A kidney cut open, with cortex, medulla, pyramids, pelvis, ureter, renal artery and renal vein.', kidney()),
  list('liver', 'body', 'hepatic', 'A liver from the front, with right lobe, left lobe, ligament, gallbladder, bile duct and vessels.', down(liver(), -23)),
  list('intestine', 'body', 'intestines, bowel, gut, colon', 'The intestines, with large intestine, coiled small intestine, caecum, appendix and rectum.', intestine()),
  list('eye', 'body', 'eyeball, vision', 'An eye from the side in section, with cornea, iris, lens, vitreous, retina, fovea, sclera and optic nerve.', eye()),
  list('leaf', 'plant', 'leaves, photosynthesis, stomata', 'A leaf in cross-section, with cuticle, epidermis, palisade cells, spongy cells, vein, stoma and guard cells.', leaf()),
  list('syringe', 'lab', 'injection, vaccine, needle', 'A syringe with needle, hub, barrel, liquid, scale and plunger.', syringe()),
  list('microscope', 'lab', 'microscopy, laboratory', 'A light microscope with eyepiece, tube, arm, objective lens, stage, focus knob and base.', microscope()),
]

export function bioDrawing(id: string): Drawing | undefined {
  const word = id.trim().toLowerCase()
  return BIO.find((x) => x.id === word) ?? BIO.find((x) => x.also.includes(word))
}
