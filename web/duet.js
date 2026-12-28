import { AVATARS, drawAvatar, mouthTrack, poseOf } from './avatar.js'
import { addressOf, carryOver, changed, introduce, mixDuet, momentOf, planDuet, readChoice, scenesOf, sideTrack, swapped, wav } from './duet-plan.js'
import { TURN, TURNS, momentAt, studioLook } from './frame.js'
import { LANGUAGES, codeOf, fontCss } from './languages.js'
import { patience } from './patience.js'
import { sceneDocument } from './scene.js'
import { variantOf } from './versions.js'

/** The page of "Two voices". It uses recordings that are already on the site, so it never asks the server to make anything. */

const $ = (id) => document.getElementById(id)
const each = (selector) => [...document.querySelectorAll(selector)]
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const narrow = matchMedia('(max-width: 700px)')
const RATE = 22050
const main = document.querySelector('main')

/** Where everything stands. A phone gets a larger picture, and its captions go under the stage. */
const STAGES = {
  wide: { width: 1280, height: 720, desk: 534, picture: [240, 28, 800, 450], people: [[-26, 232, 312], [994, 232, 312]], signs: [[22, 116, 200, 92], [1058, 116, 200, 92]] },
  tall: { width: 800, height: 790, desk: 694, picture: [18, 18, 764, 430], people: [[30, 410, 284], [486, 410, 284]], signs: [[24, 710, 340, 64], [436, 710, 340, 64]] },
}
const stage = () => (narrow.matches ? STAGES.tall : STAGES.wide)

// ---------- Files ----------

/** What `make` answered for a key. A failure is forgotten, so it is tried again. The oldest go when there are more than `most`. */
function kept(make, most) {
  const store = new Map()
  return (...keys) => {
    const key = keys.join(' ')
    const old = store.get(key)
    store.delete(key)
    const made = old ?? make(...keys)
    store.set(key, made)
    if (!old) made.catch(() => store.get(key) === made && store.delete(key))
    if (store.size > most) store.delete(store.keys().next().value)
    return made
  }
}
async function get(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} did not load.`)
  return response
}
const file = kept(async (url) => (await get(url)).json(), 30)
const stageScript = kept(async () => (await get('/stage.js')).text(), 1)
const loadFont = async (name) => (await get(`/fonts/${name}.woff2`)).blob()
const nameOf = (film, lang) => `/samples/${film}${lang === 'en' ? '' : `.${lang}`}`

/** One film in one language: its words, its samples and what the mouth does. */
const voice = kept(async (film, lang) => {
  const [original, words, sound] = await Promise.all([file(`${nameOf(film, 'en')}.json`), file(`${nameOf(film, lang)}.json`), get(`${nameOf(film, lang)}.mp3`).then((r) => r.arrayBuffer())])
  const heard = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(sound)
  const samples = heard.getChannelData(0)
  return { lang, ...(lang === 'en' ? original : variantOf(original, words)), samples, track: mouthTrack(samples, RATE) }
}, 5)

// ---------- The picture ----------

function ready(frame) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      rest()
      removeEventListener('message', hear)
    }
    const hear = ({ source, data }) => {
      if (source !== frame.contentWindow || !data?.code2video || data.type !== 'ready') return
      stop()
      resolve()
    }
    const rest = patience(20_000, () => {
      stop()
      reject(new Error('A scene did not answer.'))
    })
    addEventListener('message', hear)
  })
}

/** The scenes on the page, with the labels of one language. Only the set that is shown stays, so the page keeps few frames. */
async function openFrames({ board, symbols, scenes, lang }, key) {
  const old = each('#frames iframe').filter((frame) => frame.dataset.set === key)
  if (old.length === scenes.length && old.every((frame) => frame.dataset.ready)) return old
  for (const frame of old) frame.remove()
  const [script, fonts] = await Promise.all([stageScript(), fontCss(codeOf(lang), loadFont)])
  const frames = scenes.map(({ code, length, pictureLength = length }, index) => {
    const frame = document.createElement('iframe')
    // Scripts only: the frame gets its own empty origin, so it cannot read this page or its storage.
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.tabIndex = -1
    frame.title = board.scenes[index].heading
    frame.dataset.set = key
    frame.srcdoc = sceneDocument(code, board.look, script, { scene: board.scenes[index], language: board.language, symbols, fonts, length: pictureLength, index })
    return frame
  })
  const answers = frames.map(ready)
  $('frames').append(...frames)
  try {
    await Promise.all(answers)
  } catch (error) {
    for (const frame of frames) frame.remove()
    throw error
  }
  for (const frame of frames) frame.dataset.ready = 'yes'
  return frames
}

const numbers = (hex) => [0, 1, 2].map((i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16))
const blend = (a, b, k) => `rgb(${numbers(a).map((n, i) => Math.round(n + (numbers(b)[i] - n) * k)).join(' ')})`

/** The room for two, in the colours of the film: a wall with an arch behind each presenter, a garland between them and one long desk. */
function drawRoom(pen, look, { width, height, desk, people }) {
  const { bg, ink, soft, accent, pop } = look
  const fade = (from, to, ...colours) => {
    const g = pen.createLinearGradient(0, from, 0, to)
    colours.forEach((colour, i) => g.addColorStop(i / (colours.length - 1), colour))
    return g
  }
  const shape = (draw, fill, edge, line = 3) => {
    pen.beginPath()
    draw()
    if (fill) pen.fillStyle = fill
    if (fill) pen.fill()
    if (edge) Object.assign(pen, { strokeStyle: edge, lineWidth: line })
    if (edge) pen.stroke()
  }
  pen.fillStyle = fade(0, desk, blend(bg, soft, 0.3), blend(bg, soft, 0.62))
  pen.fillRect(0, 0, width, desk)
  for (const [x, y, size] of people) {
    const middle = x + size / 2
    const arch = (r) => () => {
      pen.moveTo(middle - r, desk)
      pen.lineTo(middle - r, y + r * 0.72)
      pen.arc(middle, y + r * 0.72, r, Math.PI, 0)
      pen.lineTo(middle + r, desk)
    }
    shape(arch(size * 0.32), blend(soft, bg, 0.12))
    shape(arch(size * 0.35), undefined, blend(soft, accent, 0.55), 4)
  }
  // The garland hangs from one side to the other, because the two tell one story.
  const sag = (x) => 14 + 96 * (1 - (2 * x / width - 1) ** 2)
  pen.globalAlpha = 0.5
  shape(() => {
    for (let x = 0; x <= width; x += 20) pen.lineTo(x, sag(x))
  }, undefined, ink, 2)
  const colours = [accent, pop, blend(soft, ink, 0.3)]
  for (let i = 0, x = 24; x < width; x += 38, i++) {
    const y = sag(x)
    pen.globalAlpha = 0.9
    shape(() => {
      pen.moveTo(x - 13, y)
      pen.quadraticCurveTo(x - 12, y + 24, x, y + 34)
      pen.quadraticCurveTo(x + 12, y + 24, x + 13, y)
    }, colours[i % 3])
  }
  pen.globalAlpha = 1
  pen.fillStyle = fade(desk, height, blend(soft, accent, 0.24), blend(soft, '#1a1220', 0.34))
  pen.fillRect(0, desk, width, height - desk)
  pen.fillStyle = 'rgba(20,12,24,0.16)'
  pen.fillRect(0, desk + 10, width, 5)
  pen.fillStyle = 'rgba(255,255,255,0.42)'
  pen.fillRect(0, desk, width, 10)
}

function sized(canvas) {
  const { width, height } = stage()
  const across = Math.round(canvas.clientWidth * Math.min(2.5, devicePixelRatio || 1))
  if (!across) return
  const down = Math.round((across * height) / width)
  if (canvas.width !== across || canvas.height !== down) Object.assign(canvas, { width: across, height: down })
  const pen = canvas.getContext('2d')
  pen.setTransform(across / width, 0, 0, across / width, 0, 0)
  return pen
}

/** Puts every part of the stage on its place. */
function arrange() {
  const { width, height, picture, signs } = stage()
  const place = (el, [x, y, w, h]) => Object.assign(el.style, { left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%`, width: `${(w / width) * 100}%`, height: `${(h / height) * 100}%` })
  place($('picture'), picture)
  each('.sign').forEach((sign, i) => place(sign, signs[i]))
  $('big').style.left = `${((picture[0] + picture[2] / 2) / width) * 100}%`
  $('big').style.top = `${((picture[1] + picture[3] / 2) / height) * 100}%`
  $('frames').style.transform = `scale(${$('picture').clientWidth / 1280})`
  if (!shown) return
  const pen = sized($('room'))
  if (pen) drawRoom(pen, studioLook(shown.look), stage())
  reserve()
  draw()
}

// ---------- The two presenters ----------

/** The one on the right lives this many steps of the mouth's track ahead, so that the two never blink or breathe together. */
const AHEAD = 700
const smooth = (k) => {
  const n = Math.min(1, Math.max(0, k))
  return n * n * (3 - 2 * n)
}
/** A small nod: down and up again around a moment. */
const nodAt = (t, middle) => smooth(1 - Math.abs(t - middle) / 0.24)
/** A listener feels with the story, but does not shout along. */
const FEELS_WITH = { happy: 'happy', sad: 'sad', fear: 'fear' }

/** When each of the two changes its mood: [{ start, mood }] for the left and the right. */
function moodsOf(plan, board) {
  return [0, 1].map((side) =>
    plan.turns.flatMap((turn) =>
      turn.words
        .filter(({ sentence }, n) => sentence !== turn.words[n - 1]?.sentence)
        .map(({ start, sentence }, n) => {
          const mood = board.scenes[turn.scene].delivery?.[sentence]?.mood
          return { start: n ? start : turn.start, mood: turn.side === side ? mood : FEELS_WITH[mood] }
        }),
    ),
  )
}

function drawPeople(t, moment) {
  const pen = sized($('people'))
  if (!pen) return
  const { width, height, people } = stage()
  pen.clearRect(0, 0, width, height)
  const { turn, index } = moment,
    still = calm.matches
  for (const side of [0, 1]) {
    const { id, track } = shown.people[side]
    const step = track.hop * (side ? AHEAD : 0)
    const at = shown.moods[side].findLastIndex(({ start }) => start <= t),
      now = shown.moods[side][at]
    const pose = poseOf(track, t + step, { mood: now?.mood, before: shown.moods[side][at - 1]?.mood, since: now && !still ? t - now.start : undefined, greet: poster ? 0.55 : undefined, still })
    // How far this one is a listener now, 0 to 1. The first voice begins as the speaker.
    const turned = smooth((t - turn.start + 0.12) / 0.4)
    const listens = poster ? 0 : turn.side === side ? (index ? 1 - turned : 0) : index || side ? (index ? turned : 1) : 0
    if (!still) {
      // Listeners look across at the speaker, and at the film now and then. Both are on the inner side.
      pose.glance = pose.glance + (0.92 - pose.glance) * listens
      const long = turn.end - turn.start
      if (turn.side !== side) pose.nod += 1.1 * listens * (nodAt(t, turn.start + long * 0.5) + nodAt(t, turn.end - 0.1) + 0.7 * nodAt(t, turn.end + 0.3))
    } else pose.glance = 0.6
    const [x, y, size] = people[side]
    pen.save()
    if (side) {
      // Turned round, so that the two face each other.
      pen.translate(2 * x + size, 0)
      pen.scale(-1, 1)
    }
    drawAvatar(pen, id, pose, { x, y, size })
    pen.restore()
  }
}

// ---------- Captions ----------

let captionOf = '',
  wordOf
const element = (tag, props = {}, ...children) => {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}

/** On a phone the captions push what is under them, so they get the room of the longest sentence at once. */
function reserve() {
  const box = $('caption')
  box.style.minHeight = ''
  if (narrow.matches) {
    let most = 0
    for (const [index, turn] of shown.plan.turns.entries())
      for (const sentence of new Set(turn.words.map((word) => word.sentence))) {
        drawCaption({ turn, index, word: -1, sentence })
        most = Math.max(most, box.offsetHeight)
      }
    box.style.minHeight = `${most}px`
  }
  captionOf = ''
}

function drawCaption({ turn, index, word, sentence }) {
  const key = `${index} ${sentence}`
  if (captionOf !== key) {
    captionOf = key
    wordOf = undefined
    const langs = shown.langs,
      words = turn.words.map((w, n) => ({ ...w, n })).filter((w) => w.sentence === sentence)
    const said = $('said'),
      same = $('same')
    said.lang = langs[turn.side]
    same.lang = langs[1 - turn.side]
    said.replaceChildren(...words.flatMap(({ text, n }) => [Object.assign(element('span', { textContent: text }), { n }), ' ']))
    same.textContent = shown.sentences[1 - turn.side][turn.scene][sentence]
    $('caption').dataset.side = turn.side
    // Long sentences get smaller letters rather than a line outside the bubble.
    said.style.removeProperty('--size')
    if (!narrow.matches)
      for (let size = 36; size > 22; size -= 2) {
        said.style.setProperty('--size', size)
        if (said.offsetHeight + same.offsetHeight <= $('caption').clientHeight * 0.93) break
      }
  }
  const now = poster ? -1 : word
  if (wordOf === now) return
  wordOf = now
  for (const span of $('said').children) span.className = span.n === now ? 'now' : span.n < now || poster ? 'was' : ''
}

// ---------- The clock ----------

const audio = Object.assign(new Audio(), { preload: 'auto', preservesPitch: true })
/** Everything about the duet that is on the stage, or undefined before the first one is ready. */
let shown
/** Until it is played for the first time, the stage shows a good moment of the first scene. */
let poster = true
/** Where a new sound has to start. It cannot be moved before it has loaded. */
let waiting
const now = () => (waiting === undefined ? Math.min(audio.currentTime, shown.plan.length - 0.01) : waiting)
const minutes = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

function draw() {
  if (!shown) return
  const t = now(),
    { plan, scenes, frames, look } = shown
  const moment = momentOf(plan, t),
    { turn } = moment
  const change = momentAt(scenes, t, calm.matches ? 0 : TURN)
  frames.forEach((frame, i) => {
    const seen = i === turn.scene || i === change.before
    frame.style.opacity = seen ? 1 : 0
    if (!seen) return
    frame.style.zIndex = i === turn.scene ? 1 : 0
    Object.assign(frame.style, { clipPath: '' }, i === turn.scene && change.before !== undefined ? TURNS[look.style](change.part) : {})
    const last = plan.turns.findLast((other) => other.scene === i).pictureTo
    const picture = i !== turn.scene ? last : poster ? last * 0.8 : moment.picture
    if (frame.at === picture) return
    frame.at = picture
    frame.contentWindow.postMessage({ type: 'seek', t: picture }, '*')
  })
  drawPeople(t, moment)
  drawCaption(moment)
  const speaks = !poster && moment.speaking && !audio.ended ? String(turn.side) : ''
  if (speaks || audio.paused) main.dataset.speaks = audio.paused && poster ? '' : speaks
  each('.sign').forEach((sign, side) => sign.toggleAttribute('data-on', !poster && turn.side === side))
  each('#scenes button').forEach((button, i) => {
    const { start } = scenes[i],
      end = scenes[i + 1]?.start ?? plan.length
    const done = Math.min(1, Math.max(0, ((poster ? 0 : t) - start) / (end - start)))
    button.style.setProperty('--done', `${done * 100}%`)
    if (i === turn.scene) button.setAttribute('aria-current', 'true')
    else button.removeAttribute('aria-current')
  })
  const text = minutes(poster ? 0 : audio.ended ? plan.length : t),
    whole = ` / ${minutes(plan.length)}`
  if ($('time').textContent !== text + whole) $('time').replaceChildren(text, element('span', { className: 'of', textContent: whole }))
}

let loop = 0
function go() {
  cancelAnimationFrame(loop)
  const step = () => {
    draw()
    if (!audio.paused) loop = requestAnimationFrame(step)
  }
  loop = requestAnimationFrame(step)
}

function seek(t) {
  poster = false
  const to = Math.min(shown.plan.length - 0.05, Math.max(0, t))
  if (audio.readyState && waiting === undefined) audio.currentTime = to
  else waiting = to
  draw()
}
/** Play was pressed before the voices were there. */
let wanted = false
async function play() {
  if (!shown) {
    wanted = true
    // After a failure, play means try again.
    if (!busy) choose(asked)
    return
  }
  poster = false
  try {
    await audio.play()
  } catch (error) {
    blocked(error)
  }
}
/** The browser wants another press, or another sound came in between. At the start the still picture and its large button come back. */
function blocked(error) {
  if (error?.name === 'NotAllowedError' && now() < 0.1) poster = true
  show()
  go()
}
const toggle = () => (audio.paused ? play() : audio.pause())

function show() {
  const playing = !audio.paused
  $('bar').classList.toggle('playing', playing)
  $('play').ariaLabel = playing ? 'Pause' : 'Play'
  $('big').hidden = playing || (!audio.ended && !poster && !!shown)
  $('big').ariaLabel = audio.ended ? 'Play the film again' : 'Play the film'
}
audio.addEventListener('loadedmetadata', () => {
  if (waiting === undefined) return
  audio.currentTime = waiting
  waiting = undefined
})
for (const event of ['play', 'pause', 'ended', 'seeked'])
  audio.addEventListener(event, () => {
    show()
    go()
  })

// ---------- The choice ----------

const people = AVATARS.map(({ id }) => id)
const personName = (id) => AVATARS.find((avatar) => avatar.id === id).name
let asked = readChoice(location.search, people)
/** Each choice gets a number, so that the answer to an older one is ignored. */
let count = 0
let busy = false

/** The controls show what was asked for at once, before its sound is there. */
function showChoice() {
  const { film, a, b, left, right } = asked
  $('a').value = a
  $('b').value = b
  for (const button of each('.people button')) button.ariaPressed = String(button.dataset.id === (button.dataset.key === 'left' ? left : right))
  for (const button of each('.films button')) button.ariaPressed = String(button.dataset.film === film)
  const [one, two] = $('line').children
  one.textContent = introduce(personName(left), a)
  two.textContent = introduce(personName(right), b)
  $('copied').textContent = ''
}
function showStage({ a, b, left, right }) {
  each('.sign').forEach((sign, side) => {
    const own = LANGUAGES[codeOf([a, b][side])]
    sign.firstChild.lang = own.lang
    sign.firstChild.textContent = own.own
    sign.lastChild.textContent = personName([left, right][side])
  })
}
function say(text, again = false) {
  $('status').textContent = text
  $('notice').hidden = !text
  $('again').hidden = !again
}

async function choose(next) {
  const mine = ++count
  asked = next
  busy = true
  showChoice()
  const slow = setTimeout(() => mine === count && say('Getting both voices ready.'), shown ? 250 : 0)
  try {
    const { film, a, b, left, right } = next
    const [one, two, cuts] = await Promise.all([voice(film, a), voice(film, b), file('/duet/cuts.json')])
    if (mine !== count) return
    const key = `${film} ${a}`
    const frames = await openFrames(one, key)
    if (mine !== count) return
    const langs = [a, b]
    const same = shown && shown.film === film && String(shown.langs) === String(langs)
    const plan = same ? shown.plan : planDuet(one, two, cuts[film])
    const tracks = [one, two].map(({ track }, side) => {
      const own = sideTrack(plan, side, track)
      const empty = Array(side ? AHEAD : 0).fill(0)
      return { hop: own.hop, open: [...empty, ...own.open], shape: [...empty, ...own.shape] }
    })
    // Asked before anything changes: the same sentence, or the start of another film.
    const at = shown && shown.film === film && !poster ? carryOver(shown.plan, shown.langs, now(), plan, langs) : 0
    const goOn = wanted || !audio.paused
    if (!shown || shown.film !== film) poster = !goOn
    wanted = false
    const before = shown
    shown = {
      film,
      langs,
      plan,
      frames,
      look: one.board.look,
      scenes: scenesOf(plan),
      people: [left, right].map((id, side) => ({ id, track: tracks[side] })),
      moods: moodsOf(plan, one.board),
      sentences: [one, two].map(({ lang }, side) => one.scenes.map((_, scene) => {
        const said = []
        for (const { words } of plan.turns.filter((turn) => turn.side === side && turn.scene === scene)) for (const { text, sentence } of words) said[sentence] = said[sentence] ? `${said[sentence]} ${text}` : text
        return said
      })),
      sound: same ? before.sound : URL.createObjectURL(new Blob([wav(mixDuet(plan, [one.samples, two.samples], RATE), RATE)], { type: 'audio/wav' })),
    }
    if (!same) {
      const ended = audio.ended
      waiting = ended ? 0 : at
      if (ended && !goOn) poster = true
      audio.src = shown.sound
      // A new source starts at its default speed.
      audio.defaultPlaybackRate = audio.playbackRate = speed
      if (before) URL.revokeObjectURL(before.sound)
      if (goOn) audio.play().catch(blocked)
      showScenes(one)
    }
    for (const frame of each('#frames iframe')) if (!frames.includes(frame)) frame.remove()
    showStage(next)
    busy = false
    say('')
    show()
    arrange()
  } catch (error) {
    if (mine !== count) return
    console.warn(error)
    busy = false
    // The button beside it says the rest: "Try again".
    say('A voice could not be loaded.', true)
    // What is on the stage goes on. "Try again" asks for the new choice once more.
    failed = next
    if (shown) {
      asked = { ...asked, film: shown.film, a: shown.langs[0], b: shown.langs[1], left: shown.people[0].id, right: shown.people[1].id }
      showChoice()
      history.replaceState(null, '', addressOf(asked))
    }
    show()
  } finally {
    clearTimeout(slow)
  }
}
let failed
function change(next) {
  history.replaceState(null, '', addressOf(next))
  choose(next)
}

/** One button for each scene. Its stripes show whose turn is when. */
function showScenes({ board }) {
  const { scenes, plan } = shown
  $('scenes').replaceChildren(
    ...scenes.map(({ start }, i) => {
      const end = scenes[i + 1]?.start ?? plan.length
      const place = (t) => `${(((t - start) / (end - start)) * 100).toFixed(2)}%`
      const stops = plan.turns.filter(({ scene }) => scene === i).map((turn, n, all) => `var(--s${turn.side}) ${place(turn.start)} ${place(all[n + 1]?.start ?? end)}`)
      const button = element('button', { type: 'button', ariaLabel: `Scene ${i + 1}: ${board.scenes[i].heading}`, title: board.scenes[i].heading }, element('i'), element('i'))
      button.lang = LANGUAGES[board.language].lang
      button.style.flexGrow = end - start
      button.style.setProperty('--turns', `linear-gradient(90deg, ${stops})`)
      button.onclick = (event) => {
        const { left, width } = button.getBoundingClientRect()
        // A key has no place on the button, so it goes to the start of the scene.
        seek(event.detail ? start + ((event.clientX - left) / width) * (end - start) : start)
      }
      return button
    }),
  )
}

/** The arrow keys go from sentence to sentence. */
$('scenes').addEventListener('keydown', ({ key }) => {
  if (!shown || (key !== 'ArrowLeft' && key !== 'ArrowRight')) return
  const { turns } = shown.plan,
    { index, turn } = momentOf(shown.plan, now())
  // Back means the start of this sentence first, as in any player.
  const to = key === 'ArrowRight' ? index + 1 : now() - turn.start > 1 ? index : index - 1
  if (turns[to] || to < 0) seek(turns[Math.max(0, to)].start)
})
document.addEventListener('keydown', (event) => {
  if (event.key !== ' ' || event.repeat || !(event.target === document.body || event.target === main)) return
  event.preventDefault()
  toggle()
})

$('play').onclick = $('big').onclick = toggle
$('again').onclick = () => {
  // The button goes away, and the keyboard needs a place to be.
  $('play').focus()
  change(failed)
}
$('swap').onclick = () => change(swapped(asked))
let speed = 1
$('speed').onclick = () => {
  speed = speed === 1 ? 0.75 : 1
  audio.defaultPlaybackRate = audio.playbackRate = speed
  $('speed').textContent = `${speed}x`
  $('speed').ariaLabel = `Speed: ${speed === 1 ? 'normal' : 'slower'}`
}
for (const key of ['a', 'b']) {
  $(key).append(...Object.values(LANGUAGES).map(({ lang, name, own }) => element('option', { value: lang, textContent: lang === 'en' ? name : `${own}  ${name}` })))
  $(key).onchange = () => change(changed(asked, key, $(key).value))
}
each('.voices .people').forEach((group, side) => {
  const key = side ? 'right' : 'left'
  group.append(
    ...AVATARS.map(({ id, name, about }) => {
      const size = Math.round(42 * Math.max(2, devicePixelRatio))
      const portrait = element('canvas', { width: size, height: size })
      const button = element('button', { type: 'button', title: name, ariaLabel: `${name}: ${about}` }, portrait)
      Object.assign(button.dataset, { id, key })
      drawAvatar(portrait.getContext('2d'), id, poseOf(undefined, 0, { still: true }), { x: 0, y: size * 0.05, size })
      button.onclick = () => id !== asked[key] && change(changed(asked, key, id))
      return button
    }),
  )
})
for (const button of each('.films button')) button.onclick = () => button.dataset.film !== asked.film && change({ ...asked, film: button.dataset.film })
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(`${location.origin}/duet${addressOf(asked)}`)
    $('copied').textContent = 'Link copied.'
  } catch {
    history.replaceState(null, '', addressOf(asked))
    $('copied').textContent = 'Copy the link from the address bar.'
  }
}

new ResizeObserver(arrange).observe($('stage'))
narrow.addEventListener('change', arrange)
calm.addEventListener('change', draw)
// The first letters may arrive after the first caption, and change how much room it needs.
document.fonts.addEventListener('loadingdone', () => {
  if (!shown) return
  reserve()
  drawCaption(momentOf(shown.plan, now()))
})
arrange()
choose(asked)
