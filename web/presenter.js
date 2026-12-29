import { AVATARS, STUDIO, drawAvatar, drawStudio, mouthTrack, poseOf } from './avatar.js'
import { studioLook } from './frame.js'

/**
 * The presenter on the page: the buttons that choose one, and the canvas over the picture with the studio and the
 * character. The download draws with the same helpers, so the file looks like the player. Nothing here asks a server.
 */

/** How long a hello takes, in milliseconds. */
const WAVE = 1300

/** One track for each recording. Keyed by the version's `sound`, which is new whenever the voice is. */
const tracks = new WeakMap()

/** What the mouth does through a whole recording. */
export function trackOf(sound) {
  if (!tracks.has(sound)) {
    const made = (async () => {
      const context = new OfflineAudioContext(1, 1, 16000)
      const heard = await context.decodeAudioData(await (await sound()).arrayBuffer())
      return mouthTrack(heard.getChannelData(0), heard.sampleRate)
    })()
    tracks.set(sound, made)
    // A recording that did not arrive is tried again when it is next asked for.
    made.catch(() => tracks.delete(sound))
  }
  return tracks.get(sound)
}

/** The studio on a canvas of its own, so that it is painted once and not for every picture. */
export function backdrop(look, width, height) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const pen = canvas.getContext('2d')
  pen.scale(width / 1280, height / 720)
  drawStudio(pen, studioLook(look))
  return canvas
}

/** The feeling at `t`, the one before it and how long ago it changed, so that a face does not jump between two sentences. */
function feelingAt({ sentences }, t) {
  const i = sentences.findLastIndex(({ start }) => start <= t)
  return i < 0 ? {} : { mood: sentences[i].mood, before: sentences[i - 1]?.mood, since: t - sentences[i].start }
}

/** The presenter `who` ({ id, track, feel, still, greet }) as it is at `t`, in the square `place`. `greet` is the seconds since a wave began. */
export function paintPresenter(pen, { id, track, feel, still, greet }, t, place) {
  drawAvatar(pen, id, poseOf(track, t, { ...(feel && feelingAt(feel, t)), greet, still }), place)
}

export const isPresenter = (id) => AVATARS.some((avatar) => avatar.id === id)

/** A button with a small portrait for each character. The player and the demos page both offer them. */
export function presenterButtons(choose) {
  return AVATARS.map(({ id, name, about }) => {
    const button = Object.assign(document.createElement('button'), { type: 'button', title: about, ariaLabel: `${name}: ${about}` })
    button.dataset.id = id
    button.onclick = () => choose(id)
    // At least two dots for each CSS pixel, so that it stays sharp.
    const size = Math.round(40 * Math.max(2, devicePixelRatio))
    const portrait = Object.assign(document.createElement('canvas'), { width: size, height: size })
    portrait.setAttribute('aria-hidden', 'true')
    drawAvatar(portrait.getContext('2d'), id, poseOf(undefined, 0, { still: true }), { x: 0, y: 0, size })
    button.append(portrait, name)
    return button
  })
}

/**
 * `current` answers { version, look, feel, t, waiting } of the film on the screen, or undefined. `changed` lets the
 * player fit the picture again. `picker` is the section with the buttons, or undefined where only a link chooses.
 */
export function setupPresenter({ screen, canvas, picker, initial, calm, current, changed }) {
  let chosen = isPresenter(initial) ? initial : ''
  const pen = canvas.getContext('2d')
  let studio, studioKey
  /** The mouth of the recording that was asked for last. */
  let sound, track, attempt = 0

  function listen(next) {
    if (sound === next) return
    sound = next
    track = undefined
    const mine = ++attempt
    trackOf(next).then(
      (made) => {
        // Another language may have taken over while this one was being measured.
        if (sound !== next || attempt !== mine) return
        track = made
        draw()
      },
      // Asked for again a little later, and not with every picture.
      () => setTimeout(() => sound === next && attempt === mine && (sound = undefined), 3000),
    )
  }

  function draw() {
    const now = chosen && current()
    if (!now) return
    const width = Math.round(screen.clientWidth * devicePixelRatio),
      height = Math.round((width * 9) / 16)
    if (!width) return
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height })
    const key = `${JSON.stringify(now.look)}|${width}`
    if (studioKey !== key) {
      studio = backdrop(now.look, width, height)
      studioKey = key
    }
    listen(now.version.sound)
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.clearRect(0, 0, width, height)
    pen.drawImage(studio, 0, 0)
    pen.scale(width / 1280, height / 720)
    // A picture that waits to be played is not being spoken, so its mouth is closed.
    const greet = waved === undefined ? undefined : (performance.now() - waved) / 1000
    paintPresenter(pen, { id: chosen, track: now.waiting ? undefined : track, feel: now.feel, still: calm.matches, greet }, now.t, STUDIO.avatar)
  }

  /** Puts the choice on the page. A film that is being opened keeps it, and shows it when it is there. */
  function update() {
    const there = !!current(),
      on = there && !!chosen
    if (picker) {
      picker.hidden = !there
      for (const button of picker.querySelectorAll('button')) button.ariaPressed = String(button.dataset.id === chosen)
    }
    canvas.hidden = !on
    screen.classList.toggle('presenting', on)
    changed()
    draw()
  }

  /** When the last wave began, by the clock of the page, because the film may be waiting. */
  let waved
  /** Somebody who was just chosen says hello. The film may stand still, so the wave asks for its own pictures. */
  function wave() {
    if (!chosen || calm.matches) return
    const mine = (waved = performance.now())
    const next = () => {
      if (waved !== mine) return
      if (performance.now() - mine > WAVE) waved = undefined
      else requestAnimationFrame(next)
      draw()
    }
    requestAnimationFrame(next)
  }

  function choose(id) {
    chosen = id
    sound = undefined
    // A new choice starts its own greeting, not the one left over from the last choice.
    waved = undefined
    update()
    wave()
  }

  if (picker) {
    const list = picker.querySelector('.choices')
    list.querySelector('button').onclick = () => choose('')
    list.append(...presenterButtons(choose))
  }
  calm.addEventListener('change', draw)
  update()
  return {
    draw,
    update,
    id: () => chosen,
    /** For the page around the player. An empty id is nobody, and an unknown one changes nothing. */
    choose: (id) => (id === '' || isPresenter(id)) && id !== chosen && choose(id),
  }
}
