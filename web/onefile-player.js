/*
 * The player inside a saved film. onefile.js puts this text into the file, after momentAt, captionAt, TURN, TURNS,
 * secondLine and pictureTime, and for a film with a presenter after STUDIO, poseOf, drawAvatar and drawStudio. It runs from file://, so it imports and fetches nothing. Scenes run in sandboxed frames,
 * as on the site, because an AI wrote their code. The camera that moves with an expressive voice (feel.js) is left out.
 */
const $ = (id) => document.getElementById(id)
const data = JSON.parse($('data').textContent)
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const audio = new Audio()

/** The version on the screen: its data, its scenes with their frames and start, its length and its voice. */
let video
/** The place in the film. While it plays, the voice says where that is. */
let at = 0
/** A moment shown while the film waits to be played, because a scene starts out nearly empty. */
let poster

const element = (tag, props, ...children) => {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}
const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// ---------- A presenter ----------

// The studio is a 16:9 stage of its own, so that it keeps its shape in full screen too.
if (data.presenter) {
  const stage = element('div', { id: 'stage' }),
    box = element('div', { id: 'picture' }, $('frames')),
    canvas = element('canvas', { id: 'presenter' })
  canvas.setAttribute('aria-hidden', 'true')
  stage.append(box, canvas, $('caption'))
  $('screen').prepend(stage)
}
let studio

/** The studio and the presenter at `t`. A picture that waits to be played is not being spoken, so its mouth is closed. */
function present(t) {
  const canvas = $('presenter')
  const width = Math.round(canvas.clientWidth * devicePixelRatio),
    height = Math.round((width * 9) / 16)
  if (!width) return
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
  if (studio?.width !== width || studio.look !== video.look) {
    studio = Object.assign(element('canvas', { width, height }), { look: video.look })
    const paint = studio.getContext('2d')
    paint.scale(width / 1280, height / 720)
    drawStudio(paint, video.look)
  }
  const pen = canvas.getContext('2d')
  pen.setTransform(1, 0, 0, 1, 0, 0)
  pen.clearRect(0, 0, width, height)
  pen.drawImage(studio, 0, 0)
  pen.scale(width / 1280, height / 720)
  drawAvatar(pen, data.presenter, poseOf(poster === undefined ? video.mouth : undefined, t, { still: calm.matches }), STUDIO.avatar)
}

// ---------- Fonts ----------

const face = (family, [file, range]) =>
  `@font-face{font-family:${family};src:url(data:font/woff2;base64,${data.fonts[file]}) format('woff2');font-weight:100 800;unicode-range:${range}}`
// One family for each language on this page, because their ranges share joiners and punctuation.
document.head.append(element('style', {}, data.versions.map((v) => v.fonts.map((font) => face(`Anek-${v.lang}`, font)).join('')).join('')))
const family = (version) => `Anek-${version.lang}, system-ui, sans-serif`

// ---------- Scene frames ----------

/** A frame for one scene, hidden until it is its turn. `ready` settles when it has drawn, or after a while. */
function open(version, index) {
  const frame = element('iframe', { title: 'Video scene', tabIndex: -1 })
  frame.setAttribute('sandbox', 'allow-scripts')
  const fonts = version.fonts.map((font) => face('Anek', font)).join('')
  const ready = new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      removeEventListener('message', hear)
      resolve()
    }
    const hear = (event) => {
      if (event.source === frame.contentWindow && event.data?.code2video && event.data.type === 'ready') done()
    }
    const timer = setTimeout(done, 8000)
    addEventListener('message', hear)
  })
  // Functions as replacements, so that a "$" in the text stays a "$".
  frame.srcdoc = version.docs[index].replace(data.slots.fonts, () => fonts).replace(data.slots.stage, () => data.stage)
  $('frames').append(frame)
  return { frame, ready }
}
const ask = (frame, t) => frame.contentWindow?.postMessage({ type: 'seek', t }, '*')

// ---------- Drawing ----------

const playing = () => !audio.paused
const now = () => (playing() ? audio.currentTime : at)

function draw() {
  if (!video) return
  const t = Math.min(poster ?? now(), video.length - 0.01)
  const turn = calm.matches ? 0 : TURN
  const { index, local, before, part } = momentAt(video.scenes, t, turn)
  const scene = video.scenes[index]
  const last = poster === undefined && before !== undefined ? video.scenes[before] : undefined
  for (const s of video.scenes) {
    s.frame.classList.toggle('on', s === scene || s === last)
    s.frame.style.zIndex = s === scene ? 1 : 0
    s.frame.style.clipPath = s.frame.style.opacity = ''
    s.clip.firstChild.style.transform = `scaleX(${Math.min(1, Math.max(0, (t - s.start) / s.length))})`
    s.clip.ariaCurrent = s === scene ? 'step' : null
  }
  if (last) {
    ask(last.frame, last.pictureLength)
    Object.assign(scene.frame.style, (TURNS[video.style] ?? TURNS.glow)(part))
  }
  ask(scene.frame, pictureTime(scene, local))
  caption(index, scene, local)
  $('time').value = `${clock(t)} / ${clock(video.length)}`
  if (data.presenter) present(t)
}

function caption(index, scene, local) {
  const line = captionAt(scene.lines, local)
  const other = data.versions.find((v) => v.lang === $('pick').value && v.lang !== video.lang)
  const under = other && secondLine(scene.narration, scene.lines.flat(), other.scenes[index].narration, local)
  const key = line ? `${video.lang}|${index}|${line.words.join(' ')}|${line.said}|${under ?? ''}` : ''
  if ($('caption').dataset.key === key) return
  $('caption').dataset.key = key
  $('caption').replaceChildren(
    ...(line
      ? [
          element('span', { lang: video.lang }, ...line.words.flatMap((word, i) => [i ? ' ' : '', i === line.said ? element('b', { textContent: word }) : word])),
          ...(under ? [element('small', { lang: other.lang }, element('span', { textContent: under }))] : []),
        ]
      : []),
  )
  $('caption').style.fontFamily = family(video)
  const small = $('caption').querySelector('small')
  if (small) small.style.fontFamily = family(other)
}

// ---------- Playing ----------

function seek(t) {
  at = Math.min(Math.max(0, t), video.length - 0.01)
  poster = undefined
  audio.currentTime = at
  draw()
}
function pause() {
  if (playing()) at = audio.currentTime
  audio.pause()
}
async function play() {
  if (!video) return
  if (at >= video.length - 0.1) at = 0
  poster = undefined
  if (Math.abs(audio.currentTime - at) > 0.05) audio.currentTime = at
  try {
    await audio.play()
  } catch (error) {
    if (error.name !== 'AbortError') console.warn(error)
  }
}
const toggle = () => (playing() ? pause() : play())

let ticking = false
function tick() {
  ticking = playing()
  if (!ticking) return
  at = audio.currentTime
  draw()
  requestAnimationFrame(tick)
}
audio.addEventListener('play', () => {
  $('big').hidden = true
  $('strip').classList.add('playing')
  $('play').ariaLabel = 'Pause'
  if (!ticking) tick()
})
audio.addEventListener('pause', () => {
  $('strip').classList.remove('playing')
  $('play').ariaLabel = 'Play'
})
// A hidden page draws nothing, but its voice goes on and may be paused by a key or a headset. The place is kept here then.
audio.addEventListener('timeupdate', () => {
  if (playing()) at = audio.currentTime
})
audio.addEventListener('seeked', draw)
audio.addEventListener('ended', () => {
  at = video.length
  $('big').hidden = false
  draw()
})

// ---------- Languages ----------

let asked = 0
/** Puts a language on the screen, in the same scene and at the same part of it. */
async function show(version) {
  const mine = ++asked
  for (const button of $('languages').children) button.ariaBusy = String(button.lang === version.lang && version.lang !== video?.lang)
  if (version.lang === video?.lang) return
  // The new frames load behind the picture, which goes on meanwhile. Only they and the ones on the screen exist.
  const frames = version.scenes.map((_, i) => open(version, i))
  await Promise.all(frames.map(({ ready }) => ready))
  if (mine !== asked) {
    for (const { frame } of frames) frame.remove()
    return
  }
  const goes = !!video && playing()
  let place
  if (video) {
    const { index, local } = momentAt(video.scenes, Math.min(poster ?? now(), video.length - 0.01), TURN)
    place = { index, part: local / video.scenes[index].length }
    pause()
    for (const scene of video.scenes) scene.frame.remove()
    URL.revokeObjectURL(video.url)
  }
  let length = 0
  const scenes = version.scenes.map((scene, i) => {
    const start = length
    length += scene.length
    const clip = element('button', { type: 'button', className: 'clip', ariaLabel: `Go to scene ${i + 1} of ${version.scenes.length}` }, element('i', {}))
    clip.style.flex = String(scene.length)
    clip.onclick = () => seek(start + 0.01)
    return { ...scene, start, clip, frame: frames[i].frame }
  })
  video = { ...version, scenes, length, url: URL.createObjectURL(new Blob([bytes(version.audio)], { type: version.type })) }
  $('clips').replaceChildren(...scenes.map(({ clip }) => clip))
  $('title').textContent = document.title = version.title
  $('title').lang = version.lang
  $('title').style.fontFamily = family(version)
  // The voice goes on from the start of the line at the same point.
  const scene = scenes[place?.index ?? 0]
  const same = place ? place.part * scene.length : 0
  const line = scene.lines.findLast((words) => words[0].start <= same)
  at = place ? scene.start + Math.max(0.01, line?.[0].start ?? 0) : 0
  poster = goes ? undefined : Math.max(at, scene.start + Math.min(2.5, scene.length - 0.2))
  audio.src = video.url
  audio.currentTime = at
  for (const button of $('languages').children) {
    button.ariaPressed = String(button.lang === version.lang)
    button.ariaBusy = 'false'
  }
  $('wait').hidden = true
  $('play').disabled = false
  $('big').hidden = goes
  draw()
  if (goes) await play()
}

// ---------- The page ----------

if (data.versions.length > 1) {
  $('languages').hidden = $('second').hidden = false
  $('languages').append(
    ...data.versions.map((version) => {
      const button = element('button', { type: 'button', lang: version.lang, textContent: version.own, ariaPressed: 'false', onclick: () => show(version) })
      button.style.fontFamily = family(version)
      return button
    }),
  )
  $('pick').append(element('option', { value: '', textContent: 'None' }), ...data.versions.map((v) => element('option', { value: v.lang, lang: v.lang, textContent: v.own })))
  const { second } = data.versions[0]
  $('pick').value = data.versions.some((v) => v.lang === second) ? second : ''
  $('pick').onchange = draw
}

$('play').onclick = $('big').onclick = toggle
// A button pressed with a pointer lets the focus go, so that Space still plays and pauses. A keyboard keeps it.
addEventListener('click', (event) => {
  if (event.detail > 0) event.target.closest('button')?.blur()
})
$('screen').addEventListener('click', (event) => {
  if (!event.target.closest('button') && video) toggle()
})
addEventListener('keydown', (event) => {
  if (!video || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('select')) return
  if (event.key === ' ') {
    // A button that has the focus answers Space by itself.
    if (event.target.closest?.('button, a')) return
    event.preventDefault()
    toggle()
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    seek(now() + (event.key === 'ArrowLeft' ? -5 : 5))
  }
})

const screen = $('screen')
const enter = screen.requestFullscreen ?? screen.webkitRequestFullscreen
if (enter) {
  $('full').hidden = false
  $('full').onclick = () => {
    if (document.fullscreenElement ?? document.webkitFullscreenElement) (document.exitFullscreen ?? document.webkitExitFullscreen).call(document)
    // A browser may refuse, for example inside another page. Then the picture stays as it is.
    else enter.call(screen)?.catch(() => {})
  }
}

/** The frames are 1280 wide and scaled to the picture. In full screen the picture is in the middle. */
function fit() {
  const { clientWidth: width, clientHeight: height } = $('picture') ?? screen
  const size = Math.min(width / 1280, height / 720)
  $('frames').style.transform = `translate(${(width - 1280 * size) / 2}px, ${(height - 720 * size) / 2}px) scale(${size})`
}
new ResizeObserver(() => {
  fit()
  // A canvas that changes size is painted again, also while the film waits.
  if (data.presenter) draw()
}).observe($('picture') ?? screen)
fit()
show(data.versions[0])
