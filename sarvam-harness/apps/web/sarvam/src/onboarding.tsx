/** First-run key setup, shown while no provider key is configured. */
import { useEffect, useRef, useState } from 'react'
import { call, useLoad, type Harness } from './harness.ts'
import { Status, useAction } from './ui.tsx'
import { listRoutes, profileOf } from './providers.tsx'

const SKIPPED = 'sarvam-onboarding-skipped'
function skippedBefore() { try { return sessionStorage.getItem(SKIPPED) !== null } catch { return false } }
function rememberSkip() { try { sessionStorage.setItem(SKIPPED, '1') } catch { /* private window */ } }

/** Renders nothing while loading, when the key check fails, after a skip, or when a key is already configured. */
export function Onboarding({ harness }: { harness: Harness }) {
  const [closed, setClosed] = useState(skippedBefore)
  const needed = useLoad<boolean>(async () => {
    if (closed) return false
    const [{ routes }, settings] = await Promise.all([listRoutes(harness), call<any>(harness.remote.settings.describe())])
    const keys = [...new Set(routes.flatMap((route: any) => profileOf(settings.namespaces, route)?.apiKeyEnv ?? []))] as string[]
    // credentials.describe accepts at most 64 references per request.
    const info = await call<any>(harness.remote.credentials.describe(keys.slice(0, 64)))
    return keys.every(key => info[key]?.configured === false)
  }, [harness])
  if (closed || !needed.data) return null
  return <KeyDialog harness={harness} onSkip={() => { rememberSkip(); setClosed(true) }} onDone={() => setClosed(true)} />
}

function KeyDialog({ harness, onSkip, onDone }: { harness: Harness; onSkip(): void; onDone(): void }) {
  const [sarvam, setSarvam] = useState('')
  const [groq, setGroq] = useState('')
  const [groqOnly, setGroqOnly] = useState(false)
  const action = useAction()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  // Keys are already stored once the closing note shows, so dismissing it is not a skip.
  const dismiss = groqOnly ? onDone : onSkip
  const save = () => action.run(async () => {
    const first = sarvam.trim()
    const second = groq.trim()
    if (first) await call(harness.remote.credentials.set('SARVAM_API_KEY', first))
    if (second) await call(harness.remote.credentials.set('GROQ_API_KEY', second))
    if (first) return onDone()
    const settings = await call<any>(harness.remote.settings.describe())
    const revision = settings.namespaces.find((item: any) => item.ns === 'agent-default-model')?.revision
    await call(harness.remote.settings.mutate('agent-default-model', [
      { op: 'set', path: ['provider'], value: 'groq' }, { op: 'set', path: ['model'], value: 'openai/gpt-oss-120b' },
    ], revision))
    setSarvam(''); setGroq(''); setGroqOnly(true)
  })
  return (
    <dialog ref={dialog} className="onboarding" aria-labelledby="onboarding-title"
      onCancel={(event) => { event.preventDefault(); if (!action.busy) dismiss() }}
      onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); if (!action.busy) dismiss() } }}>
      {groqOnly ? (
        <div className="onboarding-done">
          <h2 id="onboarding-title">You are ready to chat</h2>
          <p>New chats use GPT OSS 120B on Groq. Voice, translation and documents need a Sarvam key, which you can add in Settings.</p>
          <footer><button type="button" className="button primary" autoFocus onClick={onDone}>Continue</button></footer>
        </div>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); if (sarvam.trim() || groq.trim()) void save() }}>
          <h2 id="onboarding-title">Welcome to Sarvam Harness</h2>
          <p>Add at least one API key to start.</p>
          <label className="labelled">
            <span>Sarvam API key</span>
            <input className="field" type="password" autoComplete="off" spellCheck={false} autoFocus
              value={sarvam} onChange={event => setSarvam(event.target.value)} />
          </label>
          <p>Get one at <a href="https://indus.sarvam.ai" target="_blank" rel="noreferrer">indus.sarvam.ai</a>.</p>
          <label className="labelled">
            <span>Groq API key</span>
            <input className="field" type="password" autoComplete="off" spellCheck={false}
              value={groq} onChange={event => setGroq(event.target.value)} />
          </label>
          <p>
            Free tier available, to try the harness for free:{' '}
            <a href="https://console.groq.com" target="_blank" rel="noreferrer">console.groq.com</a>.
          </p>
          <Status error={action.error} />
          <footer>
            <button type="button" className="button" disabled={action.busy} onClick={onSkip}>Skip for now</button>
            <button className="button primary" disabled={(!sarvam.trim() && !groq.trim()) || action.busy}>Save</button>
          </footer>
        </form>
      )}
    </dialog>
  )
}
