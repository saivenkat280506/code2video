import assert from 'node:assert/strict'
import { once } from 'node:events'
import test from 'node:test'
import { handleApi } from '../src/api.ts'
import { deliveryFrom, fewSounds, fitDelivery, sentences, tagged, withoutTags } from '../src/delivery.ts'
import { expressiveVoice, judge } from '../src/expressive.ts'
import { memoryCounters } from '../src/limits.ts'
import { handlePublic } from '../src/public.ts'
import { SarvamError, createSarvam } from '../src/sarvam.ts'
import { createAppServer } from '../src/server.ts'

/** Stands for the model's id, which must never leave the server. */
const MODEL = 'made-up-model-id'

function wav(seconds: number, rate = 24000) {
  const b = Buffer.alloc(44 + Math.round(seconds * rate) * 2)
  b.write('RIFF', 0); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(b.length - 44, 40)
  return b.toString('base64')
}
/** Words of half a second each. */
const hear = (text: string) => text.split(' ').filter(Boolean).map((text, i) => ({ text, start: i / 2, end: i / 2 + 0.4 }))

// ---------- Sentences and tags ----------

test('sentences end at a stop, not inside a number, after a short form or at a pause', () => {
  assert.deepEqual(sentences('Save 3.5 rupees. You get ₹36,500! Really?'), ['Save 3.5 rupees.', 'You get ₹36,500!', 'Really?'])
  assert.deepEqual(sentences('Dr. Rao paid Rs. 500 to A. P. J. Kumar. He left.'), ['Dr. Rao paid Rs. 500 to A. P. J. Kumar.', 'He left.'])
  assert.deepEqual(sentences('Fruit, e.g. mango, is sweet. So am I. Try it.'), ['Fruit, e.g. mango, is sweet.', 'So am I.', 'Try it.'])
  assert.deepEqual(sentences('The door... it is open! "Run!" she said.'), ['The door... it is open!', '"Run!" she said.'])
  assert.deepEqual(sentences('no stop at all'), ['no stop at all'])
})

test('sentences of Hindi and Telugu', () => {
  assert.deepEqual(sentences('रोज़ 100 रुपये बचाओ। साल में 36,500 रुपये!क्या बात है? वाह।अब सोचो।'), [
    'रोज़ 100 रुपये बचाओ।', 'साल में 36,500 रुपये!क्या बात है?', 'वाह।', 'अब सोचो।',
  ])
  assert.deepEqual(sentences('वो पेड़... अब नहीं रहा। डॉ. राव रोए।'), ['वो पेड़... अब नहीं रहा।', 'डॉ. राव रोए।'])
  assert.deepEqual(sentences('ధర రూ. 3.5 మాత్రమే. నిజమా? అవును!'), ['ధర రూ. 3.5 మాత్రమే.', 'నిజమా?', 'అవును!'])
})

test('a delivery is repaired: unknown moods, wrong length, too many sounds', () => {
  const text = 'One. Two. Three.'
  assert.deepEqual(fitDelivery(text, [{ mood: 'happy', sound: 'laugh' }, { mood: 'constructor', sound: 'yawn' }]), [
    { mood: 'happy', sound: 'laugh' }, { mood: 'calm' }, { mood: 'calm' },
  ])
  assert.equal(fitDelivery('One.', Array(5).fill({ mood: 'sad' })).length, 1)
  assert.deepEqual(fitDelivery('One.', 'happy'), [{ mood: 'calm' }])
  const laugh = { mood: 'happy', sound: 'laugh' } as const
  assert.deepEqual(fewSounds([[laugh, laugh], [laugh]]), [[laugh, laugh], [{ mood: 'happy' }]])
  for (const bad of [null, [], [{ mood: 'odd' }], [{ mood: 'sad', sound: 'boom' }]]) assert.throws(() => deliveryFrom(bad), /^Error: delivery /)
})

test('the tagged text has one mood before a sentence, a sound after it, and ends a mood before a calm sentence', () => {
  assert.equal(
    tagged('You came back! I knew it. Sit down.', [{ mood: 'happy', sound: 'laugh' }, { mood: 'whisper' }, { mood: 'calm' }]),
    '<happy>You came back! [LAUGH] <whisper>I knew it.</whisper> Sit down.',
  )
  assert.equal(tagged('రోజూ 3.5 దాచండి. నిజమా?', [{ mood: 'calm' }, { mood: 'confused' }]), 'రోజూ 3.5 దాచండి. <confused>నిజమా?')
})

test('nothing in a narration can become a tag', () => {
  for (const attack of ['<shout>Hi [LAUGH] there', '<<sad>>Hi [[CRY]]', '&lt;angry&gt;Hi &#91;SIGH&#93;', '＜happy＞Hi ［LAUGH］', '</happy>Hi<', '<sha[LAUGH]ut>Hi'])
    assert.doesNotMatch(tagged(attack, [{ mood: 'calm' }]), /[<>[\]&＜＞［］]/, attack)
  assert.equal(withoutTags('<happy>Hello! [LAUGH] You are here .'), 'Hello! You are here.')
  assert.equal(withoutTags('3 < 5 and [1]'), '3 < 5 and [1]')
})

// ---------- Listening ----------

test('listening is lenient about numbers and English words, and strict about another text', () => {
  const near = (text: string, heard: string) => judge(text, hear(heard), 20, false).wrong
  assert.equal(near('A boat floats.', 'A boat floats.'), 0)
  assert.ok(near('Save 100 rupees a day and you have 36,500 rupees!', 'Save one hundred rupees a day and you have thirty six thousand five hundred rupees') < 0.2)
  assert.ok(near('మీ ఫోన్ బుక్ చేయండి.', 'మీ phone book చేయండి') < 0.2)
  assert.ok(near('A small boat floats on the water.', 'Nobody ever said such things') > 0.4)
  assert.ok(near('A small boat floats on the water. Heavy iron sinks.', 'A small boat') > 0.4)
  assert.equal(near('A boat floats.', ''), 0)
  // Numbers excuse only what was really said in their place.
  const sum = 'Save 100 rupees a day and you have 36,500 rupees!'
  assert.ok(near(sum, 'Nobody ever told him which colour this big old tent was') > 0.4)
  assert.ok(near(sum, 'Save one hundred') > 0.4)
  assert.ok(near(sum, 'Save 100 rupees a day and you have 36500 rupees') < 0.05)
  assert.ok(near('रोज़ 100 रुपये बचाओ, साल में 36,500 रुपये होंगे।', 'रोज़ सौ रुपये बचाओ साल में छत्तीस हज़ार पाँच सौ रुपये होंगे') < 0.4)
})

test('only what surely follows the script is cut', () => {
  const cut = (text: string, heard: string, sound = false, duration = 20) => judge(text, hear(heard), duration, sound).cut
  assert.equal(cut('A boat floats.', 'A boat floats la la la'), 1.5)
  // The number and the English word are part of the script, though they are written differently.
  assert.equal(cut('In a year it is 36,500', 'In a year it is thirty six thousand five hundred'), undefined)
  assert.equal(cut('ఇప్పుడే చేయండి బుక్', 'ఇప్పుడే చేయండి book'), undefined)
  assert.equal(cut('A boat floats.', 'A boat floats ha ha', true), undefined)
  // A whisper that was not heard, after a word that also comes earlier.
  assert.equal(cut('The huge iron ship is hollow and it floats. Shh, it floats.', 'The huge iron ship is hollow and it floats'), undefined)
  assert.equal(cut('A boat floats.', 'A boat floats', false, 2), undefined)
  assert.ok(Math.abs(cut('A boat floats.', 'A boat floats', false, 9)! - 2) < 1e-9)
})

// ---------- Speaking ----------

const line = { text: 'A small boat floats on the water.', language: 'en-IN' as const, delivery: [{ mood: 'happy' as const }] }
function voices(takes: (string | Error | 'slow')[], heard: string[]) {
  const said: any[] = []
  const usual: any[] = []
  return {
    said,
    usual,
    async perform(x: any) {
      said.push(x)
      const take = takes.shift()!
      if (take instanceof Error) throw take
      return take === 'slow' ? new Promise<never>(() => {}) : { audios: [take] }
    },
    async speak(x: any) {
      usual.push(x)
      return { audios: [wav(3)] }
    },
    words: async () => hear(heard.shift() ?? ''),
  }
}

test('a good first take is used, tagged, with the captions of the plain script', async () => {
  const s = voices([wav(6)], ['A small boat floats on the water ha'])
  const made = await expressiveVoice(line, s)
  assert.equal(made.voice, 'expressive')
  assert.equal(s.said[0].text, '<happy>A small boat floats on the water.')
  assert.equal(s.said[0].rate, 24000)
  assert.deepEqual(made.words.map(({ text }) => text), line.text.split(' '))
  assert.ok(made.duration < 4)
  assert.deepEqual([s.said.length, s.usual.length], [1, 0])
})

test('a take that says something else is made once more, and the better one is kept', async () => {
  const babble = 'nobody ever said such things here'
  let s = voices([wav(5), wav(4)], [babble, line.text])
  assert.equal((await expressiveVoice(line, s)).duration, 4)
  s = voices([wav(5), new SarvamError('no', 500)], [babble])
  const kept = await expressiveVoice(line, s)
  // Wrong words are worse than a flat voice.
  assert.deepEqual([kept.voice, kept.duration, s.usual.length], ['usual', 3, 1])
  s = voices([wav(5), wav(4)], [babble, babble])
  assert.equal((await expressiveVoice(line, s)).voice, 'usual')
  // When listening fails there is no reason to doubt the recording.
  s = voices([wav(5)], [''])
  await expressiveVoice(line, s)
  assert.equal(s.said.length, 1)
})

test('a refusal, silence, a missing voice, a long text or a slow answer all give the usual voice', async () => {
  const cases: [any, any?][] = [400, 403, 422].map((status) => [voices([new SarvamError('no', status)], [])])
  cases.push([voices([''], [])], [{ ...voices([], []), perform: undefined }], [voices([], []), { text: 'word '.repeat(110).trim() }])
  for (const [s, extra] of cases) {
    const made = await expressiveVoice({ ...line, ...extra }, s)
    assert.deepEqual([made.voice, made.duration, s.usual.length], ['usual', 3, 1])
    // The two voices are joined into one sound, so they need one rate.
    assert.equal(s.usual[0].rate, 24000)
    assert.doesNotMatch(s.usual[0].text, /</)
  }
  const slow = voices(['slow'], [])
  assert.equal((await expressiveVoice(line, slow, 90)).voice, 'usual')
  const dead = { ...voices(['slow'], []), speak: () => new Promise<never>(() => {}) }
  await assert.rejects(expressiveVoice(line, dead, 60), /too long/)
})

test('Sarvam gets the model, a storyteller and a fixed rate; without a model there is no such voice', async () => {
  const sent: any[] = []
  const reply = (async (_: string, init: any) => (sent.push(JSON.parse(init.body)), Response.json({ audios: ['x'] }))) as unknown as typeof fetch
  const s: any = createSarvam({ apiKey: 'k', expressive: MODEL, fetch: reply })
  await s.perform({ text: '<sad>x', language: 'te-IN', rate: 24000 })
  await s.speak({ text: 'x', language: 'te-IN' })
  assert.deepEqual(sent[0], { text: '<sad>x', language_code: 'te-IN', speaker: 'kavitha_te_narration', model: MODEL, speech_sample_rate: 24000, output_audio_codec: 'wav' })
  assert.notEqual(sent[1].model, MODEL)
  assert.ok(!('speech_sample_rate' in sent[1]))
  assert.ok(!('perform' in createSarvam({ apiKey: 'k' })))
})

// ---------- The whole way, on the public site ----------

const narrations = [
  'Meena drops an iron nail in the river! It sinks at once and is gone.',
  'Then a huge iron ship floats past her... How can that be possible?',
  'Her grandmother smiles and shares a secret. The ship is hollow, full of light air.',
  'Meena folds foil into a bowl. It floats, and now she knows why.',
]
const moods = [
  [{ mood: 'shout' }, { mood: 'sad', sound: 'cry' }],
  [{ mood: 'nonsense' }, { mood: 'confused' }],
  [{ mood: 'happy', sound: 'laugh' }],
  [{ mood: 'happy', sound: 'laugh' }, { mood: 'happy' }, { mood: 'sad' }],
]
const hindi = 'नदी में लोहे की कील डूब गई! वह चली गई।'
function site({ refuse = false } = {}) {
  const asked: any[] = []
  const spoken: any[] = []
  const chat = (value: unknown) => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] })
  const provider = (async (url: string, init: any) => {
    if (url.endsWith('/speech-to-text')) return Response.json({ words: [] })
    const body = JSON.parse(init.body)
    if (url.endsWith('/text-to-speech')) {
      spoken.push(body)
      return refuse && body.model === MODEL ? new Response(`{"error":"${MODEL} is not enabled"}`, { status: 422 }) : Response.json({ audios: [wav(2)] })
    }
    if (url.endsWith('/translate')) return Response.json({ translated_text: body.input.split('\n').map((x: string) => (x.length > 30 ? hindi : 'नाव')).join('\n') })
    if (url.endsWith('/systemone')) return Response.json({ answers: {} })
    asked.push(body)
    const system = body.messages[0].content
    if (system.startsWith('You direct')) return chat({ scenes: moods.map((delivery) => ({ delivery })) })
    if (system.startsWith('You change')) return chat({ scenes: [{ number: 2, narration: '<sad>A ship sinks slowly. Everyone is safe.', delivery: [{ mood: 'sad', sound: 'sigh' }] }], sums: [] })
    if (system.includes('editor of a short')) return chat({})
    return chat({
      title: 'Why ships float', art: 'paper/mango', cast: [{ id: 'ship', draw: 'a big ship' }],
      scenes: narrations.map((narration, i) => ({ ...(system.includes('PERFORMANCE') ? { narration: `<happy>${narration} [LAUGH]`, delivery: moods[i] } : { narration }), heading: `Idea number ${i + 1}`, items: ['Ship'], visual: 'A ship moves.', layout: ['left', 'top', 'right', 'wide'][i] })),
    })
  }) as unknown as typeof fetch
  const sarvam = createSarvam({ apiKey: 'k', expressive: MODEL, fetch: provider, delay: async () => {} })
  const options = { sarvam, counters: memoryCounters(), secret: 's' }
  const replies: string[] = []
  const call = async (path: string, body: any): Promise<any> => {
    const reply = await handlePublic(path, body, { ip: '203.0.113.7', host: 'x.test' }, options)
    replies.push(JSON.stringify(reply))
    return reply
  }
  const plan = async (voice?: string) => (await call('/api/plan', { topic: 'Why do ships float?', language: 'en-IN', voice })).body
  return { asked, spoken, call, plan, replies, options }
}
const words = ({ title, language, scenes }: any) => ({ title, language, scenes: scenes.map(({ narration, heading, items, delivery }: any) => ({ narration, heading, items, delivery })) })

test('an expressive plan has a plain narration and one repaired mood for each sentence', async () => {
  const s = site()
  const board = await s.plan('expressive')
  assert.deepEqual(board.scenes.map((x: any) => x.narration), narrations)
  assert.deepEqual(board.scenes.map((x: any) => x.delivery), [
    [{ mood: 'shout' }, { mood: 'sad', sound: 'cry' }],
    [{ mood: 'calm' }, { mood: 'confused' }],
    [{ mood: 'happy', sound: 'laugh' }, { mood: 'calm' }],
    [{ mood: 'happy' }, { mood: 'happy' }],
  ])
  assert.match(s.asked[0].messages[0].content, /PERFORMANCE/)
  const natural = await s.plan()
  assert.ok(natural.scenes.every((x: any) => !('delivery' in x)))
  assert.doesNotMatch(s.asked[1].messages[0].content, /PERFORMANCE|mood/)
  assert.equal((await s.call('/api/plan', { topic: 'Why do ships float?', language: 'en-IN', voice: 'loud' })).status, 400)
})

test('without the voice an expressive plan is a natural one, and nothing is written for it', async () => {
  const s = site()
  const { perform: _, ...sarvam } = s.options.sarvam as any
  const { body } = (await handleApi('/api/plan', { topic: 'Why do ships float?', language: 'en-IN', voice: 'expressive' }, sarvam)) as any
  assert.ok(body.scenes.every((x: any) => !('delivery' in x)))
  assert.equal((await handleApi('/api/delivery', { board: words(body) }, sarvam)).status, 503)
})

test('a ticket covers the text, the language and the delivery together', async () => {
  const s = site()
  const { ticket, scenes } = await s.plan('expressive')
  const [{ narration: text, delivery }] = scenes
  const voice = (extra: object) => s.call('/api/voice', { ticket, text, language: 'en-IN', delivery, ...extra })
  for (const wrong of [{ delivery: undefined }, { delivery: [{ mood: 'happy' }] }, { delivery: scenes[1].delivery }, { language: 'hi-IN' }, { text: `${text} <shout>` }])
    assert.equal((await voice(wrong)).status, 403)
  assert.equal(s.spoken.length, 0)
  const good = await voice({})
  assert.deepEqual([good.status, good.body.voice, good.body.duration], [200, 'expressive', 2])
  const plain = await s.plan()
  assert.equal((await s.call('/api/voice', { ticket: plain.ticket, text, language: 'en-IN', delivery })).status, 403)
  assert.ok(!('voice' in (await s.call('/api/voice', { ticket: plain.ticket, text, language: 'en-IN' })).body))
})

test('when access has ended the usual voice speaks, and no reply names the model', async () => {
  const s = site({ refuse: true })
  const { ticket, scenes } = await s.plan('expressive')
  const { status, body } = await s.call('/api/voice', { ticket, text: scenes[0].narration, language: 'en-IN', delivery: scenes[0].delivery })
  assert.deepEqual([status, body.voice], [200, 'usual'])
  assert.deepEqual(s.spoken.map((x) => x.model === MODEL), [true, false])
  await s.call('/api/delivery', { ticket: 'x' })
  assert.doesNotMatch(s.replies.join(), new RegExp(MODEL))
})

test('translations and edits keep the delivery and sign it', async () => {
  const s = site()
  const { ticket, checks: _, ...board } = await s.plan('expressive')
  const hi = (await s.call('/api/translate', { board: words(board), target: 'hi-IN' })).body
  assert.deepEqual(hi.scenes[0].delivery, board.scenes[0].delivery)
  assert.equal((await s.call('/api/voice', { ticket: hi.ticket, text: hindi, language: 'hi-IN', delivery: hi.scenes[0].delivery })).body.voice, 'expressive')
  const edit = (await s.call('/api/edit', { board, ticket, instruction: 'Make scene 2 sadder' })).body
  const scene = edit.board.scenes[1]
  assert.equal(scene.narration, 'A ship sinks slowly. Everyone is safe.')
  // Scenes 1 and 3 already have the two sounds of this video.
  assert.deepEqual(scene.delivery, [{ mood: 'sad' }, { mood: 'calm' }])
  assert.deepEqual(edit.board.scenes[2], board.scenes[2])
  assert.equal((await s.call('/api/voice', { ticket: edit.ticket, text: scene.narration, language: 'en-IN', delivery: scene.delivery })).status, 200)
  const forged = { ...board, scenes: board.scenes.map((x: any) => ({ ...x, delivery: [{ mood: 'angry' }] })) }
  assert.equal((await s.call('/api/edit', { board: forged, ticket, instruction: 'Make scene 2 sadder' })).status, 403)
})

test('a natural video gets a delivery for its own script only, a few times', async () => {
  const s = site()
  const { ticket, checks: _, ...board } = await s.plan()
  const ask = (extra: object = {}) => s.call('/api/delivery', { board: words(board), ticket, ...extra })
  assert.equal((await ask({ ticket: undefined })).status, 401)
  assert.equal((await ask({ board: { ...words(board), title: 'Another' } })).status, 403)
  assert.equal((await ask({ board: { ...words(board), scenes: [] } })).status, 400)
  const { status, body } = await ask()
  assert.equal(status, 200)
  assert.deepEqual(body.delivery[1], [{ mood: 'calm' }, { mood: 'confused' }])
  const voice = (t: string) => s.call('/api/voice', { ticket: t, text: narrations[1], language: 'en-IN', delivery: body.delivery[1] })
  assert.equal((await voice(body.ticket)).body.voice, 'expressive')
  assert.equal((await voice(ticket)).status, 403)
  // The new ticket is for voices, and not for more tickets.
  assert.equal((await ask({ ticket: body.ticket })).status, 403)
  assert.equal((await s.call('/api/edit', { board, ticket: body.ticket, instruction: 'Make scene 2 sadder' })).status, 403)
  for (let i = 0; i < 3; i++) assert.equal((await ask()).status, 200)
  assert.equal((await ask()).status, 429)
  // A translation has a script of its own.
  const hi = (await s.call('/api/translate', { board: words(board), target: 'hi-IN' })).body
  assert.ok(hi.scenes.every((x: any) => !('delivery' in x)))
  assert.equal((await s.call('/api/delivery', { board: words(hi), ticket: hi.ticket })).status, 200)
  assert.equal((await s.call('/api/delivery', { board: words(board), ticket: hi.ticket })).status, 403)
})

test('the status says expressive only when the voice is set, and never its name', async () => {
  const ask = async (options: object) => {
    const server = createAppServer({ apiKey: 'k', port: 0, ...options }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      return await (await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/status`)).json()
    } finally {
      server.closeAllConnections()
      server.close()
    }
  }
  const had = { ...process.env }
  const { GET } = await import('../api/[step].ts')
  const onVercel = async () => (await GET(new Request('https://x.test/api/status'))).json()
  try {
    Object.assign(process.env, { SARVAM_API_KEY: 'k', KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't' })
    delete process.env.SARVAM_EXPRESSIVE_MODEL
    assert.ok(!('expressive' in (await ask({}))))
    assert.ok(!('expressive' in (await onVercel())))
    process.env.SARVAM_EXPRESSIVE_MODEL = MODEL
    assert.deepEqual(await ask({}), { making: true, chat: true, expressive: true })
    assert.equal((await onVercel()).expressive, true)
    assert.doesNotMatch(JSON.stringify(await onVercel()), new RegExp(MODEL))
  } finally {
    for (const key of Object.keys(process.env)) if (!(key in had)) delete process.env[key]
    Object.assign(process.env, had)
  }
})
