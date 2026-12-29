/** Asks for a showcase made from a sentence, and looks at it before it is shown. */
import * as THREE from 'three'
import { guestHeaders } from '/guest.js'
import { buildProduct } from '/showcase-shapes.js'
import { disposeTree } from '/showcase-stage.js'

export async function ask(body) {
  let response
  try {
    response = await fetch('/api/showcase', { method: 'POST', headers: { 'content-type': 'application/json', ...guestHeaders() }, body: JSON.stringify(body) })
  } catch {
    throw new Error('The server could not be reached. Check your connection and try again.')
  }
  const reply = await response.json().catch(() => ({}))
  if (response.ok && reply.spec) return reply
  const error = reply.error ?? 'Something went wrong.'
  throw new Error(response.status >= 500 && !/try again|paused|not switched on/i.test(error) ? `${error} Wait a minute and try again.` : error)
}

const SIZE = 160

/** How much of the picture is covered, and how long the longest connected patch is, both as shares. */
function measure(pixels) {
  const seen = new Uint8Array(SIZE * SIZE)
  let covered = 0, longest = 0
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || pixels[start * 4 + 3] < 128) continue
    const queue = [start]
    let left = SIZE, right = 0, low = SIZE, high = 0
    seen[start] = 1
    while (queue.length) {
      const at = queue.pop(), x = at % SIZE, y = Math.floor(at / SIZE)
      covered++
      left = Math.min(left, x)
      right = Math.max(right, x)
      low = Math.min(low, y)
      high = Math.max(high, y)
      for (const next of [x > 0 ? at - 1 : -1, x < SIZE - 1 ? at + 1 : -1, y > 0 ? at - SIZE : -1, y < SIZE - 1 ? at + SIZE : -1]) {
        if (next < 0 || seen[next] || pixels[next * 4 + 3] < 128) continue
        seen[next] = 1
        queue.push(next)
      }
    }
    longest = Math.max(longest, right - left + 1, high - low + 1)
  }
  return { covered: covered / seen.length, longest: longest / SIZE }
}

/**
 * Draws the product alone, framed as the studio frames it, from three sides.
 * Answers 'empty' or 'tiny' when there is hardly anything to see, and nothing when it is fine.
 */
export function lookProblem(spec) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false })
  const product = buildProduct(spec), scene = new THREE.Scene()
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE)
  const flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  try {
    renderer.setClearColor(0x000000, 0)
    scene.overrideMaterial = flat
    scene.add(product)
    product.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(product, true)
    const middle = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3())
    const half = Math.max(size.y, Math.hypot(size.x, size.z)) / 2 || 1
    const camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, half * 8)
    const pixels = new Uint8Array(SIZE * SIZE * 4)
    let covered = 0, longest = 0
    for (const turn of [0, 0.8, Math.PI / 2]) {
      camera.position.set(Math.sin(turn), 0.25, Math.cos(turn)).setLength(half * 3).add(middle)
      camera.lookAt(middle)
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels)
      const seen = measure(pixels)
      covered = Math.max(covered, seen.covered)
      longest = Math.max(longest, seen.longest)
    }
    return covered < 0.035 ? 'empty' : longest < 0.45 ? 'tiny' : undefined
  } finally {
    disposeTree(product)
    target.dispose()
    flat.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
