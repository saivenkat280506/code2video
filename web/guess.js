/** The listening game of the Voice Lab: hear a clip, choose the feeling, and see how others heard it. */
import { LANGUAGES, codeOf } from '/languages.js'

const $ = (id) => document.getElementById(id)
const MOODS = ['calm', 'happy', 'sad', 'angry', 'fear', 'confused', 'whisper', 'shout']
/** Fewer answers than this say nothing about listeners in general. */
const ENOUGH = 20
/** And this many for one feeling or one clip. */
const SOME = 5
const title = (word) => word[0].toUpperCase() + word.slice(1)
const audio = new Audio()
let lang = 'hi'
let round, order, right, answered, started
/** Right or wrong, for each clip that has been answered. */
let marks

const choices = MOODS.map((mood) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = title(mood)
  button.dataset.mood = mood
  button.onclick = () => choose(mood)
  return button
})
$('game-choices').replaceChildren(...choices)

function shuffled(list) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function begin() {
  audio.pause()
  order = shuffled(MOODS)
  round = right = 0
  marks = []
  started = answered = false
  $('game-lang').textContent = LANGUAGES[codeOf(lang)].name
  say('')
  show()
}

function say(text, state = '') {
  $('game-answer').textContent = text
  $('game-answer').dataset.state = state
}

function show() {
  const done = round >= order.length
  $('game-play').textContent = done ? 'Play again' : answered ? 'Next clip' : started ? 'Hear it again' : 'Play a clip'
  const score = round || answered ? `, ${right} of ${round + (answered ? 1 : 0)} right` : ''
  $('game-score').textContent = done ? '' : `Clip ${round + 1} of ${order.length}${score}`
  ;[...$('game-track').children].forEach((step, i) => (step.className = marks[i] ?? (i === round ? 'now-on' : '')))
  for (const button of choices) {
    button.disabled = !started || answered || done
    button.classList.toggle('was', answered && button.dataset.mood === order[round])
    if (!answered) button.setAttribute('aria-pressed', 'false')
  }
}

async function listen() {
  dispatchEvent(new Event('game:play'))
  audio.src = `/lab/${lang}-${order[round]}.mp3`
  try {
    await audio.play()
    started = true
  } catch (error) {
    if (error.name !== 'AbortError') say('This clip could not be played. Please try again.')
  }
  show()
}

$('game-play').onclick = () => {
  if (answered) {
    round++
    started = answered = false
    say('')
    if (round >= order.length) {
      const score = right
      begin()
      say(`You heard ${score} of 8. Play again, or try another language.`)
      return
    }
  }
  listen()
}

async function choose(heard) {
  if (!started || answered) return
  const mood = order[round],
    where = lang,
    turn = round
  answered = true
  const correct = heard === mood
  if (correct) right++
  for (const button of choices) button.setAttribute('aria-pressed', String(button.dataset.mood === heard))
  marks[turn] = correct ? 'right' : 'wrong'
  const said = correct ? `Yes, ${mood}.` : `It was ${mood}.`
  say(said, marks[turn])
  // The choices are closed now, so the keyboard goes on to the next step.
  const moveOn = choices.includes(document.activeElement)
  show()
  if (moveOn) $('game-play').focus({ preventScroll: true })
  if (turn === order.length - 1) $('game-play').textContent = 'See your score'
  try {
    const response = await fetch('/api/guess', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lang: where, mood, heard }),
    })
    if (!response.ok) return
    const others = await response.json()
    // The viewer may have gone on to another clip meanwhile.
    if (answered && round === turn && lang === where && others.all >= SOME) $('game-answer').textContent = `${said} ${Math.round((others.right / others.all) * 100)}% of ${others.all} answers got it.`
    results()
  } catch {
    // The game goes on without the counting.
  }
}

async function results() {
  const response = await fetch('/api/guesses')
  if (!response.ok) return
  const { counts } = await response.json()
  const table = Object.fromEntries(MOODS.map((mood) => [mood, {}]))
  let all = 0
  for (const [field, n] of Object.entries(counts)) {
    const [, mood, heard] = field.split(':')
    table[mood][heard] = (table[mood][heard] ?? 0) + n
    all += n
  }
  $('game-count').textContent = all < ENOUGH ? `${all} ${all === 1 ? 'answer' : 'answers'} so far. The results show from ${ENOUGH}.` : `${all} answers, all languages together.`
  $('game-results').hidden = all < ENOUGH
  $('game-bars').replaceChildren(
    ...MOODS.map((mood) => {
      const total = Object.values(table[mood]).reduce((a, b) => a + b, 0)
      const share = total ? (table[mood][mood] ?? 0) / total : 0
      const [mixed] = Object.entries(table[mood]).filter(([heard]) => heard !== mood).sort((a, b) => b[1] - a[1])
      const item = document.createElement('li')
      const name = document.createElement('b'),
        bar = document.createElement('i'),
        note = document.createElement('span')
      name.textContent = title(mood)
      bar.style.setProperty('--share', total < SOME ? 0 : share)
      note.textContent = total < SOME ? 'too few answers yet' : `${Math.round(share * 100)}% of ${total}${mixed ? `, most often mistaken for ${mixed[0]}` : ''}`
      item.append(name, bar, note)
      return item
    }),
  )
}

addEventListener('lab:language', ({ detail }) => {
  lang = detail
  begin()
})
addEventListener('lab:play', () => audio.pause())
for (const type of ['playing', 'pause', 'ended']) audio.addEventListener(type, () => $('game-play').classList.toggle('sounding', type === 'playing'))
begin()
$('game-play').disabled = false
results().catch(() => {})
