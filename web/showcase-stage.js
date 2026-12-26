/** The photo studio: lights, backdrop, turntable, shadows and reflection. It draws one pose at a time. */
import * as THREE from 'three'
import { RoomEnvironment } from '/vendor/three/addons/environments/RoomEnvironment.js'
import { FACE, FOV, cameraFor } from '/showcase-motion.js'

/** Lets go of everything an object holds on the graphics card. */
export function disposeTree(root) {
  const seen = new Set()
  const drop = (thing) => {
    if (!thing || seen.has(thing)) return
    seen.add(thing)
    thing.source?.data?.close?.()
    thing.dispose?.()
  }
  root.traverse((node) => {
    drop(node.geometry)
    drop(node.skeleton)
    for (const material of [node.material].flat()) {
      if (!material) continue
      for (const value of Object.values(material)) if (value?.isTexture) drop(value)
      drop(material)
    }
  })
}

/** A room with big soft lamps, which is what metal and gloss show. */
function studio(renderer) {
  const room = new RoomEnvironment()
  room.traverse((node) => {
    // The room's own lamps are turned down, so that ours give the shapes.
    if (node.material?.emissiveIntensity > 1) node.material.emissiveIntensity *= 0.35
    if (node.isPointLight) node.intensity *= 0.6
  })
  const lamp = (w, h, x, y, z, power, tint = 0xffffff) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide }))
    panel.position.set(x, y, z)
    panel.lookAt(0, 0, 0)
    room.add(panel)
  }
  lamp(1.2, 7, -4.6, 1, 2.2, 5)
  lamp(0.7, 7, 4.6, 1, -0.5, 3.5, 0xfff2e4)
  lamp(5, 2.4, 0, 5, 1.5, 3)
  lamp(6, 0.5, 0, 0.6, -4.6, 2.5, 0xe4eeff)
  lamp(2.2, 7, 2.8, 0, 4.4, 0.02)
  const maker = new THREE.PMREMGenerator(renderer)
  const target = maker.fromScene(room, 0.03)
  maker.dispose()
  disposeTree(room)
  return target
}

const picture = (canvas) => Object.assign(new THREE.CanvasTexture(canvas), { colorSpace: THREE.SRGBColorSpace })
const sheet = (size) => Object.assign(document.createElement('canvas'), { width: size, height: size })

/** A soft round patch of shade. */
function patch() {
  const canvas = sheet(256), pen = canvas.getContext('2d')
  const fade = pen.createRadialGradient(128, 128, 0, 128, 128, 128)
  for (const [at, alpha] of [[0, 0.55], [0.45, 0.42], [0.7, 0.16], [1, 0]]) fade.addColorStop(at, `rgb(0 0 0 / ${alpha})`)
  pen.fillStyle = fade
  pen.fillRect(0, 0, 256, 256)
  return picture(canvas)
}

function blur(data, size, radius) {
  const out = new Float32Array(data.length)
  for (const [step, row] of [[1, size], [size, 1]]) {
    for (let a = 0; a < size; a++) {
      for (let b = 0; b < size; b++) {
        let total = 0
        for (let k = -radius; k <= radius; k++) total += data[a * row + Math.min(size - 1, Math.max(0, b + k)) * step] || 0
        out[a * row + b * step] = total / (2 * radius + 1)
      }
    }
    data.set(out)
  }
  return data
}

/** The dark under the product, where it nearly touches the table: its own outline seen from above, blurred. */
function contactShadow(renderer, product, reach) {
  const size = 256, target = new THREE.WebGLRenderTarget(size, size)
  const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0, 10)
  camera.position.y = -0.01
  camera.up.set(0, 0, 1)
  camera.lookAt(0, 1, 0)
  // Looking up from the table: the nearer a surface is, the darker it is marked.
  const near = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'varying float h; void main() { vec4 w = modelMatrix * vec4(position, 1.0); h = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'varying float h; void main() { gl_FragColor = vec4(vec3(pow(1.0 - clamp(h / 0.45, 0.0, 1.0), 2.0)), 1.0); }',
  })
  const scene = new THREE.Scene()
  scene.overrideMaterial = near
  const parent = product.parent
  scene.add(product)
  renderer.setRenderTarget(target)
  renderer.setClearColor(0x000000, 1)
  renderer.clear()
  renderer.render(scene, camera)
  const pixels = new Uint8Array(size * size * 4)
  renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels)
  renderer.setRenderTarget(null)
  renderer.setClearColor(0x000000, 0)
  parent.add(product)
  target.dispose()
  near.dispose()

  const shade = new Float32Array(size * size)
  for (let i = 0; i < shade.length; i++) shade[i] = pixels[i * 4] / 255
  const tight = blur(Float32Array.from(shade), size, 3), wide = blur(blur(shade, size, 11), size, 11)
  const canvas = sheet(size), pen = canvas.getContext('2d'), image = pen.createImageData(size, size)
  // Seen from below, the picture is upside down front to back against the plane it is laid on.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      image.data[y * size * 4 + x * 4 + 3] = Math.min(255, (tight[i] * 0.5 + wide[i] * 1.1) * 210)
    }
  }
  pen.putImageData(image, 0, 0)
  return picture(canvas)
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const isDark = ({ from, to }) => (luminance(from) + luminance(to)) / 2 < 0.45

export function createStage() {
  const canvas = document.createElement('canvas')
  // Throws where there is no WebGL; the page says so.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  const environment = studio(renderer)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.85
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)

  const key = new THREE.DirectionalLight(0xfff4e8, 1.5)
  key.position.set(2.5, 6, 3.5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 9
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  Object.assign(key.shadow.camera, { left: -2.2, right: 2.2, top: 2.6, bottom: -2.2, near: 1, far: 14 })
  const rim = new THREE.DirectionalLight(0xdfe9ff, 1.1)
  rim.position.set(-4, 3, -4)
  scene.add(key, rim)

  const turntable = new THREE.Group(), holder = new THREE.Group()
  scene.add(turntable)
  turntable.add(holder)

  const flat = (material, y) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.y = y
    return mesh
  }
  const shade = (opacity) => new THREE.MeshBasicMaterial({ map: patch(), transparent: true, opacity, depthWrite: false, toneMapped: false })

  // The table, one unit in radius, then scaled to the product.
  const table = new THREE.Group()
  const disc = new THREE.MeshPhysicalMaterial({ roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, envMapIntensity: 0.55 })
  const band = new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: 0.2 })
  const profile = [[0, -0.16], [0.975, -0.16], [1, -0.135], [1, -0.02], [0.985, -0.004], [0.97, 0], [0, 0]]
  const slab = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 128), disc)
  slab.receiveShadow = true
  const trim = new THREE.Mesh(new THREE.TorusGeometry(1.001, 0.009, 12, 160), band)
  trim.rotation.x = Math.PI / 2
  trim.position.y = -0.045
  table.add(slab, trim)
  const floor = flat(shade(0.55), -0.165)
  floor.renderOrder = -1
  scene.add(table, floor)

  // The reflection: the product drawn upside down into a picture, then laid faintly over the table top.
  const mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
  const gloss = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { seen: { value: mirror.texture }, size: { value: new THREE.Vector2(4, 4) }, strength: { value: 0.3 } },
    vertexShader: 'varying vec2 p; void main() { p = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D seen; uniform vec2 size; uniform float strength; varying vec2 p;
      void main() {
        vec2 at = gl_FragCoord.xy / size;
        vec4 sum = vec4(0.0);
        for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++)
          sum += texture2D(seen, at + vec2(x, y) * size.y * 0.0022 / size);
        sum /= 25.0;
        float edge = 1.0 - smoothstep(0.6, 0.96, length(p));
        gl_FragColor = vec4(sum.rgb / max(sum.a, 0.001), sum.a * strength * edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const shine = new THREE.Mesh(new THREE.CircleGeometry(0.97, 96), gloss)
  shine.rotation.x = -Math.PI / 2
  shine.position.y = 0.001
  const contact = flat(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }), 0.002)
  contact.renderOrder = 1
  table.add(shine)
  turntable.add(contact)

  let product = null, fit = { radius: 1, height: 1, deck: 1.2 }, points = [], colours = { from: '#f4f1ec', to: '#cfc8bd' }, painted = ''
  let backdrop = null

  function paint(width, height) {
    const name = `${width} ${height} ${colours.from} ${colours.to}`
    if (name === painted) return
    painted = name
    const sheetCanvas = Object.assign(document.createElement('canvas'), { width, height })
    const pen = sheetCanvas.getContext('2d')
    const fade = pen.createLinearGradient(0, 0, 0, height)
    fade.addColorStop(0, colours.from)
    fade.addColorStop(1, colours.to)
    pen.fillStyle = fade
    pen.fillRect(0, 0, width, height)
    // A lamp on the wall behind the product.
    const big = Math.max(width, height)
    const glow = pen.createRadialGradient(width / 2, height * 0.52, 0, width / 2, height * 0.52, big * 0.55)
    const bright = isDark(colours) ? 0.14 : 0.55
    for (let i = 0; i <= 8; i++) glow.addColorStop(i / 8, `rgb(255 255 255 / ${bright * (1 - i / 8) ** 2})`)
    pen.fillStyle = glow
    pen.fillRect(0, 0, width, height)
    // A little fixed grain, or video makes rings of a smooth fade.
    const tile = sheet(128), dots = tile.getContext('2d'), image = dots.createImageData(128, 128)
    let seed = 3
    for (let i = 0; i < image.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647
      image.data.fill(seed & 1 ? 255 : 0, i, i + 3)
      image.data[i + 3] = 5
    }
    dots.putImageData(image, 0, 0)
    pen.fillStyle = pen.createPattern(tile, 'repeat')
    pen.fillRect(0, 0, width, height)
    backdrop?.dispose()
    backdrop = picture(sheetCanvas)
    backdrop.generateMipmaps = false
    backdrop.minFilter = THREE.LinearFilter
    scene.background = backdrop
  }

  const caster = new THREE.Raycaster()
  /**
   * From where a point can be seen with nothing of the product in front of it: the nearest to straight ahead and level.
   * Answers { turn, height, cost } with the point right of the middle, and left of it.
   */
  function viewsOf(at) {
    const [x, y, z] = at
    const solid = []
    product.traverse((node) => node.isMesh && ![node.material].flat().some((m) => m.transparent || m.transmission > 0) && solid.push(node))
    /** What a ray from the camera meets, up to `past` behind the point. */
    const meet = (turn, height, past) => {
      const way = new THREE.Vector3(0, Math.sin(height), Math.cos(height)).applyAxisAngle(turntable.up, -turn)
      caster.set(new THREE.Vector3(x, y, z).addScaledVector(way, 6), way.negate())
      caster.far = 6 + past
      return caster.intersectObjects(solid, false)[0]
    }
    const search = (straight) => [1, -1].map((side) => {
      let best = { turn: straight + FACE * side, height: 0.2, cost: 9 }
      for (const height of [0.2, 0.36, 0.55, 0.8])
        for (const off of [FACE, 0.12, 0.75, 1.15, 1.6, 2.2]) {
          const cost = Math.abs(off - FACE) + (height - 0.2) * 1.1, turn = straight + off * side
          if (cost < best.cost && !meet(turn, height, -0.07)) best = { turn, height, cost }
        }
      return best
    })
    const views = search(Math.hypot(x, z) < 0.08 ? 0 : -Math.atan2(x, z))
    // Straight ahead is where the surface looks, once it is known: a wheel looks to its side, not away from the middle of the car.
    const { turn, height } = views[0].cost < views[1].cost ? views[0] : views[1]
    const hit = meet(turn, height, 0.1), looks = hit?.face?.normal.clone().transformDirection(hit.object.matrixWorld)
    if (!looks || Math.hypot(looks.x, looks.z) < 0.6) return views
    const better = search(-Math.atan2(looks.x, looks.z))
    return Math.min(...better.map(({ cost }) => cost)) < 0.6 ? better : views
  }

  return {
    canvas,
    setBackdrop(next) {
      colours = { ...next }
      const dark = isDark(colours)
      disc.color.set(colours.to).lerp(new THREE.Color(dark ? '#000000' : '#ffffff'), dark ? 0.45 : 0.5)
      band.color.set(dark ? '#c9a878' : '#d9d4cc')
      gloss.uniforms.strength.value = dark ? 0.42 : 0.26
      floor.material.opacity = dark ? 0.75 : 0.42
    },
    /** `object` in any units. Answers the points where they ended up on the table. */
    setProduct(object, spots = []) {
      object.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(object, true)
      // Checked before the old product goes, so a bad file changes nothing.
      if (box.isEmpty() || ![...box.min, ...box.max].every(Number.isFinite)) {
        disposeTree(object)
        throw new Error('There is nothing to see in this model.')
      }
      const middle = box.getCenter(new THREE.Vector3())
      let radius = 0
      const point = new THREE.Vector3()
      object.traverse((node) => {
        if (!node.isMesh) return
        node.castShadow = node.receiveShadow = true
        const position = node.geometry.attributes.position
        const step = Math.max(1, Math.floor(position.count / 3000))
        for (let i = 0; i < position.count; i += step) {
          node.getVertexPosition(i, point).applyMatrix4(node.matrixWorld)
          radius = Math.max(radius, Math.hypot(point.x - middle.x, point.z - middle.z))
        }
      })
      const tall = box.max.y - box.min.y
      if (product) {
        holder.remove(product)
        disposeTree(product)
      }
      const scale = 2 / Math.max(tall, radius * 2, 1e-9)
      const wrap = new THREE.Group()
      wrap.add(object)
      wrap.scale.setScalar(scale)
      wrap.position.set(-middle.x * scale, -box.min.y * scale + 0.003, -middle.z * scale)
      product = wrap
      holder.add(wrap)
      fit = { radius: radius * scale, height: tall * scale, deck: Math.max(0.75, radius * scale * 1.16 + 0.08) }
      table.scale.set(fit.deck, 1, fit.deck)
      floor.scale.setScalar(fit.deck * 1.7)
      contact.scale.setScalar(fit.deck * 0.96)
      turntable.rotation.y = 0
      turntable.updateMatrixWorld(true)
      contact.material.map?.dispose()
      contact.material.map = contactShadow(renderer, product, fit.deck * 0.96)
      contact.material.needsUpdate = true
      points = spots.map(({ label, at }) => ({
        label,
        at: at.map((v, i) => v * scale + wrap.position.getComponent(i)),
      }))
      for (const point of points) point.views = viewsOf(point.at)
      return points
    },
    resize(width, height) {
      if (canvas.width === width && canvas.height === height) return
      renderer.setSize(width, height, false)
      mirror.setSize(width, height)
      gloss.uniforms.size.value.set(width, height)
    },
    /** Draws the pose. Answers where the named point is on the picture, in pixels. */
    render(frame) {
      const { width, height } = canvas
      if (!product) return null
      paint(width, height)
      const aspect = width / height
      turntable.rotation.y = frame.turn

      const spot = points[frame.shown], at = cameraFor(frame, fit, spot?.at, aspect)
      const place = spot && new THREE.Vector3(...spot.at).applyAxisAngle(turntable.up, frame.turn)
      camera.aspect = aspect
      camera.position.set(...at.eye)
      camera.lookAt(...at.target)
      camera.setViewOffset(width, height, 0, -height * at.lift, width, height)
      camera.updateMatrixWorld()

      const background = scene.background
      scene.background = null
      table.visible = floor.visible = contact.visible = false
      turntable.scale.y = -1
      renderer.setRenderTarget(mirror)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      turntable.scale.y = 1
      table.visible = floor.visible = contact.visible = true
      scene.background = background
      renderer.render(scene, camera)

      if (!place) return null
      place.project(camera)
      return { x: ((place.x + 1) / 2) * width, y: ((1 - place.y) / 2) * height }
    },
    dispose() {
      if (product) disposeTree(product)
      disposeTree(table)
      disposeTree(floor)
      disposeTree(contact)
      backdrop?.dispose()
      mirror.dispose()
      environment.dispose()
      key.shadow.dispose()
      renderer.dispose()
    },
  }
}
