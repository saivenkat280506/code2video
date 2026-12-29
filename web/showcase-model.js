/** Opens a visitor's own .glb. It is read in the browser and nothing is sent or fetched from anywhere. */
import * as THREE from 'three'
import { GLTFLoader } from '/vendor/three/addons/loaders/GLTFLoader.js'

export const MAX_BYTES = 50 * 1024 * 1024
const NEEDS = {
  KHR_draco_mesh_compression: 'This model uses Draco compression, which this page cannot open. Export it again without compression.',
  EXT_meshopt_compression: 'This model uses Meshopt compression, which this page cannot open. Export it again without compression.',
  KHR_texture_basisu: 'This model uses KTX2 textures, which this page cannot open. Export it again with PNG or JPEG textures.',
}

/** Says why a file cannot be opened, or nothing if it looks fine. `buffer` is the whole file. */
export function problemWith(buffer) {
  if (buffer.byteLength > MAX_BYTES) return `This file is larger than ${MAX_BYTES / 1024 / 1024} MB.`
  const view = new DataView(buffer)
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) return 'This is not a .glb file.'
  if (view.getUint32(4, true) !== 2) return 'Only glTF 2.0 files can be opened.'
  let json
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, view.getUint32(12, true))))
  } catch {
    return 'This .glb file is damaged.'
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return 'This .glb file is damaged.'
  const need = Array.isArray(json.extensionsRequired) ? Object.keys(NEEDS).find((name) => json.extensionsRequired.includes(name)) : undefined
  if (need) return NEEDS[need]
  const external = [...(Array.isArray(json.buffers) ? json.buffers : []), ...(Array.isArray(json.images) ? json.images : [])].some(
    (item) => typeof item?.uri === 'string' && item.uri && !item.uri.startsWith('data:'),
  )
  if (external) return 'This model needs other files beside it. Export it as a single .glb.'
}

export async function loadModel(file) {
  if (file.size > MAX_BYTES) throw new Error(`This file is larger than ${MAX_BYTES / 1024 / 1024} MB.`)
  const buffer = await file.arrayBuffer()
  const problem = problemWith(buffer)
  if (problem) throw new Error(problem)
  const manager = new THREE.LoadingManager()
  manager.setURLModifier((url) => (/^(blob|data):/.test(url) ? url : 'data:,'))
  try {
    const { scene } = await new GLTFLoader(manager).parseAsync(buffer, '')
    // A model's own lamps and cameras would fight the studio.
    const extra = []
    scene.traverse((node) => (node.isLight || node.isCamera) && extra.push(node))
    for (const node of extra) node.removeFromParent()
    return scene
  } catch (error) {
    console.error(error)
    throw new Error('This .glb file could not be opened. It may be damaged or use a feature this page lacks.')
  }
}
