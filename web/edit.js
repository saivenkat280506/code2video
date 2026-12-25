/** "Change something" under the player. app.js loads this only where a video can be made. */
import { dictate, stopRecording } from './inputs.js'
import { join } from './sound.js'
import { voiceDetail } from './versions.js'

export const SUGGESTIONS = ['Make scene 2 simpler', 'Make the ending happier', 'Add an everyday example to scene 3']

/** "scene 2" or "scenes 1 and 3". */
export const named = (numbers) => `${numbers.length > 1 ? 'scenes' : 'scene'} ${numbers.join(' and ')}`

/** A version to go back to: the same words, voices and code, without the frames and sound that are on the screen. */
export const snapshot = ({ url: _, scenes, ...version }) => ({ ...version, scenes: scenes.map(({ frame: __, ...scene }) => ({ ...scene })) })

/** The video after an edit. `made` holds the new scenes by number; every other scene is the old one. */
export function edited(old, board, made, ref) {
  const scenes = old.scenes.map((scene, i) => made.get(i + 1) ?? scene)
  const sound = join(scenes.map(({ audio, length }) => ({ audio, length })))
  return { board, symbols: old.symbols, art: old.art, ref, own: old.own, scenes, sound: async () => sound, before: snapshot(old) }
}

function element(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props)
  el.append(...children)
  return el
}

export function setupEdit({ after, post, makeScene, replace, refresh, signal, microphone }) {
  const sheet = element('link', { rel: 'stylesheet', href: new URL('edit.css', import.meta.url).href })
  const input = element('input', { id: 'edit-text', type: 'text', maxLength: 300, required: true, autocomplete: 'off', placeholder: 'Make scene 2 simpler' })
  const change = element('button', { type: 'submit', textContent: 'Change' })
  const mic = element('button', { type: 'button', className: 'mic', ariaLabel: 'Speak your change', title: 'Speak your change', hidden: !microphone })
  const undo = element('button', { type: 'button', textContent: 'Undo', hidden: true })
  const note = element('p', { role: 'status' })
  const ideas = SUGGESTIONS.map((text) =>
    element('button', {
      type: 'button',
      textContent: text,
      // Filled in, not sent: the viewer may want to reword it.
      onclick: () => {
        input.value = text
        input.focus()
      },
    }),
  )
  const box = element(
    'form',
    { id: 'edit', lang: 'en', hidden: true },
    element('label', { htmlFor: 'edit-text', textContent: 'Change something' }),
    element('div', { className: 'edit-row' }, input, mic, change),
    element('div', { className: 'edit-ideas' }, ...ideas),
    element('div', { className: 'edit-result' }, note, undo),
  )

  let film
  let working = false
  const say = (text, bad = false) => {
    note.textContent = text
    note.classList.toggle('bad', bad)
  }
  const controls = () => {
    // A language that is being made belongs to the words as they are now.
    const wait = working || !!film?.busy
    change.disabled = undo.disabled = wait
    undo.hidden = !film?.original.before
  }
  let shown
  function update(next) {
    film = next
    // Samples are finished files, with no script of ours behind them.
    box.hidden = !film || !!film.sample
    // Another video: what was said about the last one goes.
    const run = film && signal()
    if (run !== shown) {
      shown = run
      working = false
      input.value = ''
      say('')
    }
    controls()
  }

  async function swap(mine, version, number, done) {
    await replace(version, number)
    working = false
    controls()
    say(done)
  }

  async function remake(mine, instruction, stop) {
    const old = mine.original
    // New scenes in another voice would not belong to this video.
    const heard = () => {
      if (old.own && !old.ref) throw new Error('This video is in your voice, and the recording was deleted. Create the video again to change it.')
    }
    heard()
    const { ticket, checks: _, ...board } = old.board
    say('Working out which scenes to change')
    const reply = await post('edit', { board, instruction, ticket }, stop)
    stop.throwIfAborted()
    heard()
    const next = { ...reply.board, ticket: reply.ticket }
    const which = named(reply.changed)
    const frames = []
    const marks = []
    let swapped = false
    try {
      const jobs = reply.changed.map(async (number) => {
        const li = document.querySelectorAll('#scenes > li')[number - 1]
        const clip = document.querySelectorAll('#clips > .clip')[number - 1]
        const mark = element('small', { className: 'remaking', lang: 'en', textContent: 'Being remade' })
        li?.append(mark)
        clip?.classList.add('busy')
        marks.push({ mark, clip })
        let text = ''
        // makeScene writes its progress here and keeps its log out of the list that is still showing the old video.
        const card = {
          li: element('li'),
          clip: element('i'),
          note: {
            get textContent() {
              return text
            },
            set textContent(value) {
              text = value
              mark.textContent = value
              say(`Remaking ${which}. Scene ${number}: ${value}`)
            },
          },
        }
        const made = await makeScene(next.scenes[number - 1], number - 1, next, old.art, card, stop, mine.original.ref)
        frames.push(made.frame)
        return [number, made]
      })
      // Both are waited for, so that a failed edit leaves no frame behind.
      const results = await Promise.allSettled(jobs)
      const failed = results.find((result) => result.status === 'rejected')
      if (failed) throw failed.reason
      stop.throwIfAborted()
      const version = edited(old, next, new Map(results.map((result) => result.value)), mine.original.ref)
      await swap(mine, version, reply.changed[0], `Changed ${which}. Press play to watch.`)
      swapped = true
      dispatchEvent(new CustomEvent('code2video:ready', { detail: { board: next, symbols: version.symbols, scenes: version.scenes, sound: await version.sound(), ...voiceDetail(version) } }))
    } catch (error) {
      // Once the new video is on the screen its frames belong to it.
      if (!swapped) for (const frame of frames) frame.remove()
      throw error
    } finally {
      for (const { mark, clip } of marks) {
        mark.remove()
        clip?.classList.remove('busy')
      }
    }
  }

  /** One change at a time. New languages wait, and nothing here reports on a video that has been replaced. */
  async function attempt(job) {
    const mine = film,
      stop = signal()
    working = true
    mine.busy = 'edit'
    controls()
    refresh()
    try {
      await job(mine, stop)
    } catch (error) {
      if (!stop.aborted) say(`${error.message} The video is unchanged.`, true)
    } finally {
      mine.busy = undefined
      if (!stop.aborted) {
        working = false
        refresh()
      }
    }
  }

  box.onsubmit = (event) => {
    event.preventDefault()
    const instruction = input.value.trim()
    if (working || film.busy || instruction.length < 3) return
    attempt((mine, stop) => remake(mine, instruction, stop))
  }
  undo.onclick = () => {
    if (working || film.busy || !film.original.before) return
    attempt((mine) => {
      const version = mine.original.before
      const at = version.scenes.findIndex((scene, i) => scene.code !== mine.original.scenes[i].code)
      // A copy, because loading it adds frames that the next Undo must not find.
      return swap(mine, { ...version, scenes: version.scenes.map((scene) => ({ ...scene })) }, Math.max(0, at) + 1, 'Back to the version before.')
    })
  }
  mic.onclick = async () => {
    if (stopRecording()) return
    const stop = signal()
    change.disabled = true
    say('Say the change, then press the button again.')
    try {
      const reply = await dictate(mic, '', post, () => {
        mic.disabled = true
        say('Writing what you said')
      })
      if (stop.aborted) return
      input.value = reply.text.slice(0, 300)
      input.focus()
      say('Check the text, then press Change.')
    } catch (error) {
      if (!stop.aborted) say(error.message, true)
    } finally {
      mic.disabled = false
      controls()
    }
  }

  // Added once styled, so nothing changes look in front of the viewer.
  sheet.onload = () => {
    after.after(box)
    update(film)
  }
  document.head.append(sheet)
  return { update }
}
