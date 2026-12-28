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

  // ---------- Camera, flows, shape changes, reveals and bursts ----------
  const camera = [],
    morphs = new Map(),
    streams = [],
    wipes = new Map(),
    bursts = []
  const REST = { k: 1, x: 0, y: 0 }
  /** False while things are measured with the camera at rest. */
  let framing = true
  /** Where labels may go, inside the picture box, as fence() found it. */
  let room
  let view = REST
  const clamp = (value, low, high, otherwise = low) => Math.min(high, Math.max(low, Number.isFinite(Number(value)) ? Number(value) : otherwise))
  const svgNode = (name, attributes = {}) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name)
    for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value)
    return el
  }
  /** A new move on the timeline: when it starts and how long it takes. */
  function span(options, at, usual) {
    const start = when(at) + (options.delay ?? 0),
      duration = Math.max(0.05, Number(options.duration) || usual)
    lastStart = start
    end = Math.max(end, start + duration)
    return { start, duration }
  }
  const progress = (move, t) => Math.min(1, Math.max(0, (t - move.start) / move.duration))

  /** Points spread evenly along a path, in its own coordinates. */
  const POINTS = 96
  function sample(path) {
    const length = path.getTotalLength()
    const closed = /z\s*$/i.test(path.getAttribute('d') ?? '') || distance(path.getPointAtLength(0), path.getPointAtLength(length)) < 2
    const points = Array.from({ length: POINTS }, (_, i) => {
      const { x, y } = path.getPointAtLength((length * i) / (closed ? POINTS : POINTS - 1))
      return { x, y }
    })
    return { points, closed }
  }
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  /** The same outline, started and turned so that no point has far to travel. */
  function align(from, to) {
    const cost = (list) => from.points.reduce((sum, p, i) => sum + distance(p, list[i]) ** 2, 0)
    const ways = [to.points, [...to.points].reverse()]
    let best = ways[0],
      least = cost(best)
    for (const way of ways)
      for (let shift = 0; shift < (from.closed && to.closed ? POINTS : 1); shift++) {
        const list = shift ? way.slice(shift).concat(way.slice(0, shift)) : way
        const total = cost(list)
        if (total < least) [best, least] = [list, total]
      }
    return best
  }
  const outline = (points, closed) => `M${points.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}${closed ? 'Z' : ''}`
  const onePath = (el) => el?.localName === 'path' && (el.getAttribute('d')?.match(/m/gi)?.length ?? 0) === 1

  /** How much of a reveal has happened to an element, or to what holds it. */
  function revealed(el) {
    let least = 1
    for (let node = el; node && node !== art; node = node.parentElement) if (node.dataset?.wiped) least = Math.min(least, Number(node.dataset.wiped))
    return least
  }
  function wipeClip(el, from, p) {
    const box = el instanceof SVGElement ? ' fill-box' : ''
    if (from === 'centre') return `circle(calc(${(p * 75).toFixed(2)}% + ${(p * 24).toFixed(1)}px) at 50% 50%)${box}`
    // A margin of 24px keeps strokes and soft shadows whole, and lets a flat line show at all.
    const sides = ['top', 'right', 'bottom', 'left']
    const hidden = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[from]
    return `inset(${sides.map((side) => (side === hidden ? `calc((100% + 48px) * ${(1 - p).toFixed(4)} - 24px)` : '-24px')).join(' ')})${box}`
  }

  /** The drawings that the camera looks at: each svg that sits directly in the picture box. */
  const scenery = () => (art ? [...art.querySelectorAll(':scope > svg')] : [])
  /** Where something is in the picture box, measured with the camera at rest. */
  function measure(el) {
    const box = el.getBoundingClientRect(),
      origin = art.getBoundingClientRect()
    return { x: box.left - origin.left + box.width / 2, y: box.top - origin.top + box.height / 2, w: box.width, h: box.height }
  }
  const boxSize = () => [art.clientWidth, art.clientHeight]
  /** Targets given as selectors are measured once, as they will be when the move is over. */
  function frameUp() {
    // Put back as they were: the review and the first measuring both call this with the camera at rest.
    const was = [drifting, framing]
    drifting = framing = false
    for (const move of camera) {
      const [w, h] = boxSize()
      let point = move.point
      if (move.el) {
        pose(move.start + move.duration)
        point = measure(move.el)
      }
      if (!point) {
        move.to = REST
        continue
      }
      const fit = point.w ? clamp(Math.min((0.7 * w) / point.w, (0.7 * h) / Math.max(1, point.h)), 1.2, 3) : 2
      const k = clamp(move.zoom, 1, 4, fit)
      // The picture always fills its box, so the view stops at the edges.
      move.to = { k, x: clamp(w / 2 - k * point.x, w - k * w, 0), y: clamp(h / 2 - k * point.y, h - k * h, 0) }
    }
    for (const burst of bursts) {
      pose(burst.start)
      const point = burst.el ? measure(burst.el) : burst.point
      const svg = burst.group.ownerSVGElement,
        origin = art.getBoundingClientRect(),
        matrix = svg.getScreenCTM()?.inverse()
      const spot = matrix ? new DOMPoint(origin.left + point.x, origin.top + point.y).matrixTransform(matrix) : point
      burst.group.setAttribute('transform', `translate(${spot.x} ${spot.y})`)
    }
    ;[drifting, framing] = was
  }
  /** The view at a moment: each move starts from wherever the ones before it have got to. */
  function viewAt(t, count = camera.length) {
    for (let i = count - 1; i >= 0; i--) {
      const move = camera[i]
      if (move.start > t) continue
      const from = viewAt(t, i),
        p = move.ease(progress(move, t))
      return { k: mix(from.k, move.to.k, p), x: mix(from.x, move.to.x, p), y: mix(from.y, move.to.y, p) }
    }
    return REST
  }
  /**
   * The camera moves and enlarges the drawing only. Labels and large numbers keep their size: each is carried to
   * where its spot in the picture went, held inside the box, and its line still runs to the part.
   */
  function look(t) {
    if (!camera.length || !art) return
    view = framing ? viewAt(t) : REST
    const close = view.k > 1.001
    const [w, h] = boxSize()
    // A side panel cuts at its own edges. The other layouts have the whole width of the screen, and the wide one
    // also the ground that runs on under the captions.
    const panel = document.getElementById('panel')
    const [left, right] = about.column ? [0, w] : [-panel.offsetLeft, W - panel.offsetLeft]
    const floor = document.body.matches('.l-top, .l-low') ? h : H - panel.offsetTop
    for (const svg of scenery()) {
      svg.style.transformOrigin = '0 0'
      svg.style.translate = close ? `${view.x}px ${view.y}px` : ''
      svg.style.scale = close ? String(view.k) : ''
      const inset = [-view.y, view.x + w * view.k - right, view.y + h * view.k - floor, left - view.x].map((v) => `${(v / view.k).toFixed(2)}px`)
      svg.style.clipPath = close ? `inset(${inset.join(' ')})` : ''
    }
    const placed = []
    for (const tag of art.querySelectorAll('.tag, .figure')) {
      if (tag.style.translate) tag.style.translate = ''
      if (!close || !room) continue
      const [width, height] = [tag.offsetWidth, tag.offsetHeight]
      const cx = tag.offsetLeft + width / 2,
        cy = tag.offsetTop + height / 2
      const x = clamp(view.x + view.k * cx, room.left + width / 2, room.right - width / 2)
      let y = clamp(view.y + view.k * cy, room.top + height / 2, room.bottom - height / 2)
      // Labels held at the edge can meet, so a later one moves below the earlier one, or above when there is no room.
      for (const other of placed) {
        if (Math.abs(x - other.x) >= (width + other.width) / 2 || Math.abs(y - other.y) >= (height + other.height) / 2) continue
        const clear = (height + other.height) / 2 + 8
        y = other.y + clear <= room.bottom - height / 2 ? other.y + clear : other.y - clear
      }
      placed.push({ x, y, width, height })
      tag.style.translate = `${(x - cx).toFixed(1)}px ${(y - cy).toFixed(1)}px`
    }
  }
  /** Shape changes, streams, reveals and bursts at a moment. */
  function effects(t) {
    for (const [el, list] of wipes) {
      const move = list.findLast((x) => x.start <= t) ?? list[0]
      const p = move.ease(progress(move, t))
      el.style.clipPath = p >= 0.999 ? move.clip : wipeClip(el, move.from, Math.max(0, p))
      el.dataset.wiped = Math.min(1, Math.max(0, p)).toFixed(3)
    }
    for (const { group, line, length, loop, dots, start, speed, spread } of streams) {
      group.style.opacity = Math.min(1, Math.max(0, (t - start) / 0.4))
      dots.forEach((dot, i) => {
        const s = (((((t - start) * speed) / length + i / dots.length) % 1) + 1) % 1
        const point = line.getPointAtLength(s * length),
          next = line.getPointAtLength(Math.min(length, s * length + 1)),
          back = line.getPointAtLength(Math.max(0, s * length - 1))
        const dx = next.x - back.x,
          dy = next.y - back.y,
          size = Math.hypot(dx, dy) || 1,
          side = (((i * 0.618) % 1) - 0.5) * spread
        dot.setAttribute('cx', (point.x - (dy / size) * side).toFixed(1))
        dot.setAttribute('cy', (point.y + (dx / size) * side).toFixed(1))
        // Particles come in at one end of an open path and leave at the other.
        dot.style.opacity = loop ? 1 : Math.min(1, (s * length) / 30, ((1 - s) * length) / 30).toFixed(2)
      })
    }
    for (const { group, start, duration, radius } of bursts) {
      const p = progress({ start, duration }, t),
        far = 1 - (1 - p) ** 3
      group.style.display = t < start || p >= 1 ? 'none' : ''
      group.style.opacity = 1 - p * p
      for (const ray of group.children) {
        ray.setAttribute('x1', (radius * (0.25 + 0.75 * far)).toFixed(1))
        ray.setAttribute('x2', (radius * (0.55 + 0.45 * far)).toFixed(1))
      }
    }
  }
  /** Shapes change first, because tl.along reads its path as it is now. */
  function reshape(t) {
    for (const [el, list] of morphs) {
      const move = list.findLast((x) => x.start <= t)
      const p = move ? move.ease(progress(move, t)) : 0
      el.setAttribute(
        'd',
        !move || p <= 0
          ? (move ?? list[0]).before
          : p >= 1
            ? move.after
            : outline(
                move.a.map((point, i) => ({ x: mix(point.x, move.b[i].x, p), y: mix(point.y, move.b[i].y, p) })),
                move.closed,
              ),
      )
    }
  }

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
      const found = targets(selector)
      if (found.length > 1) problems.add(`tl.count("${selector}") makes ${found.length} numbers show the same value, so it does not match the narration; give each number its own class and tl.count`)
      for (const el of found)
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
    camera(target, options = {}, at) {
      const move = { ...span(options, at, 1.4), ease: ease(options.ease ?? 'power2.inOut'), zoom: options.zoom }
      if (!scenery().length) problems.add('tl.camera needs the picture to be one <svg> at the start of the html')
      else if (target !== 'all') {
        if (typeof target?.x === 'number') move.point = { x: target.x, y: target.y }
        else move.el = targets(target)[0]
      }
      camera.push(move)
      camera.sort((a, b) => a.start - b.start)
      return tl
    },
    stream(path, options = {}, at) {
      const start = when(at)
      lastStart = start
      end = Math.max(end, start)
      for (const line of targets(path)) {
        const length = line.getTotalLength?.() ?? 0
        if (!(line instanceof SVGGeometryElement) || !length) {
          problems.add(`tl.stream needs an SVG path, but "${path}" is not one`)
          continue
        }
        // Beside the path, so the particles share its place, its layer and the camera.
        const group = svgNode('g', { 'pointer-events': 'none' })
        if (line.hasAttribute('transform')) group.setAttribute('transform', line.getAttribute('transform'))
        const size = clamp(options.size, 2, 24, 7)
        const dots = Array.from({ length: Math.round(clamp(options.count, 1, 60, 14)) }, (_, i) => {
          const dot = svgNode('circle', { r: (size * (0.75 + 0.25 * ((i * 0.381) % 1))).toFixed(1) })
          dot.style.fill = options.colour ?? options.color ?? 'var(--accent)'
          group.append(dot)
          return dot
        })
        line.after(group)
        const loop = distance(line.getPointAtLength(0), line.getPointAtLength(length)) < 2
        streams.push({ group, line, length, loop, dots, start, speed: clamp(options.speed, 10, 800, 140), spread: clamp(options.spread, 0, 90, 0) })
      }
      return tl
    },
    morph(path, to, options = {}, at) {
      const [el] = targets(path)
      const time = span(options, at, 1.2)
      if (!el) return tl
      const given = typeof to === 'string' && /^\s*m[\s\d.-]/i.test(to)
      let other = given ? svgNode('path', { d: to }) : targets(to)[0]
      if (!onePath(el) || !onePath(other)) {
        problems.add('tl.morph needs two <path> elements, or a path and a d, each with one outline')
        return tl
      }
      if (given) el.after(other)
      const list = morphs.get(el) ?? []
      const last = list.at(-1)
      const before = last?.after ?? el.getAttribute('d')
      const now = el.getAttribute('d')
      el.setAttribute('d', before)
      const from = sample(el)
      el.setAttribute('d', now)
      const goal = sample(other)
      // A target drawn elsewhere, or moved by its group, is brought into the coordinates of the first path.
      const mine = el.getScreenCTM(),
        theirs = !given && other.getScreenCTM()
      let moved = false
      if (mine && theirs) {
        const matrix = mine.inverse().multiply(theirs)
        moved = !matrix.isIdentity
        if (moved) goal.points = goal.points.map((p) => new DOMPoint(p.x, p.y).matrixTransform(matrix))
      }
      const b = align(from, goal)
      const after = moved ? outline(b, goal.closed) : other.getAttribute('d')
      // A path that only gives the shape is not part of the picture.
      if (given) other.remove()
      else if (other !== el) other.style.visibility = 'hidden'
      list.push({ ...time, ease: ease(options.ease ?? 'power2.inOut'), a: from.points, b, closed: from.closed && goal.closed, before, after })
      list.sort((a, b) => a.start - b.start)
      morphs.set(el, list)
      return tl
    },
    wipe(selector, options = {}, at) {
      const time = span(options, at, 1)
      const from = ['left', 'right', 'top', 'bottom', 'centre'].includes(options.from) ? options.from : options.from === 'center' ? 'centre' : 'left'
      for (const el of targets(selector)) {
        const list = wipes.get(el) ?? []
        list.push({ ...time, ease: ease(options.ease ?? 'power2.inOut'), from, clip: list[0]?.clip ?? el.style.clipPath })
        list.sort((a, b) => a.start - b.start)
        wipes.set(el, list)
      }
      return tl
    },
    burst(target, options = {}, at) {
      const time = span(options, at, 0.7)
      const [svg] = scenery()
      const where = typeof target?.x === 'number' ? { point: { x: target.x, y: target.y } } : { el: targets(target)[0] }
      if (!svg || (!where.point && !where.el)) return tl
      const group = svgNode('g', { 'pointer-events': 'none' })
      const count = Math.round(clamp(options.count, 4, 32, 12))
      for (let i = 0; i < count; i++) {
        const ray = svgNode('line', { 'stroke-width': 6, 'stroke-linecap': 'round', transform: `rotate(${(360 * i) / count})` })
        ray.style.stroke = options.colour ?? options.color ?? 'var(--pop)'
        group.append(ray)
      }
      group.style.display = 'none'
      svg.append(group)
      bursts.push({ ...time, ...where, group, radius: clamp(options.size, 20, 240, 70) })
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
  /** Puts every element where it is at a moment. */
  function pose(t) {
    reshape(t)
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
    effects(t)
    for (const c of counters) {
      const p = c.ease(Math.min(1, Math.max(0, (t - c.start) / c.duration)))
      c.el.textContent = `${c.prefix}${(c.from + (c.to - c.from) * p).toLocaleString('en-IN', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals })}${c.suffix}`
    }
  }
  function seek(t) {
    if (!chains) {
      settle()
      if (art) frameUp()
    }
    pose(t)
    if (about) {
      look(t)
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
    room = { left: left - box.left, right: right - box.left, top: 24, bottom: box.height - 24 }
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
    if (shown(part) < 0.3 || revealed(part) < 0.6) return true
    const box = part.getBoundingClientRect(),
      panel = document.getElementById('panel').getBoundingClientRect()
    return [panel, { left: 0, top: 0, right: W, bottom: H }].some(
      (area) => box.right < area.left || box.left > area.right || box.bottom < area.top || box.top > area.bottom,
    )
  }
  function outside(x, y) {
    const panel = document.getElementById('panel').getBoundingClientRect()
    return x < Math.max(0, panel.left) || x > Math.min(W, panel.right) || y < Math.max(0, panel.top) || y > Math.min(H - CAPTIONS, panel.bottom)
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
      line.style.opacity = alpha
      const box = tag.getBoundingClientRect()
      const target = at && part.getBoundingClientRect()
      const [x, y] = at
        ? [target.left + target.width * at[0], target.top + target.height * at[1]]
        : spot(part, box.left + box.width / 2, box.top + box.height / 2)
      const sx = between(x, box.left + 14, box.right - 14),
        sy = between(y, box.top, box.bottom)
      // The camera can leave a part half in view with its spot outside the picture.
      if (view.k > 1.001 && outside(x, y)) {
        entry.gone = true
        tag.style.visibility = 'hidden'
        line.style.opacity = 0
        continue
      }
      const near = Math.hypot(x - sx, y - sy) < 26
      line.style.display = near ? 'none' : ''
      for (const path of line.querySelectorAll('path')) path.setAttribute('d', `M${sx} ${sy}L${x} ${y}`)
      line.lastChild.setAttribute('cx', x)
      line.lastChild.setAttribute('cy', y)
    }
  }

  // ---------- Self Review ----------
  /** The numbers in a text, without commas and in the digits 0 to 9. A digit inside a name, such as CO2, is not one. */
  function numbersIn(text) {
    const plain = text.replace(/\p{Nd}/gu, (d) => {
      let zero = d.codePointAt(0)
      while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && d.codePointAt(0) - zero < 9) zero--
      return d < ':' ? d : String(d.codePointAt(0) - zero)
    })
    return (plain.match(/(?<![\p{L}\p{M}\d.])\d[\d,]*(?:\.\d+)?/gu) ?? []).map((n) => String(Number(n.replaceAll(',', ''))))
  }
  /**
   * The large numbers of the picture against the narration, at the end of the scene. A wrong one teaches something false.
   * Other text is left alone: a clock face or a calendar has numbers that nobody says.
   */
  function reviewNumbers(found, said) {
    const known = new Set(numbersIn(said))
    const figures = [...new Set([...counters.map(({ el }) => el), ...document.querySelectorAll('#stage .figure')])].filter((el) => shown(el) > 0.35)
    for (const el of new Set(counters.map((c) => c.el)))
      if (new Set(counters.filter((c) => c.el === el).map(({ to, prefix, suffix }) => `${prefix}${to}${suffix}`)).size > 1)
        found.add(`two tl.count calls change the same number, so it does not match the narration; give each number its own class`)
    for (const el of figures) {
      const text = el.textContent.trim()
      for (const n of numbersIn(text))
        if (!known.has(n)) found.add(`the number "${text.slice(0, 30)}" does not match the narration; show only numbers that it says, and let them finish counting`)
    }
  }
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
        return box.width * box.height > 400 && box.right > 0 && box.left < W && box.bottom > 0 && box.top < H && shown(el) > 0.35 && revealed(el) > 0.1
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
            // A reveal changes no box, so it is counted by how far it has come.
            return `${b.x | 0},${b.y | 0},${b.width | 0},${b.height | 0},${el.dataset.wiped ?? ''}`
          })
          .join() + words.map((w) => w.words).join()
      if (picture === previous) still++
      previous = picture
    }
    if (about) reviewPicture(found)
    if (typeof about?.said === 'string') {
      seek(duration)
      reviewNumbers(found, about.said)
    }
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
          drifting = framing = false
          seek(about.length)
          fence()
          aim()
          drifting = framing = true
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
