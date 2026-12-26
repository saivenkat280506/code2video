/**
 * What a playable video is: a finished video, a simulation, and the moments where the film stops and asks.
 * No page here: the player, the tests and later a server that lets a model write one all use it.
 *
 * { id, title, sample, sim, moments: [{ after, experiment, control, ask, hint?, from? }] }
 *   after       the film stops at the end of this scene, counted from 0. The last scene has nothing after it, so it cannot be used
 *   experiment  which of the simulation's experiments answers the question, counted from 0
 *   control     the one slider that is shown. The experiment changes this one and nothing else
 *   ask, hint   in the language of the video
 *   from        where in the picture the simulation opens, in percent from the left and the top. The middle, if left out
 */
import { WAYS, stepOf } from './sim-frame.js'

const PLAY = ['id', 'title', 'sample', 'sim', 'moments']
const MOMENT = ['after', 'experiment', 'control', 'ask', 'hint', 'from']
const text = (value, longest) => typeof value === 'string' && !!value.trim() && value.length <= longest
const name = (value) => typeof value === 'string' && /^[a-z0-9-]{1,60}$/.test(value)
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value)

/** Everything that is wrong, in words a model can act on. Empty when it can be played. `sample` and `sim` are the files it names. */
export function problemsIn(play, { sample, sim }) {
  if (!isObject(play)) return ['a playable video is an object']
  const problems = Object.keys(play).filter((key) => !PLAY.includes(key)).map((key) => `"${key}" is not a field`)
  for (const key of ['id', 'sample', 'sim']) if (!name(play[key])) problems.push(`"${key}" needs small letters, digits and dashes only`)
  if (!text(play.title, 80)) problems.push('"title" needs 1 to 80 characters')
  if (!Array.isArray(play.moments) || !play.moments.length || play.moments.length > 5) return [...problems, '"moments" needs 1 to 5 moments']

  const { design } = sim, scenes = sample.scenes.length
  if (sample.board.language !== design.language) problems.push(`the video is in ${sample.board.language}, but the simulation is in ${design.language}`)
  let before = -1
  for (const [i, moment] of play.moments.entries()) {
    const say = (problem) => problems.push(`moment ${i + 1}: ${problem}`)
    if (!isObject(moment)) {
      say('it is not an object')
      continue
    }
    for (const key of Object.keys(moment)) if (!MOMENT.includes(key)) say(`"${key}" is not a field`)
    const { after, control: id, ask, hint, from } = moment
    if (!Number.isInteger(after) || after < 0 || after > scenes - 2) say(`"after" has to be a scene from 0 to ${scenes - 2}`)
    else {
      if (after <= before) say('it has to come after a later scene than the moment before it')
      before = after
    }
    if (!text(ask, 120)) say('"ask" needs 1 to 120 characters')
    if (hint !== undefined && !text(hint, 90)) say('"hint" needs 1 to 90 characters')
    if (from !== undefined && !(Array.isArray(from) && from.length === 2 && from.every((n) => n >= 0 && n <= 100))) say('"from" needs two numbers from 0 to 100')

    const control = design.controls.find((c) => c.id === id)
    if (!control) say(`there is no control "${id}"; there are ${design.controls.map((c) => c.id).join(', ')}`)
    const experiment = Number.isInteger(moment.experiment) ? design.experiments[moment.experiment] : undefined
    if (!experiment) {
      say(`there is no experiment ${moment.experiment}; they are 0 to ${design.experiments.length - 1}`)
      continue
    }
    if (!design.meters.some((m) => m.id === experiment.meter)) say(`the experiment reads "${experiment.meter}", which is not a meter`)
    if (!Object.hasOwn(WAYS, experiment.goes)) say(`the experiment goes "${experiment.goes}", which cannot be guessed`)
    if (!control) continue
    // The viewer sees one slider. A change they cannot see would make the answer a trick.
    const changed = Object.keys(experiment.set)
    if (changed.length !== 1 || changed[0] !== id) {
      say(`the experiment changes ${changed.join(' and ')}, but the slider is "${id}"`)
      continue
    }
    const target = experiment.set[id], step = stepOf(control)
    if (!(target >= control.min && target <= control.max)) say(`the slider "${id}" cannot reach ${target}`)
    else if (target === control.start) say(`the slider "${id}" starts at ${target}, so nothing would change`)
    else if (step !== 'any' && Math.abs((target - control.min) / step - Math.round((target - control.min) / step)) > 1e-6) say(`the slider "${id}" cannot stop at ${target}`)
  }
  return problems
}

/** Seconds before the end of a scene at which the film stops: its last picture is still there, and nobody is speaking. */
const BREATH = 0.06
/** `scenes` have { start, length }, as the player tells them. */
export const stopAt = ({ after }, scenes) => scenes[after].start + scenes[after].length - BREATH
