/**
 * Voice mode for one chat: speak a request, hear a short summary when the turn ends, answer approvals by voice.
 *
 * Voice may only answer what the agent asked: allow once or reject a tool call, or pick one listed option.
 * It never changes the chat's mode or permissions. Anything unclear is left to the on-screen buttons.
 */
import { useEffect, useRef, useState } from 'react'
import type { Pending } from './harness.ts'
import { Icon } from './icons.tsx'
import { FlowerSpinner } from './marks.tsx'
import { Tabs } from './ui.tsx'
import { Dropdown, languages } from './dropdown.tsx'
import { LANGUAGES } from '../../../../packages/client/ui-brand-official/src/client/studio/api.ts'
import { firstSentences, grantsAccess, hear, Listener, pickOption, say, setVoiceSettings, SPEAKERS, spokenText, stopSpeaking, useSpeaking, useVoiceSettings, yesOrNo, type ListenerState } from './voice.ts'

interface Props {
  sessionId: string
  running: boolean
  /** Approvals and questions this chat is waiting on, oldest first. */
  pending: readonly Pending[]
  /** Text of the latest assistant reply, if any. */
  lastReply: string | undefined
  /** Event sequence of the latest `workspace/changes` event, if any. */
  latestChangeSeq: number | undefined
  /** Event sequence of the newest loaded event of any kind. */
  latestSeq: number | undefined
  onSend(text: string): Promise<unknown>
  onClose(): void
}

const STATE_LABEL: Record<ListenerState, string> = { off: 'Microphone off', starting: 'Starting microphone…', listening: 'Listening', hearing: 'Hearing you…', paused: 'Paused' }

/** A spoken line for an approval or question; undefined when it can only be answered on screen. */
function promptFor(item: Pending): string | undefined {
  if (grantsAccess(item)) return 'The agent is asking for access to your computer. For safety, please answer that on screen.'
  if (item.kind === 'approval') return `The agent wants to use ${String(item.request.toolName ?? 'a tool').replace(/[_-]/g, ' ')}. Should I allow it? Say yes or no.`
  const questions: any[] = item.request.questions ?? []
  const only = questions[0]
  if (questions.length !== 1 || only.multiSelect || !only.options?.length) return 'The agent has a question for you. Please answer it on screen.'
  return `${spokenText(String(only.question))} Your options are: ${only.options.map((option: any) => option.label).join(', ')}.`
}

async function changeLine(sessionId: string, seq: number | undefined): Promise<string> {
  if (seq === undefined) return ''
  try {
    const response = await fetch(`api/changes.summary?${new URLSearchParams({ sessionId, seq: String(seq) })}`, { cache: 'no-store' })
    if (!response.ok) return ''
    const summary = await response.json() as { files: { path: string; added: number; deleted: number }[] }
    const files = summary.files.filter(file => !/(^|\/)(__pycache__|node_modules|\.git|dist|build)\//.test(file.path) && !file.path.endsWith('.pyc'))
    const total = files.length
    const added = files.reduce((count, file) => count + file.added, 0)
    const deleted = files.reduce((count, file) => count + file.deleted, 0)
    if (total === 0) return ''
    return `I changed ${total} ${total === 1 ? 'file' : 'files'}: ${added} lines added and ${deleted} removed. `
  } catch (_unreachable) { return '' /* The spoken summary goes on without the change count. */ }
}

export function VoiceMode({ sessionId, running, pending, lastReply, latestChangeSeq, latestSeq, onSend, onClose }: Props) {
  const settings = useVoiceSettings()
  const speaking = useSpeaking()
  const [state, setState] = useState<ListenerState>('off')
  const [heard, setHeard] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [queued, setQueued] = useState<{ text: string; deadline: number }>()
  const [now, setNow] = useState(Date.now())
  const listener = useRef<Listener>(undefined)
  // The latest values, read by the microphone callback, which outlives renders.
  const live = useRef({ pending, queued, settings, onSend, language: 'en-IN', changeSeq: latestChangeSeq, seq: latestSeq })
  live.current.pending = pending
  live.current.queued = queued
  live.current.settings = settings
  live.current.onSend = onSend
  live.current.changeSeq = latestChangeSeq
  live.current.seq = latestSeq
  // When the spoken question for an approval finished; only speech that starts after it can answer.
  const asked = useRef<{ key: number; at: number }>(undefined)

  const speakIn = () => settings.language !== 'unknown' ? settings.language : live.current.language
  const speak = (text: string) => say(text, speakIn()).catch((cause: unknown) => setError((cause as Error).message || 'Could not speak.'))

  const handle = async (clip: Blob, startedAt: number) => {
    listener.current?.pause(true)
    setBusy(true); setError('')
    try {
      const item = live.current.pending[0]
      const waiting = live.current.queued
      // Answers are classified from Saaras's English translation, which reads the same whatever language was spoken.
      const mode = item || live.current.settings.sendAs === 'english' ? 'translate' : 'codemix'
      const result = await hear(clip, mode)
      if (!result.text) return
      if (result.language) live.current.language = result.language
      setHeard(result.text)
      if (item) {
        // Speech that began before the question finished (or before it was asked) is never taken as an answer.
        if (asked.current?.key !== item.key || startedAt < asked.current.at) { await speak(`Sorry, I was still asking. ${promptFor(item) ?? ''}`); return }
        await answer(item, result.text)
        return
      }
      if (waiting) {
        // A "no" (cancel, ruko, nahi…) during the countdown cancels; anything else continues the message.
        if (yesOrNo(result.text) === 'no') { setQueued(undefined); void speak('Cancelled.'); return }
        queue(`${waiting.text} ${result.text}`)
        return
      }
      queue(result.text)
    } catch (cause) {
      setError((cause as Error).message || 'Could not understand that.')
    } finally {
      setBusy(false)
      listener.current?.pause(false)
    }
  }

  const queue = (text: string) => {
    const delay = live.current.settings.sendDelay
    if (delay <= 0) { void send(text); return }
    setQueued({ text, deadline: Date.now() + delay * 1000 })
  }

  const send = async (text: string) => {
    setQueued(undefined)
    try { await live.current.onSend(text) } catch (cause) { setError((cause as Error).message || 'Could not send.') }
  }

  const answer = async (item: Pending, english: string) => {
    if (grantsAccess(item)) { await speak('For safety, computer access can only be granted on screen.'); return }
    if (item.kind === 'approval') {
      const verdict = yesOrNo(english)
      if (verdict === undefined) { await speak('Sorry, I did not catch a clear yes or no. You can also use the buttons.'); return }
      item.resolve(verdict === 'yes' ? 'allowed-once' : 'rejected')
      void speak(verdict === 'yes' ? 'Allowed.' : 'Rejected.')
      return
    }
    const questions: any[] = item.request.questions ?? []
    const only = questions[0]
    if (questions.length !== 1 || only.multiSelect || !only.options?.length) { await speak('Please answer this one on screen.'); return }
    const labels: string[] = only.options.map((option: any) => String(option.label))
    const index = pickOption(labels, english)
    if (index === undefined) { await speak(`Sorry, which one? ${labels.join(', or ')}.`); return }
    item.resolve({ answers: [{ id: only.id, selected: [labels[index]!] }] })
    void speak(`${labels[index]}.`)
  }

  // Open the microphone for as long as voice mode is shown.
  useEffect(() => {
    const next = new Listener((clip, startedAt) => void handle(clip, startedAt), setState)
    listener.current = next
    next.start().catch((cause: unknown) => setError((cause as Error).message))
    return () => { next.stop(); stopSpeaking(); listener.current = undefined }
  }, [sessionId])

  // Countdown before a spoken message is sent.
  useEffect(() => {
    if (!queued) return
    const timer = setInterval(() => {
      setNow(Date.now())
      if (Date.now() >= queued.deadline) { clearInterval(timer); void send(queued.text) }
    }, 200)
    return () => clearInterval(timer)
  }, [queued])

  // Ask each new approval or question aloud; answers count only once the question has been heard.
  const first = pending[0]
  useEffect(() => {
    if (!first || asked.current?.key === first.key) return
    const key = first.key
    asked.current = { key, at: Number.POSITIVE_INFINITY }
    const line = promptFor(first)
    const heard = () => { if (asked.current?.key === key) asked.current = { key, at: Date.now() } }
    if (line) void speak(line).finally(heard)
    else heard()
  }, [first?.key])

  // A short spoken summary when a turn finishes.
  const wasRunning = useRef(running)
  // The newest event when the turn began: only a change summary logged after it belongs to this turn.
  const seqAtStart = useRef(latestSeq)
  useEffect(() => {
    const started = !wasRunning.current && running
    const finished = wasRunning.current && !running
    wasRunning.current = running
    if (started) seqAtStart.current = live.current.seq
    if (!finished || !settings.speakSummaries || pending.length > 0 || !lastReply) return
    const reply = lastReply
    // This turn's change summary event lands just after the turn ends; a turn that changed nothing has none.
    const timer = setTimeout(() => {
      const seq = live.current.changeSeq
      void (seq !== undefined && seq > (seqAtStart.current ?? Number.POSITIVE_INFINITY) ? changeLine(sessionId, seq) : Promise.resolve('')).then(changes => speak(`${changes}${firstSentences(spokenText(reply), 450)}`))
    }, 900)
    return () => clearTimeout(timer)
  }, [running])

  const seconds = queued ? Math.max(0, Math.ceil((queued.deadline - now) / 1000)) : 0
  const status = speaking ? 'Speaking…' : busy ? 'Understanding…' : STATE_LABEL[state]
  return (
    <div className="voice-mode" data-state={speaking ? 'speaking' : busy ? 'busy' : state} role="region" aria-label="Voice mode">
      <div className="voice-head">
        <span className="voice-orb" aria-hidden="true">{busy ? <FlowerSpinner size={14} /> : <Icon name={speaking ? 'speaker' : 'mic'} size={14} />}</span>
        <strong>{status}</strong>
        {first && !speaking && <span className="voice-hint">Say yes or no, or pick an option</span>}
        {!first && !queued && state === 'listening' && !busy && <span className="voice-hint">{running ? 'Speak to steer the agent' : 'Say what you want to build or fix'}</span>}
        <span className="grow" />
        {speaking && <button type="button" className="button" onClick={stopSpeaking}>Stop speaking</button>}
        <button type="button" className="icon-button" aria-label="Turn off voice mode" title="Turn off voice mode" onClick={onClose}><Icon name="close" /></button>
      </div>
      {queued && (
        <div className="voice-queued">
          <p>“{queued.text}”</p>
          <div className="voice-actions">
            <span>Sending in {seconds}s · say “cancel” to stop</span>
            <span className="grow" />
            <button type="button" className="button" onClick={() => setQueued(undefined)}>Cancel</button>
            <button type="button" className="button primary" onClick={() => void send(queued.text)}>Send now</button>
          </div>
        </div>
      )}
      {!queued && heard && <p className="voice-heard">Heard: “{heard}”</p>}
      {error && <p className="status error" role="alert">{error}</p>}
    </div>
  )
}

/** Voice preferences in Settings; stored in this browser. */
export function VoiceSettingsCard() {
  const settings = useVoiceSettings()
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState('')
  const test = async () => {
    setTesting(true); setError('')
    try { await say('Namaste! This is how Sarvam Harness sounds when it reads a summary.', settings.language === 'unknown' ? 'en-IN' : settings.language) } catch (cause) { setError((cause as Error).message) } finally { setTesting(false) }
  }
  return (
    <section className="settings-card">
      <h2>Voice</h2>
      <div className="setting-row">
        <div><strong>Language you speak</strong><small>Saaras v4 understands 22 Indian languages and code-mixed speech such as
          Hinglish. Replies are spoken in this language when Bulbul supports it, otherwise in English.</small></div>
        <Dropdown label="Language you speak" value={settings.language} options={[{ value: 'unknown', label: 'Detect automatically' }, ...languages(LANGUAGES)]} onChange={language => setVoiceSettings({ language })} />
      </div>
      <div className="setting-row">
        <div><strong>Send what you say</strong><small>As spoken keeps your words and mixed scripts. In English sends Saaras’s
          translation, which some models follow more reliably.</small></div>
        <Tabs label="Send what you say" value={settings.sendAs} onChange={sendAs => setVoiceSettings({ sendAs })} options={[['native', 'As spoken'], ['english', 'In English']]} />
      </div>
      <div className="setting-row">
        <div><strong>Read summaries aloud</strong><small>In voice mode, Bulbul says what changed and how the turn ended.</small></div>
        <Tabs label="Read summaries aloud" value={settings.speakSummaries ? 'on' : 'off'} onChange={value => setVoiceSettings({ speakSummaries: value === 'on' })} options={[['on', 'On'], ['off', 'Off']]} />
      </div>
      <div className="setting-row">
        <div><strong>Wait before sending</strong><small>Time to cancel a misheard request, by voice or with the button.</small></div>
        <Tabs label="Wait before sending" value={String(settings.sendDelay)} onChange={value => setVoiceSettings({ sendDelay: Number(value) })} options={[['0', 'Off'], ['3', '3 s'], ['5', '5 s']]} />
      </div>
      <div className="setting-row">
        <div><strong>Voice</strong><small>The Bulbul speaker used for summaries and questions.</small></div>
        <span className="row-actions">
          <Dropdown label="Voice" value={settings.speaker} options={SPEAKERS.map(name => ({ value: name, label: name.charAt(0).toUpperCase() + name.slice(1) }))} onChange={speaker => setVoiceSettings({ speaker })} />
          <button type="button" className="button" disabled={testing} onClick={() => void test()}>{testing ? 'Playing…' : 'Try it'}</button>
        </span>
      </div>
      {error && <p className="status error">{error}</p>}
    </section>
  )
}
