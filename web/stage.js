/**
 * Runs inside each scene's sandboxed frame: a small seekable timeline and Self Review.
 * It is a classic script because its text is copied into the frame, which has no network access.
 * The page owns the clock. It sends the time and this file draws that exact moment, so seeking,
 * reviewing and playing all show the same picture. Keep in step with src/stage-guide.ts.
 */
;(() => {
  const W = 1280,
    H = 720,
    CAPTIONS = 96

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
    for (const [it, props] of chains) {
      const values = {}
      for (const [prop, list] of Object.entries(props)) {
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
      write(it, values)
    }
    for (const c of counters) {
      const p = c.ease(Math.min(1, Math.max(0, (t - c.start) / c.duration)))
      c.el.textContent = `${c.prefix}${(c.from + (c.to - c.from) * p).toLocaleString('en-IN', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals })}${c.suffix}`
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
        found.push({ words: words.slice(0, 40), box, size: range.getClientRects()[0].height / 1.4, parent: node.parentElement })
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
  function review(duration) {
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
        else if (box.top + box.height / 2 > H - CAPTIONS)
          found.add(`the text "${text}" is in the caption area ${at}; keep the bottom ${CAPTIONS}px empty`)
        if (covered(line)) found.add(`the text "${text}" is hidden behind a shape ${at}; move one of them`)
        if (size < 22) found.add(`the text "${text}" is too small; use at least 34px`)
      }
      for (let i = 0; i < words.length; i++)
        for (let j = i + 1; j < words.length; j++) {
          const a = words[i].box,
            b = words[j].box
          if (words[i].parent === words[j].parent) continue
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
    if (blank) found.add(blank === times.length ? 'the scene is blank the whole time' : 'the scene is blank for part of the time')
    if (still === times.length - 1)
      found.add('nothing moves after the first quarter of the scene; spread the motion over the whole duration')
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
  window.scene = (animate) => {
    const begin = () => {
      if (!document.getElementById('stage')?.offsetWidth || !innerWidth) return setTimeout(begin, 20)
      try {
        animate()
        seek(0)
      } catch (error) {
        problems.add(`the animation code failed: ${error.message}`)
      }
      send({ type: 'ready' })
    }
    begin()
  }
  Object.defineProperty(window, 'tl', { value: Object.freeze(tl) })
})()
