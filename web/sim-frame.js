/** Opens a simulation written by a model: a worker, inside a sandboxed frame. Neither can reach this page, its storage or a network. */
const POLICY = `default-src 'none'; script-src 'unsafe-inline' blob:; worker-src blob:; style-src 'unsafe-inline'`
const PAGE = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><style>html,body{margin:0;height:100%;background:#12111c}canvas{display:block;width:100%;height:100%}</style><canvas width="1280" height="720"></canvas><script>
// The code of the model runs in the worker only. This page passes messages on.
let worker
addEventListener('message', ({ data, source }) => {
  if (source !== parent || !data) return
  if (data.type === 'load') {
    worker = new Worker(URL.createObjectURL(new Blob([data.source], { type: 'text/javascript' })))
    worker.onmessage = (event) => parent.postMessage({ simulation: true, ...event.data }, '*')
    worker.onerror = (event) => { event.preventDefault(); parent.postMessage({ simulation: true, type: 'failed', message: event.message || 'the code could not start' }, '*') }
  } else if (data.type === 'start') {
    const canvas = document.querySelector('canvas').transferControlToOffscreen()
    worker.postMessage({ type: 'start', canvas }, [canvas])
  } else worker?.postMessage(data)
})
parent.postMessage({ simulation: true, type: 'open' }, '*')
<\/script>`

let source
const workerSource = () => (source ??= fetch('/sim-worker.js').then((response) => {
  if (!response.ok) throw new Error('The simulation could not be opened. Check your connection and try again.')
  return response.text()
}).catch((error) => {
  source = undefined
  throw error
}))
export const canSimulate = () => typeof Worker === 'function' && !!HTMLCanvasElement.prototype.transferControlToOffscreen

/** `hear` gets what the running simulation says. The frame waits out of sight until it is shown. */
export async function openSimulation({ design, code }, room, hear, signal) {
  const template = await workerSource()
  signal?.throwIfAborted()
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.title = design.title
  frame.tabIndex = -1
  frame.className = 'waiting'
  frame.srcdoc = PAGE
  const waiting = new Map()
  const listen = ({ source, data }) => {
    if (source !== frame.contentWindow || !data?.simulation) return
    if (data.type === 'failed') for (const { fail } of waiting.values()) fail(new Error(data.message))
    waiting.get(data.type)?.done(data)
    hear?.(data)
  }
  addEventListener('message', listen)
  const close = () => {
    removeEventListener('message', listen)
    // Taking the frame away ends its worker, also one that is stuck.
    frame.remove()
  }
  const answer = (type, seconds) => new Promise((resolve, reject) => {
    const end = (finish) => (value) => {
      clearTimeout(timer)
      waiting.delete(type)
      finish(value)
    }
    const timer = setTimeout(() => waiting.get(type)?.fail(new Error(`the simulation did not answer in ${seconds} seconds; it is stuck or far too slow`)), seconds * 1000)
    waiting.set(type, { done: end(resolve), fail: end(reject) })
  })
  const send = (message) => frame.contentWindow?.postMessage(message, '*')
  try {
    const open = answer('open', 10)
    room.append(frame)
    await open
    const settings = JSON.stringify({ words: design.words, design: { controls: design.controls, meters: design.meters, experiments: design.experiments } }).replace(/</g, '\\u003c')
    const ready = answer('ready', 5)
    // Functions, because a dollar sign in the code means something in a replacement text.
    send({ type: 'load', source: template.replace('SETTINGS', () => settings).replace('/*CODE*/', () => code) })
    await ready
  } catch (error) {
    close()
    throw error
  }
  return {
    frame, send, close,
    async review() {
      const reply = answer('reviewed', 30)
      send({ type: 'review' })
      return reply
    },
  }
}

// ---------- What the pages that show a simulation share ----------

export const WAYS = { up: 'Goes up', same: 'Stays the same', down: 'Goes down' }
/** Problems that make a simulation useless or untrue. Others are small flaws. */
export const serious = (problem) => /not a number|too slow|almost blank|nothing moves|changes nothing|did not answer|could not start|^error/.test(problem)
export const shown = (value) => {
  const size = Math.abs(value)
  return value.toLocaleString('en-IN', { maximumFractionDigits: size >= 100 ? 0 : size >= 10 ? 1 : 2 })
}

/** A round step for a slider, small enough that its start value is one of the stops. */
export const stepOf = ({ min, max, start }) => {
  const steps = [10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01].filter((step) => (max - min) / step >= 20)
  const fits = (value, step) => Math.abs(value / step - Math.round(value / step)) < 1e-6
  return steps.find((step) => fits(start - min, step) && fits(max - min, step)) ?? 'any'
}
