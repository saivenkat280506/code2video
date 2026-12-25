/**
 * Runs inside each scene's sandboxed frame: a small seekable timeline and Self Review.
 * It is a classic script because its text is copied into the frame, which has no network access.
 * The page owns the clock. It sends the time and this file draws that exact moment, so seeking,
 * reviewing and playing all show the same picture. Keep in step with src/stage-guide.ts.
 */
;(() => {
  const W = 1280,
    H = 720,
    CAPTIONS = 96,
    /** How far the camera moves in on the picture over a scene. */
    ZOOM = 0.035

  // ---------- Easing ----------
  const power = (n) => (p) => p ** n
  const back = (p) => p * p * (2.70158 * p - 1.70158)
  const bounceOut = (p) => {
    const n = 7.5625,
      d = 2.75
    if (p < 1 / d) return n * p * p
    if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75
    if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375
    return n * (p -= 2.625 / d) * p + 0.984375
  }
  const IN = {
    power1: power(2),
    power2: power(3),
    power3: power(4),
    power4: power(5),
    back,
    sine: (p) => 1 - Math.cos((p * Math.PI) / 2),
    expo: (p) => (p === 0 ? 0 : 2 ** (10 * p - 10)),
    circ: (p) => 1 - Math.sqrt(1 - p * p),
    bounce: (p) => 1 - bounceOut(1 - p),
    elastic: (p) => (p === 0 || p === 1 ? p : -(2 ** (10 * p - 10)) * Math.sin(((p * 10 - 10.75) * 2 * Math.PI) / 3)),
  }
  function ease(name = 'power2.out') {
    if (name === 'linear' || name === 'none') return (p) => p
    const [family, way = 'out'] = String(name)
      .replace(/\(.*?\)/g, '')
      .split('.')
    const base = IN[family] ?? IN.power2
    if (way === 'in') return base
    if (way === 'inOut') return (p) => (p < 0.5 ? base(p * 2) / 2 : 1 - base(2 - p * 2) / 2)
    return (p) => 1 - base(1 - p)
  }

  // ---------- Reading and writing properties ----------
  const MOVE = { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotation: 0 }
  const COLOUR = new Set(['color', 'backgroundColor', 'fill', 'stroke', 'borderColor'])
  const PLAIN = new Set(['opacity', 'strokeDashoffset', 'fillOpacity', 'strokeOpacity'])
  const OPTIONS = new Set([
    'duration',
    'ease',
    'stagger',
    'delay',
    'transformOrigin',
    'repeat',
    'yoyo',
    'immediateRender',
    'overwrite',
  ])
  const items = new Map()
  const tracks = []
  const problems = new Set()
  let end = 0
  /** What the page says about this scene; undefined for videos made before there were art directions. */
  let about
  /** Movement that never ends, added on top of the timeline: el -> [(values, t) => void]. */
  const always = new Map()
  /** Off during Self Review, so slow drift does not hide a scene in which nothing happens. */
  let drifting = true

  const probe = document.createElement('i')
  function colour(value) {
    probe.style.color = ''
    probe.style.color = value
    document.body.append(probe)
    const text = getComputedStyle(probe).color
    probe.remove()
    const parts = text.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0]
    // color-mix() computes to color(srgb r g b), whose channels run from 0 to 1.
    const scale = text.startsWith('color(') ? 255 : 1
    return [parts[0] * scale, parts[1] * scale, parts[2] * scale, parts[3] ?? 1]
  }
  function item(el) {
    let it = items.get(el)
    if (!it) {
      const style = getComputedStyle(el)
      it = { el, base: {}, transform: style.transform === 'none' ? '' : style.transform }
      if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) {
        el.style.transformBox = 'fill-box'
        el.style.transformOrigin ||= 'center'
      }
      items.set(el, it)
    }
    return it
  }
  function base(it, prop) {
    if (prop in it.base) return it.base[prop]
    const style = getComputedStyle(it.el)
    const value = prop in MOVE ? MOVE[prop] : COLOUR.has(prop) ? colour(style[prop]) : parseFloat(style[prop]) || 0
    return (it.base[prop] = value)
  }
  function parse(it, prop, value) {
    if (COLOUR.has(prop)) return colour(value)
    if (typeof value === 'number') return value
    const number = parseFloat(value)
    if (!Number.isFinite(number)) return base(it, prop)
    if (!String(value).trim().endsWith('%')) return number
    const box = it.el.getBoundingClientRect(),
      parent = it.el.parentElement?.getBoundingClientRect()
    if (prop === 'x') return (box.width * number) / 100
    if (prop === 'y') return (box.height * number) / 100
    if (prop === 'width' || prop === 'left') return ((parent?.width ?? W) * number) / 100
    if (prop === 'height' || prop === 'top') return ((parent?.height ?? H) * number) / 100
    return number / 100
  }
  function write(it, values) {
    const { el } = it
    let moved = false
    const m = { ...MOVE }
    for (const [prop, value] of Object.entries(values)) {
      if (prop in MOVE) {
        m[prop] = value
        moved = true
      } else if (COLOUR.has(prop)) el.style[prop] = `rgba(${value.map((n, i) => (i < 3 ? Math.round(n) : n)).join(',')})`
      else el.style[prop] = PLAIN.has(prop) ? value : `${value}px`
    }
    if (moved)
      el.style.transform = `translate(${m.x}px, ${m.y}px) ${it.transform} rotate(${m.rotation}deg) scale(${m.scale * m.scaleX}, ${m.scale * m.scaleY})`
  }

  // ---------- Timeline ----------
  const targets = (selector) => {
    const list =
      typeof selector === 'string'
        ? [...document.querySelectorAll(selector)]
        : selector instanceof Element
          ? [selector]
          : [...(selector ?? [])].flatMap(targets)
    if (!list.length) problems.add(`tl uses "${selector}", but nothing on the stage matches it`)
    return list
  }
  let lastStart = 0
  function when(at) {
    if (typeof at === 'number' && Number.isFinite(at)) return Math.max(0, at)
    if (at === undefined) return end
    const match = /^([<>]?)([+-]=)?(-?[\d.]*)$/.exec(String(at).trim())
    if (!match) return end
    const amount = (parseFloat(match[3]) || 0) * (match[2] === '-=' ? -1 : 1)
    if (!match[1] && !match[2]) return Math.max(0, amount)
    return Math.max(0, (match[1] === '<' ? lastStart : end) + amount)
  }
  function add(selector, from, to, options, at) {
    const start = when(at) + (options.delay ?? 0),
      duration = Math.max(0.001, options.duration ?? 0.6)
    const each = typeof options.stagger === 'object' ? (options.stagger?.each ?? 0.1) : (options.stagger ?? 0)
    lastStart = start
    targets(selector).forEach((el, index) => {
      const it = item(el),
        begins = start + index * each
      if (options.transformOrigin) el.style.transformOrigin = options.transformOrigin
      for (let prop of new Set([...Object.keys(from ?? {}), ...Object.keys(to ?? {})])) {
        if (OPTIONS.has(prop)) continue
        const a = from?.[prop],
          b = to?.[prop]
        if (prop === 'autoAlpha') prop = 'opacity'
        if (
          !(prop in MOVE) &&
          !COLOUR.has(prop) &&
          !PLAIN.has(prop) &&
          !/^(width|height|left|top|fontSize|borderRadius|letterSpacing)$/.test(prop)
        ) {
          problems.add(`tl cannot animate "${prop}"`)
          continue
        }
        tracks.push({
          it,
          prop,
          start: begins,
          duration,
          ease: ease(options.ease),
          from: a === undefined ? undefined : parse(it, prop, a),
          to: b === undefined ? undefined : parse(it, prop, b),
        })
      }
      end = Math.max(end, begins + duration)
    })
    return tl
  }
  const counters = []
  const tl = {
    from: (selector, vars = {}, at) => add(selector, vars, undefined, vars, at),
    to: (selector, vars = {}, at) => add(selector, undefined, vars, vars, at),
    fromTo: (selector, from = {}, to = {}, at) => add(selector, from, to, to, at),
    set: (selector, vars = {}, at) => add(selector, undefined, vars, { ...vars, duration: 0.001 }, at),
    draw(selector, options = {}, at) {
      const shapes = targets(selector).flatMap((el) =>
        el.getTotalLength ? [el] : [...el.querySelectorAll('path,line,circle,rect,polyline,polygon,ellipse')],
      )
      for (const el of shapes) {
        el.setAttribute('pathLength', '1')
        el.style.strokeDasharray = '1'
        el.style.strokeDashoffset = '0'
      }
      return shapes.length ? add(shapes, { strokeDashoffset: 1 }, { strokeDashoffset: 0 }, options, at) : tl
    },
    count(selector, options = {}, at) {
      const start = when(at),
        duration = Math.max(0.001, options.duration ?? 1)
      for (const el of targets(selector))
        counters.push({
          el,
          start,
          duration,
          from: 0,
          to: 0,
          prefix: '',
          suffix: '',
          decimals: 0,
          ...options,
          decimals: Math.min(4, Math.max(0, Math.round(options.decimals) || 0)),
          ease: ease(options.ease),
        })
      lastStart = start
      end = Math.max(end, start + duration)
      return tl
    },
    along(selector, path, options = {}, at) {
      const [line] = targets(path)
      const start = when(at),
        duration = Math.max(0.05, options.duration ?? 1),
        curve = ease(options.ease ?? 'linear'),
        repeat = Math.max(0, Math.min(40, Number(options.repeat) || 0))
      if (!line?.getTotalLength) {
        if (line) problems.add(`tl.along needs an SVG path, but "${path}" is not one`)
        return tl
      }
      const length = line.getTotalLength()
      targets(selector).forEach((el, i) => {
        const box = el.getBBox?.()
        if (!box) return
        const from = start + i * (Number(options.stagger) || 0)
        const visible = base(item(el), 'opacity')
        forever(el, (values, t) => {
          const run = (t - from) / duration
          values.opacity = run < 0 ? 0 : (values.opacity ?? visible)
          const point = line.getPointAtLength(length * curve(run >= repeat + 1 ? 1 : Math.max(0, run) % 1))
          values.x = (values.x ?? 0) + point.x - box.x - box.width / 2
          values.y = (values.y ?? 0) + point.y - box.y - box.height / 2
        })
      })
      lastStart = start
      end = Math.max(end, start + duration)
      return tl
    },
    sway(selector, options = {}) {
      const period = Math.max(0.4, Number(options.period) || 3)
      targets(selector).forEach((el, i) =>
        forever(el, (values, t) => {
          if (!drifting) return
          const wave = Math.sin((t / period) * 2 * Math.PI + i * 0.9)
          for (const prop of ['x', 'y', 'rotation'])
            if (Number(options[prop])) values[prop] = (values[prop] ?? 0) + wave * Math.min(80, Math.max(-80, Number(options[prop])))
          if (Number(options.scale)) {
            // Written either as the size it reaches (1.05) or as the change (0.05).
            const change = Number(options.scale) > 0.5 ? Number(options.scale) - 1 : Number(options.scale)
            values.scale = (values.scale ?? 1) * (1 + wave * Math.min(0.3, Math.max(-0.3, change)))
          }
        }),
      )
      return tl
    },
    spin(selector, options = {}) {
      const period = Number(options.period) || 4
      for (const el of targets(selector))
        forever(el, (values, t) => {
          if (drifting) values.rotation = (values.rotation ?? 0) + (t / period) * 360
        })
      return tl
    },
  }
  function forever(el, change) {
    const it = item(el)
    if (!always.has(it)) always.set(it, [])
    always.get(it).push(change)
  }

  /** Each track starts from wherever the one before it left that property. */
  let chains
  function settle() {
    chains = new Map()
    for (const track of [...tracks].sort((a, b) => a.start - b.start)) {
      if (!chains.has(track.it)) chains.set(track.it, {})
      const list = (chains.get(track.it)[track.prop] ??= [])
      const before = list.length ? list.at(-1).to : base(track.it, track.prop)
      // A "from" animation ends where the element rests, even when an earlier one hid it.
      track.fromOnly = track.to === undefined
      track.to ??= track.fromOnly ? base(track.it, track.prop) : before
      track.held = track.from !== undefined
      track.from ??= before
      list.push(track)
    }
  }
  const mix = (a, b, p) => (Array.isArray(a) ? a.map((n, i) => n + (b[i] - n) * p) : a + (b - a) * p)
  function seek(t) {
    if (!chains) settle()
    for (const it of new Set([...chains.keys(), ...always.keys()])) {
      const values = {}
      for (const [prop, list] of Object.entries(chains.get(it) ?? {})) {
        let current = list[0]
        for (const track of list) if (track.start <= t) current = track
        const p = Math.min(1, Math.max(0, (t - current.start) / current.duration))
        values[prop] =
          t < current.start
            ? current.held
              ? current.from
              : base(it, prop)
            : mix(current.from, current.to, p >= 1 ? 1 : current.ease(p))
      }
      for (const change of always.get(it) ?? []) change(values, t)
      write(it, values)
    }
    for (const c of counters) {
      const p = c.ease(Math.min(1, Math.max(0, (t - c.start) / c.duration)))
      c.el.textContent = `${c.prefix}${(c.from + (c.to - c.from) * p).toLocaleString('en-IN', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals })}${c.suffix}`
    }
    if (about) {
      const p = drifting ? Math.min(1, t / about.length) : 0
      art.style.transform = `scale(${1 + ZOOM * p})`
      point()
    }
  }

  // ---------- What the page adds to a scene ----------
  let art, leaders
  /** Fits the heading into its box, brings it in word by word, and sets the layers and the camera moving. */
  function dress() {
    art = document.getElementById('art')
    const head = document.getElementById('head'),
      title = head.querySelector('h1')
    const fits = () => {
      const lines = Math.round(title.offsetHeight / parseFloat(getComputedStyle(title).lineHeight))
      const wide = Math.max(...[...title.children].map((word) => word.offsetWidth))
      return title.offsetHeight <= head.clientHeight && wide <= head.clientWidth && lines <= (about.column ? 4 : 1)
    }
    let size = about.size
    title.style.fontSize = `${size}px`
    while (!fits() && size > 40) title.style.fontSize = `${(size -= 3)}px`
    tl.from('#head h1 span', { y: size * 0.55, opacity: 0, duration: 0.55, ease: 'power3.out', stagger: 0.08 }, 0.12)
    tl.from('#head i', { scaleX: 0, duration: 0.6, ease: 'power3.inOut' }, 0.55)
    const way = about.index % 2 ? -1 : 1
    for (const el of document.querySelectorAll('[data-depth]')) {
      const depth = Math.min(3, Math.max(0, parseFloat(el.dataset.depth) || 0))
      forever(el, (values, t) => {
        if (drifting) values.x = (values.x ?? 0) + way * depth * 34 * (0.5 - Math.min(1, t / about.length))
      })
    }
    for (const use of art.querySelectorAll('use')) {
      const id = (use.getAttribute('href') ?? use.getAttribute('xlink:href') ?? '').slice(1)
      const symbol = document.getElementById(id)
      if (!symbol) {
        problems.add(`<use href="#${id}"> could not be drawn, because the cast has no "${id}"`)
        continue
      }
      if (symbol.localName !== 'symbol') continue
      // A copy in place of the reference, because labels and motion cannot reach inside a <use>.
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g'),
        copy = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      for (const { name, value } of [...use.attributes])
        if (/^(x|y|width|height)$/.test(name)) copy.setAttribute(name, value)
        else if (!/href$/.test(name)) group.setAttribute(name, value)
      copy.setAttribute('viewBox', symbol.getAttribute('viewBox'))
      copy.setAttribute('overflow', 'visible')
      copy.dataset.cast = id
      copy.append(...[...symbol.childNodes].map((node) => node.cloneNode(true)))
      group.append(copy)
      use.replaceWith(group)
    }
    leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    leaders.id = 'leaders'
    leaders.setAttribute('width', W)
    leaders.setAttribute('height', H)
    document.getElementById('stage').append(leaders)
    for (const tag of art.querySelectorAll('.tag')) {
      let part
      try {
        part = tag.dataset.for && [...art.querySelectorAll(tag.dataset.for)].find((el) => el !== tag && !el.contains(tag))
      } catch {}
      // A label that means a named part points at that part, also when the code chose the whole object.
      const means = (tag.dataset.means ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-')
      if (means) {
        const inside = [...(part ?? art).querySelectorAll('[data-cast] [class]')].find((el) =>
          el.classList.contains(`${el.closest('[data-cast]').dataset.cast}-${means}`),
        )
        if (inside) part = inside
      }
      tags.push({ tag, part, visibility: tag.style.visibility })
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      line.innerHTML = `<path fill="none" stroke="var(--bg)" stroke-width="10" stroke-opacity=".55" stroke-linecap="round"/><path fill="none" stroke="var(--ink)" stroke-width="4" stroke-linecap="round"/><circle r="8" fill="var(--ink)" stroke="var(--bg)" stroke-width="3"/>`
      leaders.append(line)
      tags.at(-1).line = line
    }
  }
  const tags = []
  const between = (value, low, high) => Math.min(Math.max(value, low), high)
  /** The middle of a part, near the label. A thin line is met on the line itself, not in the middle of its box. */
  function spot(part, x, y) {
    if (part instanceof SVGGeometryElement && getComputedStyle(part).fill === 'none') {
      const at = part.getPointAtLength(part.getTotalLength() / 2).matrixTransform(part.getScreenCTM())
      return [at.x, at.y]
    }
    const box = part.getBoundingClientRect(),
      cx = box.left + box.width / 2,
      cy = box.top + box.height / 2
    return [between(x, cx - box.width * 0.2, cx + box.width * 0.2), between(y, cy - box.height * 0.2, cy + box.height * 0.2)]
  }
  /** Moves labels that the panel's edge or the screen's edge would cut back inside. */
  function fence() {
    const box = art.getBoundingClientRect()
    const side = (name) => (document.body.classList.contains(name) ? 100 : 24)
    // The camera pushes labels outwards by the end, so the screen's margin is taken from before it moves.
    const mid = box.left + box.width / 2,
      rest = (edge) => mid + (edge - mid) / (1 + ZOOM)
    const left = Math.max(rest(40), box.left + side('l-left')),
      right = Math.min(rest(W - 40), box.right - side('l-right'))
    // A label too big for the area keeps its start.
    const move = (from, to, low, high) => Math.max(low, Math.min(from, high - (to - from))) - from
    // A large number is widest once it has finished counting, so it is made to fit then.
    const figures = [...art.querySelectorAll('.figure')]
    for (const figure of figures) {
      const room = (right - left) / (1 + ZOOM),
        wide = figure.offsetWidth
      if (wide > room) figure.style.fontSize = `${Math.floor((parseFloat(getComputedStyle(figure).fontSize) * room) / wide)}px`
    }
    for (const tag of [...tags.map((entry) => entry.tag), ...figures]) {
      let at = tag.getBoundingClientRect()
      if (!at.width) continue
      // Another language can make a label longer than its area, so it takes a second line.
      if (at.width > right - left) {
        const scale = at.width / tag.offsetWidth || 1
        Object.assign(tag.style, { whiteSpace: 'normal', width: 'max-content', maxWidth: `${(right - left) / scale}px`, textAlign: 'center', overflowWrap: 'anywhere' })
        at = tag.getBoundingClientRect()
      }
      const style = getComputedStyle(tag)
      const x = move(at.left, at.right, left, right),
        y = move(at.top, at.bottom, box.top + 24, box.bottom - 24)
      if (x) tag.style.left = `${(parseFloat(style.left) || 0) + x}px`
      if (y) tag.style.top = `${(parseFloat(style.top) || 0) + y}px`
    }
  }
  /**
   * Finds where each line should end: painted ground inside the part, not the empty corner of its box, and on the
   * body of a thing rather than on a small detail of it, such as a window. Kept as a
   * share of the part's box, so it follows the part. Measured at the end of the scene, when everything is in place.
   */
  function aim() {
    for (const entry of tags) {
      const { tag, part } = entry
      if (!part || (part instanceof SVGGeometryElement && getComputedStyle(part).fill === 'none')) continue
      const from = tag.getBoundingClientRect(),
        box = part.getBoundingClientRect()
      const [cx, cy] = [from.left + from.width / 2, from.top + from.height / 2]
      const area = (el) => {
        const { width, height } = el.getBoundingClientRect()
        return width * height
      }
      const top = (px, py) => {
        const el = document.elementsFromPoint(px, py).find((e) => art.contains(e) && !e.closest('.tag'))
        return el && part.contains(el) ? el : undefined
      }
      const largest = Math.max(1, ...[part, ...part.querySelectorAll('*')].filter((el) => el instanceof SVGGeometryElement).map(area))
      let best = Infinity
      for (let i = 1; i < 10; i++)
        for (let j = 1; j < 10; j++) {
          const x = box.left + (box.width * i) / 10,
            y = box.top + (box.height * j) / 10
          const hit = top(x, y)
          if (!hit) continue
          // A point well inside the part reads better than one on its rim.
          const inside = [[-14, 0], [14, 0], [0, -14], [0, 14]].filter(([dx, dy]) => top(x + dx, y + dy)).length
          const far = Math.hypot(x - cx, y - cy) + (4 - inside) * 60 + (1 - Math.min(1, area(hit) / largest)) * 320
          if (far < best) {
            best = far
            entry.at = [i / 10, j / 10]
          }
        }
    }
  }
  /** Whether a part is faded out, or wholly off the stage or its panel. */
  function gone(part) {
    if (shown(part) < 0.3) return true
    const box = part.getBoundingClientRect(),
      panel = document.getElementById('panel').getBoundingClientRect()
    return [panel, { left: 0, top: 0, right: W, bottom: H }].some(
      (area) => box.right < area.left || box.left > area.right || box.bottom < area.top || box.top > area.bottom,
    )
  }
  /** Draws the line from each label to the part it names. A label waits for its part. */
  function point() {
    for (const entry of tags) {
      const { tag, part, line, at } = entry
      tag.style.visibility = entry.visibility
      // Kept for Self Review, which must judge the label as it would be without the wait.
      entry.seen = shown(tag)
      entry.gone = !!part && gone(part)
      if (entry.gone) tag.style.visibility = 'hidden'
      else entry.met = true
      const alpha = part ? Math.min(shown(tag), shown(part)) : 0
      line.style.opacity = alpha
      if (alpha < 0.02) continue
      const box = tag.getBoundingClientRect()
      const target = at && part.getBoundingClientRect()
      const [x, y] = at
        ? [target.left + target.width * at[0], target.top + target.height * at[1]]
        : spot(part, box.left + box.width / 2, box.top + box.height / 2)
      const sx = between(x, box.left + 14, box.right - 14),
        sy = between(y, box.top, box.bottom)
      const near = Math.hypot(x - sx, y - sy) < 26
      line.style.display = near ? 'none' : ''
      for (const path of line.querySelectorAll('path')) path.setAttribute('d', `M${sx} ${sy}L${x} ${y}`)
      line.lastChild.setAttribute('cx', x)
      line.lastChild.setAttribute('cy', y)
    }
  }

  // ---------- Self Review ----------
  function shown(el) {
    let alpha = 1
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.display === 'none' || style.visibility === 'hidden') return 0
      alpha *= parseFloat(style.opacity)
    }
    return alpha
  }
  function texts() {
    const found = []
    const walker = document.createTreeWalker(document.getElementById('stage'), NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const words = node.textContent.trim()
      if (
        !words ||
        !node.parentElement ||
        node.parentElement.closest('style,title,desc,defs') ||
        shown(node.parentElement) < 0.35
      )
        continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const box = range.getBoundingClientRect()
      if (box.width > 1 && box.height > 1)
{
        // A label counts with its padding, and the words of the heading belong together.
        const parent = node.parentElement,
          block = parent.closest('#head, .tag') ?? parent
        const whole = block.matches('.tag') ? block.getBoundingClientRect() : box
        found.push({ words: words.slice(0, 40), box: whole, size: range.getClientRects()[0].height / 1.4, parent, block })
      }
    }
    return found
  }
  const paints = (el) => {
    const style = getComputedStyle(el)
    const fill = el instanceof SVGGeometryElement ? style.fill : style.backgroundColor
    if (style.backgroundImage !== 'none') return shown(el) > 0.5
    if (fill === 'none') return false
    return colour(fill)[3] * shown(el) > 0.5
  }
  /** Whether a shape drawn on top hides part of a line of text. */
  function covered({ box, parent }) {
    const stage = document.getElementById('stage')
    const hidden = [0.06, 0.3, 0.5, 0.7, 0.94].filter((f) => {
      for (const el of document.elementsFromPoint(box.left + box.width * f, box.top + box.height / 2)) {
        if (el === parent || el.contains(parent) || el === stage) return false
        if (!parent.contains(el) && paints(el)) return true
      }
      return false
    })
    return hidden.length > 0
  }
  const light = ([r, g, b]) =>
    [r, g, b]
      .map((v) => v / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
  /** How far text stands out from the plain colour behind it, or undefined over a gradient. */
  function contrast({ box, parent }) {
    const style = getComputedStyle(parent)
    const text = light(colour(parent instanceof SVGElement ? style.fill : style.color))
    for (const el of document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2)) {
      if (el === parent && el instanceof SVGElement) continue
      const own = getComputedStyle(el)
      const paint = el instanceof SVGGeometryElement ? own.fill : own.backgroundColor
      if (own.backgroundImage !== 'none' || paint.startsWith('url')) return
      if (paint === 'none' || colour(paint)[3] < 0.9 || shown(el) < 0.9) continue
      const behind = light(colour(paint))
      return (Math.max(text, behind) + 0.05) / (Math.min(text, behind) + 0.05)
    }
  }
  const inPicture = (x, y) => document.elementsFromPoint(x, y).some((el) => art.contains(el) && el !== art && !el.closest('.tag') && paints(el))
  /** Checks that only make sense when the page knows where the picture and its labels belong. */
  function reviewPicture(found) {
    const box = art.getBoundingClientRect()
    let hits = 0
    for (let i = 0; i < 14; i++)
      for (let j = 0; j < 8; j++) if (inPicture(box.left + ((i + 0.5) / 14) * box.width, box.top + ((j + 0.5) / 8) * box.height)) hits++
    const filled = Math.round((hits / 112) * 100)
    if (filled < 24) found.add(`the picture fills only ${filled}% of its box; draw the main things much larger`)
    for (const word of document.querySelectorAll('#head h1 span')) {
      const at = word.getBoundingClientRect()
      if (inPicture(at.left + at.width / 2, at.top + at.height / 2)) {
        found.add('the picture runs behind the heading; keep it inside its box')
        break
      }
    }
    for (const { tag, part, at, seen, gone, met } of tags) {
      const text = tag.textContent.trim().slice(0, 40)
      // A part that came and went takes its label with it.
      if (seen < 0.35 || (gone && met)) continue
      const edge = tag.getBoundingClientRect()
      if (edge.left < 34 || edge.right > W - 34 || edge.top < 16)
        found.add(`the label "${text}" is too close to the edge of the screen; move it inwards`)
      if (!part) found.add(`the label "${text}" points at nothing; set data-for to a selector for the part it names`)
      else if (gone) found.add(`the label "${text}" points at something that is hidden`)
      else if (!at && !(part instanceof SVGGeometryElement && getComputedStyle(part).fill === 'none'))
        found.add(`the label "${text}" points at something that is covered by other shapes at the end; point it at a part that can be seen`)
      else {
        const a = tag.getBoundingClientRect(),
          b = part.getBoundingClientRect()
        const over = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
        if (over > 0.5 * a.width * a.height && b.width * b.height < 7 * a.width * a.height)
          found.add(`the label "${text}" covers the part it names; move it to empty space beside it`)
      }
    }
  }
  function review(duration) {
    drifting = false
    const found = new Set(problems)
    const times = [0.25, 0.5, 0.75].map((f) => duration * f).concat(Math.max(0, duration - 0.3))
    let blank = 0,
      previous = ''
    let still = 0
    for (const t of times) {
      seek(t)
      const words = texts(),
        at = `at ${t.toFixed(1)}s`
      const shapes = [...document.querySelectorAll('#stage *')].filter((el) => {
        const box = el.getBoundingClientRect()
        return box.width * box.height > 400 && box.right > 0 && box.left < W && box.bottom > 0 && box.top < H && shown(el) > 0.35
      })
      if (!words.length && shapes.length < 2) blank++
      for (const line of words) {
        const { words: text, box, size } = line
        if (box.left < -6 || box.top < -6 || box.right > W + 6 || box.bottom > H + 6)
          found.add(`the text "${text}" leaves the stage ${at}`)
        else if (box.bottom > H - CAPTIONS + 10)
          found.add(`the text "${text}" is in the caption area ${at}; keep the bottom ${CAPTIONS}px empty`)
        if (/₹\s*₹/.test(line.parent.textContent)) found.add(`"${text}" has the ₹ sign twice; write it once`)
        if (covered(line)) found.add(`the text "${text}" is hidden behind a shape ${at}; move one of them`)
        if (about && !line.block.closest('.tag, #head') && contrast(line) < 2.5)
          found.add(`the text "${text}" is hard to read on the colour behind it`)
        // A label's size is fixed by the page, so mid-way through growing in is not a fault.
        if (size < 22 && (t === times.at(-1) || !line.block.matches('.tag'))) found.add(`the text "${text}" is too small; use at least 34px`)
      }
      for (let i = 0; i < words.length; i++)
        for (let j = i + 1; j < words.length; j++) {
          const a = words[i].box,
            b = words[j].box
          if (words[i].block === words[j].block) continue
          const area =
            Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
            Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
          if (area > 0.2 * Math.min(a.width * a.height, b.width * b.height))
            found.add(`the texts "${words[i].words}" and "${words[j].words}" overlap ${at}`)
        }
      const picture =
        shapes
          .map((el) => {
            const b = el.getBoundingClientRect()
            return `${b.x | 0},${b.y | 0},${b.width | 0},${b.height | 0}`
          })
          .join() + words.map((w) => w.words).join()
      if (picture === previous) still++
      previous = picture
    }
    if (about) reviewPicture(found)
    if (blank) found.add(blank === times.length ? 'the scene is blank the whole time' : 'the scene is blank for part of the time')
    if (still === times.length - 1)
      found.add('nothing moves after the first quarter of the scene; spread the motion over the whole duration')
    drifting = true
    seek(0)
    return [...found].slice(0, 8)
  }

  // ---------- Talking to the page ----------
  const send = (message) => window.parent.postMessage({ code2video: true, ...message }, '*')
  window.addEventListener('error', (event) => {
    problems.add(`the animation code failed: ${event.message}`)
    // A syntax error stops scene() from ever being called, so answer here instead.
    send({ type: 'ready' })
  })
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent) return
    const { type, t, duration } = event.data ?? {}
    if (type === 'seek') seek(t)
    if (type === 'review') {
      let list
      try {
        list = review(duration)
      } catch (error) {
        list = [...problems, `the scene could not be played: ${error.message}`]
      }
      send({ type: 'reviewed', problems: list })
    }
  })
  /**
   * Runs the scene's code once the frame has a size. A sandboxed frame starts at 0 x 0 and gets its layout
   * a moment later; measuring before that makes a good scene look blank.
   */
  window.scene = (animate, options) => {
    about = options
    const begin = () => {
      if (!document.getElementById('stage')?.offsetWidth || !innerWidth) return setTimeout(begin, 20)
      try {
        if (about) dress()
        animate()
        if (about) {
          drifting = false
          seek(about.length)
          fence()
          aim()
          drifting = true
        }
        seek(0)
      } catch (error) {
        problems.add(`the animation code failed: ${error.message}`)
      }
      send({ type: 'ready' })
    }
    // Letters are measured below, so their fonts come first.
    Promise.allSettled([...document.fonts].map((font) => font.load())).then(begin)
  }
  Object.defineProperty(window, 'tl', { value: Object.freeze(tl) })
})()
