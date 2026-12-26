/** Turns a checked showcase into three.js meshes. All geometry is worked out from the numbers in the spec. */
import * as THREE from 'three'
import { toCreasedNormals } from '/vendor/three/addons/utils/BufferGeometryUtils.js'

/** A smooth line through the points. A point with a last extra 1 stays a corner. */
function curve(points, size, closed, smooth) {
  if (!smooth) return points.map((p) => p.slice(0, size))
  const n = points.length, out = []
  const at = (i) => points[closed ? (i + n) % n : Math.min(n - 1, Math.max(0, i))]
  const slope = (i, k) => (at(i)[size] ? 0 : (at(i + 1)[k] - at(i - 1)[k]) / 2)
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i), b = at(i + 1)
    const steps = a[size] && b[size] ? 1 : 10
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t
      out.push(Array.from({ length: size }, (_, k) =>
        a[k] * (2 * t3 - 3 * t2 + 1) + slope(i, k) * (t3 - 2 * t2 + t) + b[k] * (-2 * t3 + 3 * t2) + slope(i + 1, k) * (t3 - t2)))
    }
  }
  if (!closed) out.push(at(n - 1).slice(0, size))
  return out
}

function roundedBox([w, h, d], radius) {
  const n = 6, steps = 2 * n + 1
  const geometry = new THREE.BoxGeometry(2, 2, 2, steps, steps, steps)
  const half = [w / 2, h / 2, d / 2], r = Math.max(radius, 1e-4)
  const position = geometry.attributes.position, normal = geometry.attributes.normal
  for (let i = 0; i < position.count; i++) {
    const p = [position.getX(i), position.getY(i), position.getZ(i)].map((u, k) => {
      const step = Math.round(((u + 1) / 2) * steps), inner = Math.max(0, half[k] - r)
      const side = step <= n ? -1 : 1
      const edge = step <= n ? (n - step) / n : (step - n - 1) / n
      return side * (inner + r * Math.tan((edge * Math.PI) / 4))
    })
    const q = p.map((v, k) => Math.min(half[k] - r, Math.max(r - half[k], v)))
    const off = new THREE.Vector3(p[0] - q[0], p[1] - q[1], p[2] - q[2]).normalize()
    position.setXYZ(i, q[0] + off.x * r, q[1] + off.y * r, q[2] + off.z * r)
    normal.setXYZ(i, off.x, off.y, off.z)
  }
  return geometry
}

const spin = (profile) => toCreasedNormals(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 96), 0.7)

function cylinder({ r, h, top, round }) {
  const half = h / 2, out = [[0, -half]]
  const corner = (cx, cy, from) => {
    for (let i = 0; i <= 6; i++) {
      const a = from + (i / 6) * (Math.PI / 2)
      out.push([cx + round * Math.cos(a), cy + round * Math.sin(a)])
    }
  }
  corner(Math.max(0, r - round), -half + round, -Math.PI / 2)
  corner(Math.max(0, top - round), half - round, 0)
  out.push([0, half])
  return spin(out)
}

function extrude({ outline, depth, bevel, taper, pinch, smooth }) {
  const points = curve(outline, 2, true, smooth).map(([x, y]) => new THREE.Vector2(x, y))
  const clean = points.filter((p, i) => p.distanceTo(points[(i + 1) % points.length]) > 1e-4)
  let geometry = new THREE.ExtrudeGeometry(new THREE.Shape(clean), {
    depth: Math.max(1e-3, depth - 2 * bevel),
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 6,
    steps: 1,
  })
  geometry.translate(0, 0, -Math.max(1e-3, depth - 2 * bevel) / 2)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox, position = geometry.attributes.position
  if (taper !== 1 || pinch) {
    const middle = (min.x + max.x) / 2, reach = (max.x - min.x) / 2 || 1, tall = max.y - min.y || 1
    for (let i = 0; i < position.count; i++) {
      const up = (position.getY(i) - min.y) / tall, end = Math.abs(position.getX(i) - middle) / reach
      position.setZ(i, position.getZ(i) * (1 + (taper - 1) * up ** 1.5) * (1 - pinch * end ** 4))
    }
  }
  return toCreasedNormals(geometry, 0.75)
}

function tube({ path, r, smooth, closed }) {
  const points = curve(path, 3, closed, smooth).map((p) => new THREE.Vector3(...p))
  const line = new THREE.CurvePath()
  const last = closed ? points.length : points.length - 1
  for (let i = 0; i < last; i++) line.add(new THREE.LineCurve3(points[i], points[(i + 1) % points.length]))
  const geometry = new THREE.TubeGeometry(line, Math.max(64, points.length * 3), r, 24, closed)
  const made = [geometry]
  if (!closed) for (const end of [points[0], points.at(-1)]) made.push(new THREE.SphereGeometry(r, 24, 16).translate(end.x, end.y, end.z))
  return made
}

function geometries(part) {
  switch (part.shape) {
    case 'box': return [roundedBox(part.size, part.round)]
    case 'cylinder': return [cylinder(part)]
    case 'sphere': return [new THREE.SphereGeometry(part.r, 64, 40)]
    case 'torus': return [new THREE.TorusGeometry(part.r, part.thick, 32, 128, (part.arc * Math.PI) / 180)]
    case 'lathe': return [spin(curve(part.profile, 2, false, part.smooth).map(([r, y]) => [Math.max(0, r), y]))]
    case 'extrude': return [extrude(part)]
    default: return tube(part)
  }
}

/** Texture coordinates from the positions, so a grain has the same size on every shape. */
function project(geometry, scale) {
  const { position, normal } = geometry.attributes
  const uv = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i))
    const [u, v] = ny >= nx && ny >= nz ? [x, z] : nx >= nz ? [z, y] : [x, y]
    uv[i * 2] = u * scale
    uv[i * 2 + 1] = v * scale
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
}

/** A grain drawn from a fixed seed: the same on every device and every visit. */
function grain(kind) {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const size = 256, canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
  const pen = canvas.getContext('2d')
  pen.fillStyle = '#808080'
  pen.fillRect(0, 0, size, size)
  const dot = (x, y, w, h, light) => {
    pen.fillStyle = `rgb(${light} ${light} ${light})`
    pen.fillRect(x, y, w, h)
  }
  if (kind === 'brushed') for (let y = 0; y < size; y++) dot(0, y, size, 1, 90 + random() * 120)
  else if (kind === 'fabric') {
    for (let y = 0; y < size; y += 4) for (let x = 0; x < size; x += 4) dot(x, y, (x + y) % 8 ? 3 : 2, (x + y) % 8 ? 2 : 3, 80 + random() * 150)
  } else for (let i = 0; i < 9000; i++) dot(random() * size, random() * size, 1 + random() * 2, 1 + random() * 2, 60 + random() * 140)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

function material(finish, color, textures) {
  const base = { color, envMapIntensity: 1 }
  const map = (kind) => (textures[kind] ??= grain(kind))
  const kinds = {
    matte: () => ({ roughness: 0.72, bumpMap: map('matte'), bumpScale: 0.9 }),
    gloss: () => ({ roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }),
    metal: () => ({ metalness: 1, roughness: 0.17 }),
    brushed: () => ({ metalness: 1, roughness: 0.42, roughnessMap: map('brushed'), bumpMap: map('brushed'), bumpScale: 0.25 }),
    glass: () => ({ roughness: 0.04, metalness: 0, transmission: 0.92, thickness: 0.15, ior: 1.45, clearcoat: 1, envMapIntensity: 1.4 }),
    rubber: () => ({ roughness: 0.62, bumpMap: map('matte'), bumpScale: 0.3, specularIntensity: 0.6 }),
    fabric: () => ({ roughness: 0.95, bumpMap: map('fabric'), bumpScale: 2.2, sheen: 0.7, sheenRoughness: 0.6, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35) }),
    glow: () => ({ emissive: color, emissiveIntensity: 1.1, roughness: 0.4 }),
  }
  return new THREE.MeshPhysicalMaterial({ ...base, ...kinds[finish](), side: THREE.FrontSide })
}

/** The product as one group, in the units of the spec. */
export function buildProduct(spec) {
  const product = new THREE.Group(), textures = {}, materials = new Map()
  for (const part of spec.parts) {
    const key = `${part.finish} ${part.color}`
    if (!materials.has(key)) materials.set(key, material(part.finish, part.color, textures))
    const one = new THREE.Group()
    for (const geometry of geometries(part)) {
      if (['matte', 'rubber', 'fabric', 'brushed'].includes(part.finish)) project(geometry, part.finish === 'brushed' ? 1.3 : 2.2)
      // An open shell, such as a lamp shade, shows its inside too.
      const open = part.shape === 'lathe' && (part.profile[0][0] > 1e-3 || part.profile.at(-1)[0] > 1e-3)
      if (open && !materials.has(`${key} open`)) materials.set(`${key} open`, Object.assign(materials.get(key).clone(), { side: THREE.DoubleSide }))
      const mesh = new THREE.Mesh(geometry, materials.get(open ? `${key} open` : key))
      one.add(mesh)
    }
    one.position.set(...part.at)
    one.rotation.set(...part.turn.map((a) => (a * Math.PI) / 180))
    one.scale.set(...part.scale)

    const copies = []
    for (let i = 0; i < (part.ring?.count ?? 1); i++) {
      if (!part.ring) copies.push(one)
      else {
        const hub = new THREE.Group(), inner = one.clone()
        hub.position.set(...part.ring.about)
        inner.position.sub(hub.position)
        hub.add(inner)
        hub.rotation[part.ring.axis] = (i / part.ring.count) * Math.PI * 2
        copies.push(hub)
      }
    }
    for (const axis of part.mirror) {
      for (const copy of [...copies]) {
        const flip = new THREE.Group()
        flip.scale[axis] = -1
        flip.add(copy.clone())
        copies.push(flip)
      }
    }
    product.add(...copies)
  }
  return product
}
