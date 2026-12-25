/** The single seam between the interface and the harness backend. */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

export interface Source<T> { getSnapshot(): T; subscribe(listener: () => void): () => void }

/** A value that appears and disappears at runtime, such as an optional Remote namespace. */
export function createSlot<T>(): Source<T | undefined> & { set(value: T | undefined): void } {
  let value: T | undefined
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    set: (next) => { value = next; for (const listener of listeners) listener() },
  }
}

const idle: Source<any> = { getSnapshot: () => undefined, subscribe: () => () => {} }

export function useSource<T = any>(source: Source<T> | undefined): T {
  const from = (source ?? idle) as Source<T>
  return useSyncExternalStore(
    useCallback(listener => from.subscribe(listener), [from]),
    () => from.getSnapshot(),
  )
}

/** Unwrap a Remote result, throwing the Host's message. */
export async function call<T = any>(result: PromiseLike<any>): Promise<T> {
  const settled = await result
  if (settled && typeof settled === 'object' && 'ok' in settled) {
    if (!settled.ok) throw new Error(settled.error?.message ?? settled.error?.code ?? 'Request failed')
    return settled.value as T
  }
  return settled as T
}

export const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** Load one value from the backend, with reload. */
export function useLoad<T>(load: () => Promise<T>, deps: readonly unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true })
  const generation = useRef(0)
  const reload = useCallback(async () => {
    const mine = ++generation.current
    setState(previous => ({ ...previous, loading: true, error: undefined }))
    try {
      const data = await load()
      if (mine === generation.current) setState({ data, loading: false })
    } catch (error) {
      if (mine === generation.current) setState(previous => ({ ...previous, loading: false, error: messageOf(error) }))
    }
  }, deps)
  useEffect(() => { void reload() }, [reload])
  return { ...state, reload }
}

/** A question the agent is blocked on: a tool approval or a structured question. */
export interface Pending {
  key: number
  sessionId: string
  kind: 'approval' | 'question'
  request: any
  resolve(value: unknown): void
}

/** A document read by Sarvam Document Intelligence and sent with a message as text. */
export interface AttachedDocument { name: string; text: string }

/** Most characters of one document sent to the model. */
export const DOCUMENT_LIMIT = 40_000
const DOCUMENT_TAG = /^<document name="([^"]*)">/

/** One attached document as the text block the model reads; the transcript recognises it by its opening tag. */
export function documentBlock(document: AttachedDocument): string {
  const cut = document.text.length > DOCUMENT_LIMIT
  const body = cut ? `${document.text.slice(0, DOCUMENT_LIMIT)}\n\n[Truncated: the first ${DOCUMENT_LIMIT} of ${document.text.length} characters are shown.]` : document.text
  return `<document name="${document.name.replace(/"/g, "'")}">\n${body}\n</document>`
}

/** The document name of a text block that is an attached document, otherwise undefined. */
export const attachedDocumentName = (text: string): string | undefined => DOCUMENT_TAG.exec(text)?.[1]

export function createHarness(ctx: any, computer: Source<any> = idle) {
  let pending: readonly Pending[] = []
  let nextKey = 1
  const listeners = new Set<() => void>()
  const publish = (next: readonly Pending[]) => { pending = next; for (const listener of listeners) listener() }
  const interactions: Source<readonly Pending[]> = {
    getSnapshot: () => pending,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener) } },
  }

  const claim = (kind: Pending['kind']) => function (this: any, request: any, next: () => Promise<unknown>) {
    const sessionId = ctx.sessions.scopeOf(this)
    if (sessionId === undefined) return next()
    return new Promise((resolve, reject) => {
      const key = nextKey++
      const remove = () => publish(pending.filter(item => item.key !== key))
      publish([...pending, { key, sessionId, kind, request, resolve: (value) => { remove(); resolve(value) } }])
      request.signal?.addEventListener('abort', () => { remove(); reject(request.signal.reason) }, { once: true })
    })
  }
  ctx.effect(() => ctx.remote.$on('approval/request', claim('approval')), 'sarvam: approvals')
  ctx.effect(() => ctx.remote.$on('user-questions/request', claim('question')), 'sarvam: questions')

  const waitForContinuedQuestion = (projection: any, callId: string) => new Promise<boolean>((resolve) => {
    let stop = () => {}
    const check = () => {
      const question = projection.getSnapshot()?.active.find((item: any) => item.callId === callId)
      if (question?.state === 'continued') { stop(); resolve(true) }
      else if (question === undefined) { stop(); resolve(false) }
    }
    stop = projection.subscribe(check)
    check()
  })

  const restoreQuestion = async (sessionId: string, projection: any, question: any) => {
    const controller = new AbortController()
    try {
      const wait = ctx.remote.userQuestions.attachWait(sessionId, question.callId, controller.signal)
      const opening = await wait[Symbol.asyncIterator]().next()
      const current = projection.getSnapshot()?.active.find((item: any) => item.callId === question.callId)
      if (current === undefined) { controller.abort(); return }
      if (opening.done && current.state === 'open') console.warn('sarvam: pending question wait already ended', question.callId)
    } catch (error) { console.warn('sarvam: pending question reattachment', error) }
    if (pending.some(item => item.sessionId === sessionId && item.kind === 'question' && item.request.wait?.callId === question.callId)) {
      controller.abort()
      return
    }
    const key = nextKey++
    let visible = true
    let resolving = false
    const remove = () => {
      if (!visible) return
      visible = false
      controller.abort()
      publish(pending.filter(item => item.key !== key))
    }
    publish([...pending, {
      key, sessionId, kind: 'question',
      request: { questions: question.questions, wait: { callId: question.callId, timed: true } },
      resolve: async (answer: unknown) => {
        if (resolving) return
        resolving = true
        controller.abort()
        try {
          const current = projection.getSnapshot()?.active.find((item: any) => item.callId === question.callId)
          if (current?.state === 'open' && !await waitForContinuedQuestion(projection, question.callId)) { remove(); return }
          await call(ctx.remote.userQuestions.answer(sessionId, question.callId, answer))
          remove()
        } catch (error) {
          resolving = false
          console.warn('sarvam: pending question answer', error)
        }
      },
    }])
  }

  const restoreQuestions = (sessionId: string, session: any) => {
    const projection = session.projections.faceOf('userQuestions')
    for (const question of projection.getSnapshot()?.active ?? []) void restoreQuestion(sessionId, projection, question)
  }

  // A Session stays retained once opened (and while running) so its requests reach this page.
  const references = new Map<string, any>()
  const open = (sessionId: string) => {
    let reference = references.get(sessionId)
    if (reference === undefined) {
      reference = ctx.sessions.retain(sessionId, { source: 'controllerOperation' })
      references.set(sessionId, reference)
      reference.ready.catch((error: unknown) => { console.error(error) })
      void reference.ready.then(({ session }: any) => restoreQuestions(sessionId, session)).catch((error: unknown) => { console.warn('sarvam: pending question restore', error) })
    }
    return reference
  }
  const keepRunning = () => {
    const list = ctx.sessions.list.getSnapshot()
    for (const id of list.ids) if (list.byId[id]?.running) open(id)
  }
  ctx.effect(() => ctx.sessions.list.subscribe(keepRunning), 'sarvam: running sessions')
  keepRunning()

  /** Admit one prompt (or a leading-slash command) into a Session. */
  const send = async (sessionId: string, text: string, images: Array<{ mediaType: string; data: string; name: string }>, mode: 'queue' | 'steer', documents: readonly AttachedDocument[] = []) => {
    const { session } = await open(sessionId).ready
    if (text.startsWith('/') && images.length === 0 && documents.length === 0) {
      const result = await call<{ matched: boolean }>(session.command(text))
      if (result.matched) return
    }
    const submission = session.beginSubmission({ mode, text, attachments: [] })
    const content = [
      ...(text === '' ? [] : [{ type: 'text', text }]),
      ...images.map(image => ({ type: 'image', ...image })),
      ...documents.map(document => ({ type: 'text', text: documentBlock(document) })),
    ]
    await call(session.prompt(content, mode, undefined, submission.requestId))
  }

  /** Text another page hands to the home composer (Skills and Agents "create" buttons). */
  let draft = ''
  const takeDraft = () => { const value = draft; draft = ''; return value }
  const setDraft = (value: string) => { draft = value }
  /** The chat that should open with voice mode on, set by the new-chat screen. */
  let voiceChat = ''
  const startVoice = (sessionId: string) => { voiceChat = sessionId }
  const takeVoice = (sessionId: string) => { const wanted = voiceChat === sessionId; if (wanted) voiceChat = ''; return wanted }

  return {
    takeDraft, startVoice, takeVoice,
    setDraft,
    ctx,
    remote: ctx.remote as any,
    sessions: ctx.sessions,
    workspaces: ctx.workspaces,
    terminals: ctx.webTerminals,
    connection: ctx.connection,
    /** The computer-use permission Remote; undefined until that optional bundle's namespace is mounted. */
    computer,
    interactions,
    open,
    send,
  }
}

export type Harness = ReturnType<typeof createHarness>
