import * as T from 'three'
import {
  buildings,
  streetProps,
  plazaTrees,
  avenueTrees,
  pumps,
  huts,
  mountains,
  features,
  height,
  surface,
  noise,
  forbiddenZones,
  approach,
  bridgeAt,
} from '../shared/world.js'
import { WORLD as W } from '../shared/config.js'
const { sin, cos, hypot, floor, PI, abs } = Math
const n = W.cell
const shapes = {
  box: new T.BoxGeometry(),
  stone: new T.DodecahedronGeometry(1),
  leaf: new T.OctahedronGeometry(1),
  cone: new T.ConeGeometry(1, 1, 7),
  post: new T.CylinderGeometry(0.8, 1, 1, 7),
}
const matt = new T.MeshStandardMaterial({ roughness: 0.88, flatShading: true })
const leaf = ['#a94922', '#cd7226', '#bca440', '#e7a43a', '#8e983e']
const cladding = ['#d9cdb6', '#aa7556', '#bfbdb1', '#796a5c', '#90665c', '#a1b3ac']
const asphalt = '#585a5a',
  metal = '#283638',
  accent = '#ffab28'
// Build a low-poly crown from irregular clusters rather than a single convex hull.
function broadLeaf() {
  const positions = [],
    tint = []
  const tuft = new T.IcosahedronGeometry(1).attributes.position
  for (let i = 0; i < 34; i++) {
    const a = i * 2.39996,
      u = ((i + 0.5) / 34) * 2 - 1,
      w = Math.sqrt(1 - u * u)
    const x = 0.72 * w * sin(a),
      z = 0.72 * w * cos(a),
      y = 0.73 * u
    const size = 0.27 + 0.22 * noise(i, 11),
      value = 0.83 + u * 0.16
    for (let j = 0; j < tuft.count; j++) {
      const k =
        size * (0.87 + 0.28 * noise(i, Math.round(tuft.getX(j) * 21), Math.round(tuft.getZ(j) * 16)))
      positions.push(x + k * tuft.getX(j), y + k * tuft.getY(j), z + k * tuft.getZ(j))
      tint.push(value + noise(i, 16) * 0.2, value + 0.19 * noise(i, 3), value)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  geo.computeVertexNormals()
  return geo
}
shapes.crown = broadLeaf()
// Pointing individual boughs outward gives the silhouette a broken edge at close range.
function fir() {
  const pos = []
  const vertex = (x, y, z) => pos.push(x, y, z)
  for (let row = 0; row < 8; row++) {
    const h = row * 0.125,
      w = 1 - 0.107 * row
    for (let i = 0; i < 7; i++) {
      const a = (2 * PI * i) / 7 + row * 2.39
      const l = w * (0.78 + 0.22 * noise(i, row)),
        top = h + 0.23,
        low = h + 0.04 * noise(row, i)
      const x = sin(a) * l,
        z = cos(a) * l
      const lx = sin(a - 0.59) * l * 0.67,
        lz = cos(a - 0.59) * l * 0.67
      const rx = sin(a + 0.59) * l * 0.67,
        rz = cos(a + 0.59) * l * 0.67
      vertex(0, top, 0)
      vertex(lx, low + 0.02, lz)
      vertex(x, low, z)
      vertex(0, top, 0)
      vertex(x, low, z)
      vertex(rx, low + 0.02, rz)
      vertex(x, low, z)
      vertex(lx, low + 0.02, lz)
      vertex(0, h + 0.04, 0)
      vertex(x, low, z)
      vertex(0, h + 0.04, 0)
      vertex(rx, low + 0.02, rz)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  return geo
}
// Hipped tile roof, shared between apartment blocks.
const roofVertices = []
const roofBase = [
  [-1, 0, -1],
  [-1, 0, 1],
  [1, 0, 1],
  [1, 0, -1],
]
const ridge = [
  [-0.54, 1, 0],
  [-0.54, 1, 0],
  [0.54, 1, 0],
  [0.54, 1, 0],
]
for (let i = 0; i < 4; i++) {
  const j = (i + 1) % 4
  roofVertices.push(...roofBase[i], ...roofBase[j], ...ridge[i])
  if (i % 2) roofVertices.push(...ridge[i], ...roofBase[j], ...ridge[j])
}
shapes.hipRoof = new T.BufferGeometry()
shapes.hipRoof.setAttribute('position', new T.Float32BufferAttribute(roofVertices, 3))
shapes.hipRoof.computeVertexNormals()
shapes.fir = fir()
shapes.planter = new T.CylinderGeometry(1, 1, 1, 28)
const leafMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.98 })
const stamp = new T.Object3D(),
  color = new T.Color()
/** Local instance batches share geometry across streamed sections. */
function batch(group, shadows = true) {
  const pool = {}
  function put(shape, col, x, y, z, w, h, d, yaw = 0, tilt = 0, bank = 0) {
    ;(pool[shape] ??= []).push([col, x, y, z, w, h, d, yaw, tilt, bank])
  }
  function finish() {
    for (const [key, items] of Object.entries(pool)) {
      const mesh = new T.InstancedMesh(shapes[key], key === 'crown' ? leafMat : matt, items.length)
      mesh.castShadow = shadows
      mesh.receiveShadow = true
      items.forEach(([col, x, y, z, w, h, d, yaw, tilt, bank], i) => {
        stamp.position.set(x, y, z)
        stamp.scale.set(w, h, d)
        stamp.rotation.set(tilt, yaw, bank, 'YXZ')
        stamp.updateMatrix()
        mesh.setMatrixAt(i, stamp.matrix)
        mesh.setColorAt(i, color.set(col))
      })
      group.add(mesh)
    }
  }
  return { put, box: (...a) => put('box', ...a), finish }
}

function sign(group, text, x, y, z, width, angle = 0, bg = '#213e3a', fg = '#ffffff') {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 100
  const p = c.getContext('2d')
  p.fillStyle = bg
  p.fillRect(0, 0, 512, 100)
  p.strokeStyle = fg
  p.lineWidth = 4
  p.strokeRect(7, 7, 498, 86)
  p.textAlign = 'center'
  p.fillStyle = fg
  p.font = 'bold 54px sans-serif'
  p.fillText(text, 256, 69, 470)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  const panel = new T.Mesh(
    new T.PlaneGeometry(width, (width * 100) / 512),
    new T.MeshBasicMaterial({ map })
  )
  panel.rotation.y = angle
  panel.position.set(x, y, z)
  group.add(panel)
}

function plaza(group, box, put) {
  const stone = '#c6c1af',
    pave = '#8b918e',
    white = '#e1ddc6'
  // Planted islands leave every forecourt bay and the cross-street open.
  for (const { x, z } of plazaTrees) {
    put('planter', stone, x, 0.085, z, 2.52, 0.17, 2.52)
    put('planter', '#798846', x, 0.175, z, 2.31, 0.1, 2.31)
    for (let j = 0; j < 7; j++) {
      const a = (2 * PI * j) / 7,
        dx = sin(a),
        dz = cos(a)
      const k = 0.3 + noise(x, z, j) * 0.4
      put(
        'stone',
        j % 3 ? '#5c7935' : '#82933a',
        x + dx * 1.76,
        0.24 + k * 0.22,
        z + dz * 1.76,
        k,
        k * 0.73,
        k * 0.77,
        a,
        k
      )
      put(
        'cone',
        j % 2 ? '#b4b55c' : '#798344',
        x + dx * 1.3,
        0.52,
        z + dz * 1.3,
        0.2,
        0.77,
        0.24,
        a,
        0.33
      )
    }
    // Fallen leaves collect in arcs near the raised kerb.
    for (let i = 0; i < 22; i++) {
      const a = noise(x, z, i) * PI * 2,
        r = 2.61 + noise(x + 4, z, i) ** 2 * 1.45
      put(
        'leaf',
        leaf[i % leaf.length],
        x + r * sin(a),
        0.019 + i * 0.00032,
        z + r * cos(a),
        0.091,
        0.011,
        0.064,
        a
      )
    }
    if (z === -31) continue
    const dir = z > 0 ? 1 : -1
    // Street lamps with amber safety sleeves and paired fixture arms.
    box(metal, x, 3.8, z - dir * 3.1, 0.14, 7.6, 0.14)
    box(metal, x, 0.49, z - dir * 3.1, 0.32, 0.98, 0.32)
    box(accent, x, 0.98, z - dir * 3.1, 0.33, 0.13, 0.33)
    for (const d of [-1, 1]) {
      box(metal, x + d * 0.8, 7.5, z - dir * 3.1, 1.74, 0.11, 0.14, 0, 0, d * 0.25)
      box(metal, x + d * 1.9, 7.7, z - dir * 3.1, 1.04, 0.18, 0.44)
      box('#fff7d2', x + d * 1.9, 7.59, z - dir * 3.1, 1, 0.08, 0.42)
    }
    // Timber benches and litter bins along shaded sidewalk.
    const bz = z + dir * 3.09
    for (const d of [-1, 1]) {
      box(metal, x + 0.89 * d, 0.27, bz, 0.12, 0.54, 0.56)
      box(metal, x + 0.89 * d, 0.72, bz - dir * 0.28, 0.1, 0.76, 0.1)
    }
    for (let j = 0; j < 4; j++) box('#b97840', x, 0.54, bz + dir * (j - 1.5) * 0.16, 2.31, 0.077, 0.14)
    for (let j = 0; j < 3; j++) box('#ae6037', x, 0.73 + j * 0.16, bz - dir * 0.245, 2.31, 0.14, 0.08)
    put('planter', metal, x - 1.67, 0.43, bz, 0.31, 0.86, 0.31)
    put('planter', '#8a999d', x - 1.67, 0.86, bz, 0.33, 0.12, 0.33)
    // Concrete islands have individual paving stones and a low raised curb.
    for (const d of [-1, 1])
      for (let j = 0; j < 7; j++) {
        box(pave, x + d * 2.85, 0.042, z + (j - 3) * 1.25, 1.12, 0.084, 1.225)
        box(stone, x + d * 3.47, 0.07, z + (j - 3) * 1.25, 0.18, 0.14, 1.228)
      }
    for (const d of [-1, 1]) {
      box(pave, x, 0.046, z + d * 3.32, 4.59, 0.092, 2.1)
      box(stone, x, 0.074, z + d * 4.38, 7.1, 0.15, 0.18)
    }
  }
  for (const { x, z } of avenueTrees) {
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4,
        r = 0.78 + 1.12 * noise(x, z, i),
        size = 0.28 + 0.38 * noise(i, x, z)
      put(
        'stone',
        i % 3 ? '#667e43' : '#998938',
        x + sin(a) * r,
        0.16,
        z + cos(a) * r,
        size,
        0.72 * size,
        0.84 * size,
        a
      )
    }
  }
  for (const dir of [-1, 1]) {
    for (let i = 0; i < 34; i++) box('#b0a38b', dir * (6.74 + i * 1.39), 0.035, 52.4, 1.36, 0.072, 2.4)
    for (const z of [54.6, -54.6]) box('#b1b2a1', dir * 30, 0.066, z, 48, 0.139, 0.24)
  }
  // Road paint follows the same sixty-metre grid as the driving surface.
  for (const axis of [0, 1])
    for (const lane of [-120, -60, 0, 60, 120]) {
      const stripe = (c, along, across, length, width) =>
        box(
          c,
          axis ? lane + across : along,
          0.011,
          axis ? along : lane + across,
          axis ? width : length,
          0.013,
          axis ? length : width
        )
      for (const mid of [-90, -30, 30, 90]) {
        if (!axis && lane === 0) continue
        if (axis && abs(lane) < 100 && abs(mid) < 60) continue
        for (const d of [-1, 1]) {
          stripe('#c9c6ae', mid, d * 4.38, 44, 0.093)
          for (let j = -4; j <= 4; j++) stripe('#dfdcca', mid + d * 22.2, j * 0.927, 2.38, 0.47)
          stripe('#d9d4bf', mid + d * 20.31, 2.21 * d, 0.24, 4.24)
        }
        for (let j = -3; j <= 3; j++) stripe('#dfcf96', mid + j * 5.96, 0, 2.87, 0.121)
      }
    }
  // Zebra crossings and double amber lines separate the service court and avenue.
  for (const d of [-1, 1]) {
    for (let j = -5; j <= 5; j++) box(white, j * 0.86, 0.008, d * 8.6, 0.48, 0.015, 2.75)
    for (let j = -5; j <= 5; j++) box(white, d * 8.6, 0.008, j * 0.86, 2.75, 0.015, 0.48)
    for (const z of [-0.16, 0.16]) box('#e9b957', d * 44, 0.008, z, 64, 0.014, 0.1)
    for (const z of [-5.1, 5.1]) box(white, d * 44, 0.008, z, 68, 0.014, 0.12)
  }
  for (let x = -54; x <= 72; x += 18) {
    for (const d of [-1, 1]) {
      const z = d * 15
      box(white, x, 0.008, z, 0.36, 0.016, 3.8)
      for (const dir of [-1, 1]) box(white, x + dir * 0.54, 0.008, z - 1.44, 0.32, 0.016, 2, dir * 0.61)
      if (x === 0) continue
      for (const sign of [-1, 1]) box(white, x + sign * 4.2, 0.008, z, 0.1, 0.016, 6)
    }
  }
  for (const d of [-1, 1]) {
    box(metal, d * 6.92, 4.76, 13.9, 4.25, 0.12, 0.17)
    box(metal, d * 5.55, 4.76, 13.9, 5.13, 1.08, 0.14)
  }
  sign(group, '↑   JAVOROVÝ VRCH   1,1 km', -5.55, 4.76, 14.02, 5, 0, '#1c5b4b')
  sign(group, '↑   ČERPACIA STANICA', 5.55, 4.76, 14.02, 5, 0, '#2c577d')
}
// Service avenue: keep the northbound approach and all eight workshop lanes clear.
function streetLife(group, box, put) {
  for (const { x, z, kind } of streetProps) {
    const red = '#bb4635',
      cream = '#fff0c8',
      green = '#16524b',
      wood = '#995839'
    const b = (c, dx, y, dz, w, h, d) => box(c, x + dx, y, z + dz, w, h, d)
    const pole = (c, dx, y, dz, r, h) => put('planter', c, x + dx, y, z + dz, r, h, r)
    if (kind === 'hydrant') {
      pole(red, 0, 0.54, 0, 0.164, 0.77)
      pole(metal, 0, 0.23, 0, 0.218, 0.14)
      pole(cream, 0, 0.77, 0, 0.177, 0.09)
      put('stone', red, x, 0.925, z, 0.178, 0.13, 0.178)
      b(red, 0, 0.61, 0, 0.56, 0.165, 0.16)
      for (const d of [-1, 1]) b(metal, 0.27 * d, 0.61, 0, 0.067, 0.21, 0.21)
    } else if (kind === 'stop') {
      b('#7c9094', 0, 0.085, 0, 6, 0.17, 2.52)
      for (const d of [-1, 1]) {
        b(green, d * 2.52, 1.52, -0.72, 0.112, 2.9, 0.13)
        b(metal, d * 1.35, 0.39, 0, 0.14, 0.56, 0.42)
      }
      b('#62838a', 0, 1.54, -0.74, 5, 2.41, 0.07)
      b(wood, 0, 0.649, 0, 3.8, 0.14, 0.55)
      b(wood, 0, 0.991, -0.27, 3.8, 0.52, 0.082)
      b(green, 0, 2.97, 0, 5.75, 0.26, 2.38)
      b(accent, 0, 2.86, 1.19, 5.76, 0.082, 0.043)
      b(cream, 1.93, 1.79, -0.67, 0.8, 1.29, 0.033)
      for (let j = 0; j < 7; j++) b(green, 1.93, 2.26 - j * 0.14, -0.64, 0.62, 0.045, 0.02)
      sign(group, 'BUS   /   PODHORIE', x, 3.04, z + 1.23, 3.26, 0, green)
    } else if (kind === 'cafe') {
      b(green, 0, 1.52, 0, 5.16, 3.04, 3.04)
      b(wood, 0, 1.12, 1.76, 4.93, 0.137, 0.61)
      b(metal, 0, 1.859, 1.536, 4.51, 1.336, 0.07)
      for (let i = -5; i <= 5; i++) {
        box(i % 2 ? red : cream, x + i * 0.46, 2.66, z + 1.98, 0.461, 0.089, 1.19, 0, 0.23)
        b(i % 2 ? red : cream, i * 0.46, 2.41, 2.54, 0.461, 0.24, 0.08)
      }
      for (let i = 0; i < 5; i++) {
        pole(cream, -1.69 + i * 0.24, 1.305, 1.78, 0.084, 0.22)
        pole(red, -1.69 + i * 0.24, 1.327, 1.78, 0.087, 0.086)
      }
      b(cream, 1.06, 1.49, 1.71, 1.18, 0.61, 0.41)
      b(red, 1.06, 1.54, 1.94, 0.97, 0.16, 0.056)
      b(metal, 0, 3.06, 0, 5.54, 0.189, 3.38)
      sign(group, 'KÁVA   /   4×4', x, 3.39, z + 1.45, 3.75, 0, red, cream)
    } else {
      pole(metal, 0, 1.4, 0, 0.05, 2.8)
      pole(wood, 0, 0.976, 0, 0.8, 0.087)
      put('cone', red, x, 2.74, z, 1.76, 0.68, 1.76)
      pole(cream, 0, 2.4, 0, 1.678, 0.12)
      for (const d of [-1, 1]) {
        pole(metal, d * 1.11, 0.34, 0, 0.094, 0.68)
        pole(green, d * 1.11, 0.66, 0, 0.34, 0.1)
      }
    }
  }
  for (const x of [-7, 7])
    for (const z of [-7, 7]) {
      const dir = Math.sign(z)
      box(metal, x, 1.89, z, 0.125, 3.78, 0.125)
      box(metal, x, 3.27, z, 0.426, 1.21, 0.38)
      for (let i = 0; i < 3; i++)
        put(
          'stone',
          i === 2 ? '#4ed69a' : '#472e2c',
          x,
          3.6 - i * 0.335,
          z + dir * 0.193,
          0.13,
          0.13,
          0.052
        )
      box('#ded4b8', x, 0.715, z, 0.137, 0.38, 0.137)
    }
}

function town(software) {
  const group = new T.Group(),
    { box, put, finish } = batch(group)
  plaza(group, box, put)
  streetLife(group, box, put)
  // Keep the solid shells and window bands. Cull small facade trim by block.
  const blocks = new Map()
  for (const { x, z, h } of buildings) {
    const bx = floor(x / 60) * 60 + 30,
      bz = floor(z / 60) * 60 + 30,
      key = bx + ',' + bz
    if (!blocks.has(key)) {
      const trim = new T.Group()
      group.add(trim)
      blocks.set(key, { trim, bx, bz, ...batch(trim, false) })
    }
    const detail = blocks.get(key).box
    const seed = noise(z, x),
      c = cladding[floor(seed * cladding.length)]
    box(c, x, h / 2, z, 17, h, 17)
    box(metal, x, h, z, 17.7, 0.45, 17.7)
    const oldTown = seed < 0.52,
      brick = seed > 0.79
    const canopy = ['#23655e', '#984631', '#bd7e32', '#2c5361'][floor(noise(x, z, 38) * 4)]
    const facing = abs(x) > abs(z) ? (x < 0 ? 1 : 3) : z < 0 ? 0 : 2
    if (oldTown) {
      const tile = seed < 0.25 ? '#84402e' : '#42515c'
      put('hipRoof', tile, x, h + 0.19, z, 9.13, 3.8, 9.13, (facing * PI) / 2)
      box('#795343', x + 3.75, h + 2, z - 3.1, 0.92, 3.99, 1.05)
      box(metal, x + 3.75, h + 4.05, z - 3.1, 1.14, 0.21, 1.29)
    } else {
      box('#737d7a', x + 2, h + 0.85, z + 2, 6, 1.55, 3)
      detail(metal, x + 2, h + 0.88, z + 3.55, 5.51, 1.07, 0.15)
      for (let j = 0; j < 4; j++)
        detail('#cccbc1', x + 2, h + 0.5 + j * 0.24, z + 3.67, 5.46, 0.06, 0.12)
      detail(metal, x - 5, h + 1.86, z + 3, 0.084, 3.75, 0.084)
      detail(metal, x - 5, h + 3.43, z + 3, 1.9, 0.082, 0.082)
    }

    box('#a2a19a', x, 0.13, z, 20, 0.26, 20)
    for (let i = -9; i <= 9; i += 1.5) {
      for (const d of [-1, 1]) {
        detail('#817f75', x + i, 0.263, z + d * 9.23, 0.023, 0.009, 1.42)
        detail('#817f75', x + d * 9.23, 0.263, z + i, 1.42, 0.009, 0.023)
      }
    }
    box('#d7d1c5', x, h - 0.4, z, 17.4, 0.33, 17.4)
    for (const d of [-1, 1]) {
      box('#e9dcc5', x + d * 8.38, h / 2, z, 0.36, h, 17.35)
      box('#c9ccc4', x + d * 9.94, 0.165, z, 0.17, 0.33, 20)
      box('#c9ccc4', x, 0.165, z + d * 9.94, 20, 0.33, 0.17)
    }
    for (let k = 0; k < 4; k++) {
      const a = (PI * k) / 2,
        s = sin(a),
        f = cos(a)
      const facade = (col, dx, dy, dz, w, H, d, draw = detail) =>
        draw(col, x + s * dz + f * dx, dy, z + f * dz - s * dx, w, H, d, a)
      const street = k === facing
      const stone = brick ? '#d5b997' : '#e0d9c7'
      facade('#364852', 0, 1.7, 8.52, 16.3, 2.95, 0.15, box)
      facade(canopy, 0, 3.23, 9, 16.2, 0.35, 1.35, box)
      facade(stone, 0, 3.54, 8.61, 17.34, 0.14, 0.29)
      for (const side of [-1, 1]) {
        facade(metal, side * 7.9, h / 2, 8.604, 0.112, h, 0.126)
        facade(stone, side * 1.04, 1.66, 8.681, 0.27, 2.83, 0.24)
        facade('#668897', side * 0.452, 1.59, 8.647, 0.836, 2.56, 0.083)
        facade('#e0b364', side * 0.162, 1.51, 8.725, 0.044, 0.56, 0.056)
        facade('#aaa293', side * 4.54, 0.451, 8.63, 6.83, 0.391, 0.29)
        for (let bay = 0; bay < 3; bay++) {
          const dx = side * (2.27 + bay * 2.262)
          const light = noise(x + side * bay, z, k) > 0.7
          facade(light ? '#c28755' : '#55727b', dx, 1.77, 8.61, 2.105, 2.23, 0.092)
          facade(light ? '#ffde9e' : '#9ab6b3', dx, 2.61, 8.67, 2.1, 0.44, 0.035)
          facade(metal, dx, 2.35, 8.69, 2.13, 0.09, 0.04)
          if (street) {
            facade('#6d4c3b', dx, 0.992, 8.71, 2, 0.162, 0.13)
            for (let j = -1; j < 2; j++)
              facade(
                j === 1 ? canopy : '#e5bf85',
                dx + j * 0.51,
                1.22,
                8.705,
                0.32,
                0.4 + noise(x + j, z) * 0.37,
                0.078
              )
          }
        }
      }
      if (street) {
        const name = [
          'PEKÁREŇ',
          'ATELIÉR',
          'HORSKÝ HOTEL',
          'CYKLO',
          'POTRAVINY',
          'LEKÁREŇ',
          'BISTRO',
          'KNIHY',
        ][floor(noise(x, z, 2) * 8)]
        sign(blocks.get(key).trim, name, x + s * 9.706, 3.18, z + f * 9.706, 4.35, a, canopy, '#fff2d6')
        for (let i = -6; i <= 6; i++)
          facade(i % 2 ? canopy : '#efe1be', i * 1.14, 2.92, 9.59, 1.14, 0.265, 0.132)
      }
      for (let y = 5.5; y < h - 0.8; y += 3.25) {
        facade(oldTown ? '#746e61' : '#344855', 0, y, 8.521, 15.09, 2, 0.106, box)
        if (!oldTown) facade(brick ? '#704832' : stone, 0, y - 1.11, 8.58, 16.76, 0.18, 0.23, box)
        for (let u = -6; u < 8; u += 3) {
          const lit = noise(x + u, z + y, k)
          const w = oldTown ? 1.66 : 2.55
          facade(metal, u, y, 8.604, w + 0.17, 2.11, 0.125)
          facade(lit > 0.83 ? '#e7b577' : '#526e7b', u, y, 8.68, w, 1.91, 0.068)
          facade(lit > 0.83 ? '#ffe4a7' : '#86a3ac', u, y + 0.514, 8.72, w, 0.84, 0.025)
          facade(stone, u, y, 8.753, 0.069, 2, 0.076)
          facade(stone, u, y - 1.068, 8.746, w + 0.31, 0.126, 0.37)
          if (lit < 0.38) facade('#d7c6a9', u, y + 0.74, 8.769, w, 0.431, 0.031)
          if ((street || k === (facing + 1) % 4) && abs(u) === 3 && h > 9) {
            facade(stone, u, y - 1.18, 9, 2.75, 0.19, 1.27)
            facade(metal, u, y - 0.26, 9.564, 2.73, 0.072, 0.089)
            for (let i = -4; i <= 4; i++)
              facade(metal, u + 0.327 * i, y - 0.683, 9.575, 0.045, 0.838, 0.042)
            for (const d of [-1, 1]) facade(metal, u + d * 1.32, y - 0.26, 9.1, 0.082, 0.084, 0.96)
            if (lit > 0.27) {
              facade('#934c31', u, y - 0.384, 9.71, 1.47, 0.292, 0.291)
              for (let i = -2; i <= 2; i++)
                blocks
                  .get(key)
                  .put(
                    'stone',
                    i % 2 ? '#8b9b48' : '#5f773e',
                    x + s * 9.71 + f * (u + i * 0.29),
                    y - 0.15,
                    z + f * 9.71 - s * (u + i * 0.29),
                    0.234,
                    0.23,
                    0.222
                  )
            }
          }
        }
      }
    }
  }
  for (const block of blocks.values()) block.finish()
  const districts = Array.from(blocks.values(), ({ trim, bx, bz }) => ({ trim, bx, bz }))
  group.userData.detail = (x, z) => {
    for (const { trim, bx, bz } of districts)
      trim.visible = (bx - x) ** 2 + (bz - z) ** 2 < (software ? 73 : 105) ** 2
  }
  for (const { x, z } of pumps) {
    for (const d of [-1, 1]) {
      box('#e9e3cb', x + 4.5 * d, 2.3, z, 0.6, 4.6, 0.6)
      box(metal, x + 3.75 * d, 0.18, z, 2.3, 0.36, 5)
      box('#ce3823', x + 3.4 * d, 1.25, z, 1.2, 2.1, 1.2)
      box('#eee5db', x + 3.4 * d, 1.75, z, 1.25, 1.17, 1.24)
      box(metal, x + 3.4 * d, 1.82, z + 0.63, 0.88, 0.47, 0.1)
      box(accent, x + 3.4 * d, 1.35, z + 0.63, 0.8, 0.2, 0.1)
    }
    box('#eae8d8', x, 4.65, z, 13, 0.44, 9)
    box('#cf351d', x, 5.08, z, 13.2, 0.64, 9.2)
    box(accent, x, 5.5, z, 13.25, 0.2, 9.25)
    sign(group, 'FUEL   /   95', x, 5.08, z + 4.62, 5.2, 0, '#bf341b')
    box(metal, x + 7.5, 4, z, 0.38, 8, 0.38)
    sign(group, 'BENZÍN', x + 7.5, 7.8, z + 0.21, 5, 0, '#bd3521')
  }
  for (let k = -4; k <= 4; k++)
    for (const d of [-1, 1]) {
      const x = k * 27,
        z = 68 * d
      box(metal, x, 4, z, 0.14, 8, 0.14)
      box(metal, x, 8, z - 1.25 * d, 0.18, 0.18, 2.6)
      box('#ffe3ae', x, 7.9, z - 2.55 * d, 0.46, 0.16, 1.18)
    }
  // Water tower and radial exit boards.
  for (const x of [-84, -78]) for (const z of [-32, -26]) box(metal, x, 9, z, 0.6, 18, 0.6)
  put('post', '#be4934', -81, 19, -29, 6, 6, 6)
  put('post', '#e7d8b8', -81, 19, -29, 5.65, 1.5, 5.65)
  put('cone', metal, -81, 23.2, -29, 5.7, 2.5, 5.7)
  for (const m of mountains) {
    const x = m.s * 302 + 8 * m.c,
      z = -m.c * 302 + 8 * m.s
    box(metal, x, 1.5, z, 0.2, 3, 0.2)
    sign(group, m.id + '   ' + m.name + '   ↑', x, 3.4, z, 6, -Math.atan2(m.s, m.c))
  }
  finish()
  return group
}

function boardwalk(m, span, fragile) {
  const group = new T.Group(),
    { box, finish } = batch(group)
  const { start, end, width, u, planks } = span
  const yaw = -Math.atan2(m.s, m.c)
  const xyz = (v, dx, dy) => [
    m.s * (W.routeRadius + v) + m.c * (u + dx),
    m.elevation(v / m.duration) + dy,
    -m.c * (W.routeRadius + v) + m.s * (u + dx),
  ]
  const grade = (m.elevation(end / m.duration) - m.elevation(start / m.duration)) / (end - start)
  const tilt = Math.atan(grade)
  const boards = new T.InstancedMesh(shapes.box, matt, planks.length)
  boards.castShadow = boards.receiveShadow = true
  group.add(boards)
  for (const [i, p] of planks.entries()) {
    const v = start + i + 0.5
    stamp.position.set(...xyz(v, 0, -0.076))
    stamp.rotation.set(tilt, yaw, 0, 'YXZ')
    stamp.scale.set(width, 0.18, 0.976 * Math.hypot(1, grade))
    stamp.updateMatrix()
    boards.setMatrixAt(i, stamp.matrix)
    const timber = p.fragile ? '#a44726' : noise(i, m.id) < 0.42 ? '#826049' : '#b59161'
    boards.setColorAt(i, color.set(timber))
    if (p.fragile) fragile.set(p.id, { boards, i, matrix: stamp.matrix.clone() })
    else
      for (const side of [-1, 1])
        box(metal, ...xyz(v, side * (width * 0.5 - 0.25), 0.027), 0.068, 0.022, 0.09, yaw, tilt)
  }
  for (const side of [-1, 1]) {
    const x = side * width * 0.5
    box(
      '#513b2f',
      ...xyz((start + end) * 0.5, x * 0.84, -0.32),
      0.25,
      0.31,
      (end - start) * Math.hypot(1, grade),
      yaw,
      tilt
    )
    const count = Math.ceil((end - start) / 4),
      step = (end - start) / count
    for (let i = 0; i <= count; i++) {
      const v = start + i * step
      box('#523c2c', ...xyz(v, x, 0.46), 0.13, 1.56, 0.16, yaw)
      box(i % 2 ? whitePaint : accent, ...xyz(v, x, 1.14), 0.15, 0.22, 0.17, yaw)
      if (i < count) {
        for (const [h, thick] of [
          [0.98, 0.058],
          [0.54, 0.032],
        ]) {
          const half = step * 0.5
          for (const dir of [-1, 1]) {
            const slope = grade + dir * 0.055
            box(
              '#342d2a',
              ...xyz(v + half + dir * half * 0.5, x, h - 0.055),
              thick,
              thick,
              half * Math.hypot(1, slope),
              yaw,
              Math.atan(slope)
            )
          }
        }
      }
    }
    for (const entry of [start, end]) {
      box(metal, ...xyz(entry, x + side * 0.35, 1.75), 0.36, 5, 0.36, yaw)
      box(accent, ...xyz(entry, x + side * 0.35, 3.8), 0.4, 0.51, 0.4, yaw)
    }
  }
  box(metal, ...xyz(start, 0, 4.35), width + 1.25, 0.35, 0.29, yaw)
  const text = m.id === 12 ? 'POZOR   /   KREHKÉ DOSKY' : 'MOST   /   ' + (end - start) + ' m'
  sign(group, text, ...xyz(start - 0.21, 0, 4.27), 4.3, yaw, m.id === 12 ? '#943321' : '#264644')
  finish()
  return group
}

const whitePaint = '#f3efda'
function trail(m, fragile) {
  const group = new T.Group(),
    { box, put, finish } = batch(group)
  const angle = -Math.atan2(m.s, m.c)
  for (const span of m.bridges) group.add(boardwalk(m, span, fragile))
  for (const [point, text] of [
    [m, 'ŠTART   /   ' + m.id],
    [m.path.at(-1), m.name],
  ]) {
    const { x, z } = point,
      y = height(x, z)
    for (const d of [-1, 1]) {
      box(metal, x + d * m.c * 5, y + 2, z + d * m.s * 5, 0.25, 6, 0.25, angle)
      box(accent, x + d * m.c * 5, y + 3, z + d * m.s * 5, 0.4, 1.7, 0.4, angle)
    }
    box(metal, x, y + 5, z, 10.5, 1.55, 0.4, angle)
    sign(group, text, x - 0.24 * m.s, y + 5, z + 0.24 * m.c, 7.5, angle, '#252e32', accent)
  }
  const hut = huts[m.id - 1],
    y = height(hut.x, hut.z)
  const wall = (col, x, h, z, w, t, d, a = 0) => box(col, hut.x + x, y + h, hut.z + z, w, t, d, 0, a)
  wall('#886042', 0, 1.5, -3, 8, 4, 0.28)
  for (const d of [-1, 1]) {
    wall('#876044', d * 3.86, 1.5, 0, 0.28, 4, 6)
    wall('#996a46', d * 2.7, 1.5, 3, 2.6, 4, 0.28)
    wall('#334a4c', 0, 4, d * 1.72, 9, 0.35, 4.2, d * 0.48)
    wall('#abcacd', d * 2.66, 1.95, 3.16, 1.4, 1, 0.1)
  }
  sign(group, 'ÚTULŇA', hut.x, y + 3, hut.z + 3.18, 2.9)
  const zone = forbiddenZones[m.id - 1]
  let restricted = false
  for (let i = 2; i < m.path.length - 1; i += 2) {
    const p = m.path[i],
      q = m.path[i + 1],
      len = hypot(q.x - p.x, q.z - p.z),
      d = i % 4 ? -1 : 1
    const x = p.x + ((q.z - p.z) / len) * (m.width * 0.5 + 0.58) * d,
      z = p.z - ((q.x - p.x) / len) * (m.width * 0.5 + 0.58) * d,
      h = height(x, z)
    if (bridgeAt(p.x, p.z)) continue
    box('#fcf4cd', x, h + 0.45, z, 0.17, 1.3, 0.17)
    const inside = hypot(p.x - zone.x, p.z - zone.z) < zone.r
    if (inside !== restricted) {
      const a = Math.atan2(p.x - q.x, p.z - q.z)
      box(metal, x, h + 1.5, z, 0.1, 3, 0.1)
      sign(
        group,
        inside ? '⊘   BEZ NAVIJAKA' : 'KONIEC ZÓNY',
        x,
        h + 2.7,
        z,
        3.8,
        a,
        inside ? '#a82f23' : '#213e3a'
      )
      restricted = inside
    }
    box(inside ? '#ee4325' : accent, x, h + 1, z, 0.19, 0.3, 0.19)
    if (m.id === 2 && i > 8 && i < 42) {
      for (let j = 0; j < 3; j++)
        box(
          '#584739',
          p.x,
          p.y ?? height(p.x, p.z),
          p.z + j * 0.45,
          3,
          0.16,
          0.18,
          Math.atan2(q.z - p.z, q.x - p.x) + 1.4
        )
    }
  }
  if (m.id === 1) {
    for (let i = 1; i < m.duration - 5; i += 2) {
      const t = i / m.duration
      const u = m.offset(t),
        v = -W.routeRadius - i
      const slope = (m.offset((i + 1) / m.duration) - m.offset((i - 1) / m.duration)) * 0.5
      for (const dir of [-1, 1]) {
        const seed = noise(i, dir)
        const x = u + dir * (m.width * 0.49 + seed * 0.8) * hypot(1, slope),
          z = v + seed
        const y = height(x, z)
        put(
          'stone',
          seed > 0.5 ? '#77675a' : '#948e7f',
          x,
          y + 0.03,
          z,
          0.08 + seed * 0.24,
          0.08 + seed * 0.15,
          0.18 + seed * 0.25,
          seed * 6
        )
        const lx = u + dir * (m.width * 0.5 - noise(dir, i) * 1.6)
        put(
          'stone',
          leaf[floor(seed * leaf.length)],
          lx,
          height(lx, z) + 0.021,
          z,
          0.128 + 0.06 * seed,
          0.022,
          0.092,
          seed * 6
        )
        put(
          'cone',
          seed > 0.51 ? '#8a9639' : '#637932',
          x + 0.19 * dir,
          y + 0.19,
          z + 0.27,
          0.14,
          0.56,
          0.11,
          seed * 3,
          0.21
        )
      }
    }
  }
  if (m.id >= 4) {
    const summit = m.path.at(-1),
      top = height(summit.x, summit.z)
    const pos = (dx, dy, dz) => [
      summit.x + m.c * dx + m.s * dz,
      top + dy,
      summit.z + m.s * dx - m.c * dz,
    ]
    const stone = m.id === 5 ? '#b3613b' : m.id > 9 ? '#dce4ef' : '#727776'
    // Handfuls of loose scree along exposed lips. Keep the centre line clear.
    for (let i = 3; i < m.path.length - 2; i++) {
      const p = m.path[i]
      if (bridgeAt(p.x, p.z)) continue
      const q = m.path[i + 1],
        length = hypot(q.x - p.x, q.z - p.z)
      const side = (i % 2 ? 1 : -1) * m.width * 0.48
      for (let j = 0; j < 3; j++) {
        const dx = (j - 1) * 0.52
        const x = p.x + ((q.z - p.z) * side + (q.x - p.x) * dx) / length
        const z = p.z + ((p.x - q.x) * side + (q.z - p.z) * dx) / length
        const k = 0.054 + noise(i, j, m.id) * 0.15
        put('stone', stone, x, height(x, z) + 0.02, z, k * 1.5, k * 0.83, k, noise(i, j) * 6)
      }
    }
    for (const dir of [-1, 1]) {
      // Survey poles, a summit cairn and a distinctive skyline at the last pass.
      put('post', metal, ...pos(dir * 4.5, 2.1, 5), 0.09, 4.4, 0.09)
      for (let k = 0; k < 3; k++)
        box(
          k === 1 ? '#ff9b31' : '#ffce72',
          ...pos(dir * (4.5 + 0.25 + k * 0.45), 4.04 - 0.08 * k, 5),
          0.47,
          0.74,
          0.03,
          angle + 0.16 * k
        )
      for (let k = 0; k < 5; k++)
        put('stone', stone, ...pos(dir * 4.5, 0.24 + k * 0.37, 5), 1 - 0.13 * k, 0.34, 0.82 - 0.1 * k, k)
    }
    if (m.id === 12) {
      for (let i = 0; i < 13; i++) {
        const a = (PI * i) / 12
        box(
          i % 3 === 0 ? accent : metal,
          ...pos(8 * cos(a), 8 * sin(a), 9),
          2.28,
          0.6,
          0.75,
          angle,
          0,
          a + PI * 0.5
        )
      }
      sign(group, 'K O R U N A   /   XII', ...pos(0, 6.45, 8.5), 7.8, angle, '#483025', '#ffcd57')
    }
  }
  if (m.id === 3) {
    for (let i = 0; i < 3; i++) ford(group, put, m, (i + 0.48) / 3)
  }
  finish()
  return group
}

// A shallow ribbon follows the surveyed stream bed. Its outer vertices sink
// below the bank and the water never contributes to the collision surface.
function ford(group, put, m, t) {
  const geo = new T.PlaneGeometry(1, 1, 44, 18),
    pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const xx = m.s * (W.routeRadius + t * m.duration) + m.c * m.offset(t)
  const zz = -m.c * (W.routeRadius + t * m.duration) + m.s * m.offset(t)
  for (let i = 0; i < pos.count; i++) {
    const k = pos.getX(i) * 2,
      w = pos.getY(i) * 2
    const across = k * 10,
      along = w * (2.9 + 0.43 * cos(k * 8)) + 0.62 * sin(k * 5)
    const x = xx + m.c * across + m.s * along,
      z = zz + m.s * across - m.c * along
    const taper = Math.max(abs(k), abs(w))
    const depth = 0.27 - 0.36 * Math.pow(taper, 5)
    pos.setXYZ(i, x, height(x, z) + depth, z)
    color.set('#4b969d').lerp(new T.Color('#bdeddb'), 0.28 * noise(i, 5) + 0.37 * Math.pow(abs(w), 4))
    color.toArray(colors, 3 * i)
    if (i % 45 === 22 || abs(k) < 0.45 || abs(w) < 0.68 || noise(i, 1) < 0.81) continue
    const radius = 0.14 + noise(i, 2) * 0.32
    put('stone', '#646c65', x, height(x, z) + 0.04, z, radius, 0.8 * radius, radius * 1.35, k * 5)
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const water = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      roughness: 0.19,
      flatShading: true,
      side: T.DoubleSide,
    })
  )
  water.receiveShadow = true
  group.add(water)
}

function groundMaterial() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d'),
    img = g.createImageData(256, 256)
  for (let i = 0; i < 65536; i++) {
    const x = i % 256,
      z = floor(i / 256)
    const v =
      157 +
      noise(i, 9) * 76 +
      12 * sin(x * 0.073631 + cos(z * 0.147262)) * cos(0.098175 * z) +
      9 * cos((x + z) * 0.22089)
    img.data.set([v, v, v, 255], i * 4)
  }
  g.putImageData(img, 0, 0)
  const map = new T.CanvasTexture(c)
  map.wrapS = map.wrapT = T.RepeatWrapping
  const material = new T.MeshStandardMaterial({ vertexColors: true, map })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
   #include <map_fragment>
   vec2 p=vMapUv*9.;
   vec3 grit=texture2D(map,p*.57).rgb;
   diffuseColor.rgb*=mix(vec3(1.),grit+.18,1.-smoothstep(8.,30.,length(vViewPosition)));
   float r=length(p);
   float a=atan(p.x,-p.y);
   float route=mod(floor(a*1.9098593+.5)+12.,12.);
   float d=abs(sin(a-route*.5235988))*r;
   float s=mod(r,9.);
   float ink=0.;
   if(abs(r-${W.highway}.)<10. && d>7.){
     ink=abs(abs(r-${W.highway}.)-9.)<.1||abs(r-${W.highway}.)<.16?1.:0.;
     if(abs(abs(r-${W.highway}.)-4.5)<.09&&mod(a*280.,9.)<4.)ink=1.;
   }else if(r>160. && r<${W.routeRadius}. && route>=0. && route<${mountains.length}.){
     ink=(d<.1&&s<4.||abs(d-4.7)<.085)?1.:0.;
   }else if(max(abs(p.x),abs(p.y))<135.){
     if(abs(p.x)<83. && p.y>8. && p.y<24.){
       if(abs(mod(p.x+9.,18.)-9.)<3.8 && abs(p.y-22.)<.08)ink=1.;
       if(abs(mod(p.x+9.,18.)-9.)>8.2&&mod(p.y+p.x,1.)<.24)ink=.85;
     }
     if(abs(p.x)<6.5&&p.y>-44.&&p.y<-32.&&abs(abs(p.x)-2.5)<.065)ink=.9;
     vec2 grid=abs(mod(p+30.,60.)-30.);
     if(abs(p.y)>44.&&max(grid.x,grid.y)>7.&&min(grid.x,grid.y)<.105&&mod(p.x+p.y,7.)<3.)ink=1.;
     if(abs(p.x)<82.&&p.y>9.&&p.y<23.&&abs(mod(p.x+9.,18.))<.14)ink=1.;
   }
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.78,.62),ink*.85*(1.-smoothstep(42.,105.,length(vViewPosition))));
  `
    )
  }
  return material
}
const palette = {
  grass: '#7e9049',
  mud: '#684530',
  road: asphalt,
  trail: '#b29673',
  snow: '#d9e8f7',
  rock: '#756f65',
  bridge: '#a49371',
}
function chunk(i, j, lod, material) {
  const group = new T.Group(),
    { put, finish } = batch(group, lod === 0)
  const count = [64, 32, 8][lod]
  // A recessed border hides T-junctions where neighbouring resolutions differ.
  const spacing = n / count,
    edge = count + 2,
    stride = edge + 1
  const geo = new T.PlaneGeometry(n, n, edge, edge)
  const { position, uv } = geo.attributes,
    colors = new Float32Array(position.count * 3)
  const mud = []
  for (let a = 0; a < position.count; a++) {
    const ix = a % stride,
      iz = floor(a / stride)
    const border = ix === 0 || iz === 0 || ix === edge || iz === edge
    const x = i * n + Math.max(0, Math.min(count, ix - 1)) * spacing
    const z = j * n + Math.max(0, Math.min(count, iz - 1)) * spacing
    const s = surface(x, z),
      h = height(x, z, false)
    position.setXYZ(a, x, h - (border ? 12 : 0), z)
    uv.setXY(a, x / 9, z / 9)
    color.set(palette[s])
    if (s === 'snow' || s === 'rock' || s === 'trail' || s === 'mud') {
      const idx = (Math.round((Math.atan2(x, -z) * 6) / PI) + 12) % 12
      const m = mountains[idx],
        a = approach(m, x, z)
      if (a.d < m.width * 0.5) {
        if (s === 'snow') color.set('#9db1c5')
        else if (s === 'rock') color.set(idx === 4 ? '#de996b' : '#b8a287')
        const tread = Math.max(0, 1 - abs(a.d - 0.97) / 0.81)
        color.multiplyScalar(1 - 0.39 * tread)
      } else if (s === 'rock' && idx === 4) color.set('#935336')
    }
    if (s !== 'road')
      color.multiplyScalar(1 + 0.12 * sin(x * 0.4 + z * 0.3) + 0.15 * cos(z * 0.14) + 0.13 * noise(x, z))
    color.toArray(colors, 3 * a)
    if (s === 'mud' && !lod && !border) mud.push({ a, x, z, h })
  }
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  // Avoid interpolating skirt normals across the top surface.
  const normals = geo.attributes.normal
  for (let k = 1; k < edge; k++) {
    const t = k * stride
    normals.copyAt(t + 1, normals, t + 2)
    normals.copyAt(t + edge - 1, normals, t + edge - 2)
    normals.copyAt(stride + k, normals, 2 * stride + k)
    normals.copyAt((edge - 1) * stride + k, normals, (edge - 2) * stride + k)
  }
  const ground = new T.Mesh(geo, material)
  ground.receiveShadow = true
  group.add(ground)
  for (const p of features(i, j)) {
    const { x, z, scale: k } = p,
      h = height(x, z),
      r = noise(floor(x), floor(z), 8)
    if (p.kind === 'rock') {
      put(
        'stone',
        r < 0.5 ? '#77746c' : '#97958d',
        x,
        h + 0.35 * k,
        z,
        k * 1.28,
        k,
        k * 1.12,
        r * 6,
        0.25
      )
      continue
    }
    const maple = hypot(x, z) < 190 || (z < -990 && abs(x) < 245) || r < 0.1
    if (!lod)
      for (let k = 0; k < 4; k++) {
        const a = k * 1.6 + r * 2,
          bx = x + 1.5 * sin(a),
          bz = z + 1.5 * cos(a)
        if (surface(bx, bz) === 'grass')
          put(
            'cone',
            k % 2 ? '#8c9442' : '#637836',
            bx,
            height(bx, bz) + 0.18,
            bz,
            0.21,
            0.56,
            0.14,
            a,
            0.3
          )
      }
    if (lod < 2) put('post', '#63462e', x, h + 1.9 * k, z, k * 0.3, k * 5, k * 0.3)
    if (maple) {
      const c = leaf[floor(noise(x, z, 11) * leaf.length)]
      const urban = hypot(x, z) < 144 || (abs(x) < 36 && abs(z + 1145) < 45)
      put(urban && !lod ? 'crown' : 'stone', c, x, h + 5 * k, z, k * 2.7, k * 3.1, k * 2.5, r * 6, 0.34)
      if (!lod) {
        put(
          urban ? 'crown' : 'stone',
          c,
          x + k * 1.65,
          h + 4.4 * k,
          z + 0.3,
          k * 1.7,
          k * 1.95,
          k * 1.95,
          r * 4
        )
        put(
          urban ? 'crown' : 'stone',
          c,
          x - k * 0.8,
          h + 6.6 * k,
          z - 0.58 * k,
          k * 1.7,
          k * 2,
          k * 1.65,
          r * 4
        )
        put('post', '#63462e', x + k * 0.66, h + 2.85 * k, z, 0.16 * k, 2.4 * k, 0.16 * k, 0, 0, -0.7)
      }
    } else {
      const c = r < 0.45 ? '#1e4537' : r < 0.7 ? '#335436' : '#365f48'
      if (!lod) put('fir', c, x, h + 1.36 * k, z, 2.5 * k, (7.7 + r * 2) * k, 2.5 * k, r * 6, r * 0.04)
      else {
        put('cone', c, x, h + 5.25 * k, z, 2.4 * k, 7.5 * k, 2.4 * k, r * 6)
        if (lod === 1) put('cone', c, x, h + 7 * k, z, 1.84 * k, 6.1 * k, 1.84 * k, r * 6)
      }
    }
  }
  finish()
  return { group, geo, mud, lod }
}
/** Stream metre resolution around the vehicle, then two cheaper rings. */
export function createLand(scene, software = false) {
  const fragile = new Map(),
    hidden = new Set(),
    collapsed = new T.Matrix4().makeScale(0, 0, 0)
  const material = groundMaterial(),
    active = new Map(),
    city = town(software),
    routes = mountains.map((m) => trail(m, fragile))
  scene.add(city, ...routes)
  function setBoard(id, hide) {
    const board = fragile.get(id)
    if (!board) return
    if (hide) hidden.add(id)
    else hidden.delete(id)
    board.boards.setMatrixAt(board.i, hide ? collapsed : board.matrix)
    board.boards.instanceMatrix.needsUpdate = true
  }
  // IDs are a snapshot. Setting an empty list restores every plank after repair.
  function breakPlanks(ids = []) {
    if (!ids.size && !ids.length && !hidden.size) return
    const missing = ids instanceof Set ? ids : new Set(ids)
    for (const id of hidden) if (!missing.has(id)) setBoard(id, false)
    for (const id of missing) if (!hidden.has(id)) setBoard(id, true)
  }
  let last = '',
    queue = []
  function discard(k, item) {
    scene.remove(item.group)
    item.geo.dispose()
    for (const node of item.group.children) if (node.isInstancedMesh) node.dispose()
    active.delete(k)
  }
  function update(x, z) {
    if (city.visible) city.userData.detail(x, z)
    const u = floor(x / n),
      v = floor(z / n),
      key = u + ',' + v
    if (last !== key) {
      const first = !last || !active.has(key)
      last = key
      queue = []
      city.visible = hypot(x, z) < (software ? 408 : 685)
      routes.forEach((g, i) => {
        const m = mountains[i]
        const { u, v } = approach(m, x, z),
          r = software ? 315 : 605
        g.visible = v >= -r && v <= m.duration + r && abs(u) < r + 130
      })
      const needed = new Set()
      for (let i = u - 8; i <= u + 8; i++)
        for (let j = v - 8; j <= v + 8; j++) {
          const d = hypot(i - u, j - v)
          if (d > (software ? 4 : 8.5)) continue
          const k = i + ',' + j,
            lod = d < 1.6 ? 0 : d < 4 ? 1 : 2
          needed.add(k)
          if (active.get(k)?.lod !== lod) queue.push({ i, j, d, lod, k })
        }
      for (const [k, item] of active) if (!needed.has(k)) discard(k, item)
      queue.sort((a, b) => b.d - a.d)
      if (first) while (queue.at(-1)?.d < 2.8) build(queue.pop())
    }
    // Bound streaming work on slower machines. The nearest ring is always built first.
    const deadline = performance.now() + 3.5
    for (let i = 0; i < 4 && queue.length; i++) {
      build(queue.pop())
      if (performance.now() > deadline) break
    }
  }
  function build({ i, j, lod, k }) {
    if (active.has(k)) discard(k, active.get(k))
    const item = chunk(i, j, lod, material)
    active.set(k, item)
    scene.add(item.group)
  }
  function rut(x, z) {
    for (let i = floor((x - 0.9) / n); i <= floor((x + 0.9) / n); i++)
      for (let j = floor((z - 0.9) / n); j <= floor((z + 0.9) / n); j++) {
        const item = active.get(i + ',' + j)
        if (!item?.mud.length) continue
        const { position, color } = item.geo.attributes
        for (const p of item.mud) {
          const d = (p.x - x) ** 2 + (p.z - z) ** 2
          if (d > 0.81) continue
          const depth = Math.max(1 - d / 0.81, (p.h - position.getY(p.a)) / 0.09)
          position.setY(p.a, p.h - 0.09 * depth)
          color.setXYZ(p.a, 0.13 - 0.07 * depth, 0.062 - 0.04 * depth, 0.025 - 0.01 * depth)
          position.needsUpdate = color.needsUpdate = true
        }
      }
  }
  return { update, rut, breakPlanks }
}
