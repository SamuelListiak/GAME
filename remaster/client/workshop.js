// ADR-0001 • grouped, non-interactive scenery is batched per occlusion region.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { staticInstances, bakedGeometry } from './instances.js'
import { pitchedRoof } from './village.js'
import { lots } from '../shared/world.js'
import { labels, spot } from '../shared/config.js'

const ink = 0x1b262f,
  steel = 0x526372,
  stone = 0xc6cbca,
  amber = 0xffb835,
  red = 0xc84026,
  teal = 0x246764
const white = 0xe6e1d3
const paint = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.18, roughness: 0.65 })
const glazing = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.1,
  metalness: 0.52,
  envMapIntensity: 1.65,
})

function batch(parent, material = paint) {
  const parts = []
  function part(geometry, color, x, y, z, yaw = 0, tilt = 0, bank = 0) {
    const c = new T.Color(color)
    const rgb = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) c.toArray(rgb, i)
    geometry.setAttribute('color', new T.BufferAttribute(rgb, 3))
    geometry.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(tilt, yaw, bank, 'YXZ')))
    geometry.translate(x, y, z)
    parts.push(geometry)
  }
  const box = (c, x, y, z, w, h, d, ...angles) => part(new T.BoxGeometry(w, h, d), c, x, y, z, ...angles)
  const cyl = (c, x, y, z, r, h, ...angles) =>
    part(new T.CylinderGeometry(r, r, h, 18), c, x, y, z, ...angles)
  const ring = (c, x, y, z, r, h, ...angles) =>
    part(new T.TorusGeometry(r, h, 8, 24), c, x, y, z, ...angles)
  function finish() {
    if (!parts.length) return
    const mesh = new T.Mesh(mergeGeometries(parts), material)
    mesh.receiveShadow = true
    parent.add(mesh)
    for (const g of parts) g.dispose()
  }
  return { part, box, cyl, ring, finish }
}

function plaque(
  parent,
  text,
  x,
  y,
  z,
  width,
  height,
  angle = 0,
  fg = '#fff4c2',
  bg = '#163531',
  screen = false
) {
  const el = document.createElement('canvas')
  el.width = 512
  el.height = Math.max(64, Math.round((512 * height) / width))
  const c = el.getContext('2d'),
    h = el.height
  c.fillStyle = bg
  c.fillRect(0, 0, 512, h)
  c.strokeStyle = fg
  c.lineWidth = 4
  c.strokeRect(6, 6, 500, h - 12)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = fg
  c.font = 'bold ' + Math.floor(h * (screen ? 0.34 : 0.61)) + 'px sans-serif'
  c.fillText(text, 256, h * (screen ? 0.36 : 0.52), 461)
  if (screen) {
    c.fillStyle = '#ffbb39'
    c.fillRect(44, h * 0.63, 424, h * 0.18)
    c.fillStyle = '#242824'
    c.font = 'bold ' + Math.floor(h * 0.12) + 'px sans-serif'
    c.fillText('4 × 4   /   SERVICE', 256, h * 0.72)
  }
  const map = new T.CanvasTexture(el)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({ map }))
  mesh.position.set(x, y, z)
  mesh.rotation.y = angle
  parent.add(mesh)
  return mesh
}

function wall(parent, dir) {
  const { box, finish } = batch(parent)
  const glass = batch(parent, glazing)
  box(amber, 0, 1.32, 0.08, 9.94, 0.11, 0.16)
  for (const x of [-4, -2, 2, 4]) box(steel, x, 2.98, 0.075, 0.085, 3.52, 0.078)
  for (let i = -4; i <= 4; i += 2) {
    box(ink, i, 3.66, 0.15, 1.96, 1.07, 0.08)
    for (const side of [-1, 1]) {
      const x = i + side * 0.46
      glass.box(0x82a1ad, x, 3.66, 0.215, 0.86, 0.91, 0.052)
      box(steel, x, 3.91, 0.245, 0.88, 0.03, 0.038)
      box(steel, x, 3.18, 0.23, 0.9, 0.035, 0.12)
    }
  }
  glass.finish()
  box(ink, 0, 2.99, 0.23, 10, 0.18, 0.16)
  box(steel, 0, 2.94, 0.24, 7.9, 0.05, 0.22)
  if (dir === 1) {
    box(ink, 0, 1.89, 0.2, 3.95, 1.78, 0.17)
    for (let i = 0; i < 10; i++) {
      const x = -1.68 + 0.375 * i,
        y = 2.22 - (i % 3) * 0.1
      box(i % 3 === 0 ? red : amber, x, y - 0.41, 0.36, 0.115, 0.39, 0.11)
      box(stone, x, y, 0.36, 0.065, 0.51, 0.07)
      box(stone, x, y + 0.26, 0.36, 0.18, 0.085, 0.085)
      for (const side of [-1, 1]) box(stone, x + side * 0.07, y + 0.32, 0.36, 0.05, 0.13, 0.085)
    }
  } else {
    plaque(parent, 'KARPATY  /  4×4', 0, 2.13, 0.14, 3.65, 1.15, 0, '#ffb835', '#193039')
  }
  finish()
}

function shopFloor(group) {
  const { part, box, cyl, finish } = batch(group)
  // Saw cuts in the slab and a narrow grated channel across the threshold.
  for (const x of [-3, 3]) box(0x48433e, x, 0.029, 0, 0.012, 0.004, 10)
  for (const z of [-2.7, 0, 2.7]) box(0x48433e, 0, 0.029, z, 12, 0.004, 0.012)
  box(ink, 0, 0.016, -5.18, 7.6, 0.014, 0.26)
  for (let i = -37; i <= 37; i++) box(steel, i * 0.1, 0.025, -5.18, 0.044, 0.01, 0.25)
  for (const z of [-5.32, -5.04]) box(steel, 0, 0.024, z, 7.62, 0.012, 0.031)
  for (const d of [-1, 1]) {
    box(amber, 2.03 * d, 0.043, 0, 0.125, 0.014, 7.6)
    box(ink, d * 0.91, 0.045, 0, 0.59, 0.012, 6.12)
    for (let i = -13; i <= 13; i++) box(steel, d * 0.91, 0.056, i * 0.223, 0.57, 0.009, 0.061)
    for (let j = 0; j < 7; j++) box(amber, d * (2.5 + 0.45 * j), 0.045, -4.58, 0.2, 0.018, 0.7, 0.52)
    for (const z of [-4.84, 4.84]) {
      box(ink, d * 5.89, 2.4, z, 0.39, 4.8, 0.35)
      box(amber, d * 5.89, 0.8, z, 0.41, 1.6, 0.38)
      for (let i = 0; i < 3; i++) box(ink, d * 5.89, 0.37 + i * 0.39, z, 0.42, 0.18, 0.4)
    }
    // Lift columns and safety covers leave a clear central lane.
    box(0x164950, d * 2.39, 1.38, -1.7, 0.32, 2.76, 0.36)
    box(amber, d * 2.39, 0.19, -1.7, 0.58, 0.34, 0.63)
    box(ink, d * 2.225, 1.5, -1.71, 0.06, 2.25, 0.21)
    cyl(stone, d * 2.18, 1.53, -1.71, 0.044, 2.13)
    box(steel, d * 2.15, 0.58, -1.71, 0.18, 0.45, 0.28)
    box(ink, d * 2.39, 0.055, -1.7, 0.69, 0.052, 0.75)
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) cyl(steel, d * 2.39 + a * 0.28, 0.1, -1.7 + b * 0.32, 0.036, 0.04)
      box(steel, d * 2.39 + a * 0.129, 1.53, -1.89, 0.025, 2.32, 0.023)
    }
    // Hydraulic line, piston cover and two-button control pendant.
    const hose = new T.CatmullRomCurve3([
      new T.Vector3(2.42 * d, 2.77, -1.7),
      new T.Vector3(2.72 * d, 2.64, -1.7),
      new T.Vector3(2.68 * d, 0.87, -1.7),
      new T.Vector3(2.52 * d, 0.61, -1.7),
    ])
    part(new T.TubeGeometry(hose, 15, 0.024, 6), ink, 0, 0, 0)
    box(amber, d * 2.39, 1.95, -1.89, 0.19, 0.12, 0.022)
    for (const y of [1.73, 1.79, 1.85]) box(white, d * 2.39, y, -1.89, 0.19, 0.035, 0.022)
    box(ink, d * 2.4, 2.79, -1.7, 0.41, 0.13, 0.44)
    box(amber, d * 2.39, 1.29, -1.49, 0.24, 0.31, 0.095)
    box(ink, d * 2.39, 1.29, -1.435, 0.18, 0.25, 0.03)
    for (const a of [-1, 1])
      cyl(a === 1 ? red : 0x42ae71, d * 2.39, 1.29 + a * 0.06, -1.405, 0.034, 0.05, 0, Math.PI / 2)
  }
  // Rolling red tool chest and stocked shelf.
  box(red, 4.94, 0.71, -0.25, 1.1, 1.18, 2.68)
  box(ink, 4.94, 1.34, -0.25, 1.18, 0.12, 2.8)
  for (let i = 0; i < 5; i++) {
    box(0x9e2d20, 4.36, 0.3 + i * 0.217, -0.25, 0.08, 0.19, 2.51)
    box(stone, 4.31, 0.353 + i * 0.217, -0.25, 0.05, 0.05, 2.3)
  }
  for (let i = 0; i < 4; i++) {
    const x = 4.62 + (i % 2) * 0.57,
      z = -1.21 + Math.floor(i / 2) * 1.9
    cyl(ink, x, 0.115, z, 0.105, 0.12, 0, 0, Math.PI / 2)
    cyl(i % 2 ? amber : teal, x, 1.6, z, 0.13, 0.4)
    cyl(ink, x, 1.85, z, 0.09, 0.11)
  }
  for (let i = 0; i < 3; i++) {
    box(steel, -4.92, 0.34 + i * 0.87, -3.3, 1.38, 0.085, 2.45)
    for (let j = -1; j <= 1; j++) {
      box([0xb9864b, 0xabad99, teal][i], -4.9, 0.67 + i * 0.87, -3.3 + 0.74 * j, 1.05, 0.57, 0.66)
      box(0x8c714a, -4.9, 0.955 + i * 0.87, -3.3 + 0.74 * j, 1.052, 0.008, 0.08)
      box(white, -4.36, 0.66 + i * 0.87, -3.3 + 0.74 * j, 0.02, 0.15, 0.45)
    }
  }
  for (const x of [-5.59, -4.26]) for (const z of [-4.45, -2.14]) box(ink, x, 1.34, z, 0.08, 2.65, 0.08)
  // Laptop with copper top, keyboard and illuminated display facing the driver's door.
  const a = 0.87,
    c = Math.cos(a),
    s = Math.sin(a)
  const desk = (color, x, y, z, w, h, d) =>
    box(color, -3.38 + c * x + s * z, y, -s * x + c * z, w, h, d, a)
  desk(0x8e532e, 0, 1, 0, 1.65, 0.13, 0.96)
  for (const d of [-1, 1]) for (const z of [-0.35, 0.35]) desk(ink, d * 0.66, 0.5, z, 0.12, 1, 0.12)
  desk(ink, 0, 1.11, 0, 1.11, 0.07, 0.63)
  desk(ink, 0, 1.48, -0.29, 1.12, 0.73, 0.067)
  for (let i = 0; i < 5; i++) desk(steel, 0, 1.16, -0.18 + i * 0.068, 0.94, 0.021, 0.043)
  desk(stone, 0, 1.151, 0.225, 0.29, 0.017, 0.14)
  plaque(group, 'DIELY', -3.38 - s * 0.25, 1.48, -c * 0.25, 1.02, 0.63, a, '#f5f8ee', '#174441', true)
  plaque(group, 'NOTEBOOK', -3.38 + s * 0.49, 0.87, c * 0.49, 1.38, 0.29, a, '#222a31', '#ffbd32')
  finish()
}

// A single revolved sidewall and tread profile for all stacked spare tires.
function spareTires(scene, regions) {
  const profile = [
    [0.255, -0.16],
    [0.28, -0.176],
    [0.31, -0.176],
    [0.32, -0.168],
    [0.445, -0.174],
    [0.481, -0.146],
    [0.495, -0.128],
  ]
  for (const y of [-0.08, 0, 0.08])
    profile.push([0.5, y - 0.01], [0.482, y - 0.009], [0.482, y + 0.009], [0.5, y + 0.01])
  profile.push(
    [0.495, 0.128],
    [0.481, 0.146],
    [0.445, 0.174],
    [0.32, 0.168],
    [0.28, 0.176],
    [0.255, 0.16],
    [0.255, -0.16]
  )
  const geometry = new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    28
  )
  const rubber = new T.MeshStandardMaterial({ color: 0x262629, roughness: 0.83 })
  const cells = lots.map(({ x, z }, i) => ({
    region: regions[i],
    items: Array.from({ length: 4 }, (_, j) => ({
      matrix: new T.Matrix4().makeTranslation(x + 4.68 + 0.035 * (j % 2), 0.204 + 0.352 * j, z - 3.02),
    })),
  }))
  return staticInstances(scene, geometry, rubber, cells, false)
}

function workshopShell(scene, regions, bay, addLight) {
  const root = new T.Group(),
    roof = new T.Group(),
    back = new T.Group(),
    left = new T.Group(),
    right = new T.Group()
  root.add(roof, back, left, right)
  for (const [side, d] of [
    [left, -1],
    [right, 1],
  ]) {
    side.position.x = 6 * d
    side.rotation.y = (-d * Math.PI) / 2
    wall(side, d)
  }
  const rear = batch(back)
  for (let j = -2; j <= 2; j++) rear.box(ink, j * 2.36, 3.44, 4.81, 0.09, 2.67, 0.12)
  rear.box(amber, 0, 2.05, 4.75, 12, 0.14, 0.12)
  rear.finish()
  shopFloor(root)
  const top = batch(roof)
  top.box(amber, 0, 4, -5.22, 12.75, 0.1, 0.36)
  for (const z of [-4.7, -2.22, 0, 2.22, 4.7]) {
    top.box(ink, 0, 4.68, z, 11.9, 0.22, 0.1)
    top.box(steel, 0, 4.56, z, 11.9, 0.032, 0.22)
  }
  const fixtures = []
  for (const x of [-2.18, 2.18]) {
    top.box(steel, x, 4.61, 0, 0.072, 0.08, 9.8)
    for (const z of [-2.22, 2.22]) {
      fixtures.push({ x, z })
      top.box(ink, x, 4.48, z, 3.18, 0.13, 0.42)
      top.box(stone, x, 4.41, z, 3.08, 0.035, 0.38)
      for (const d of [-1, 1]) top.box(steel, x + d * 1.49, 4.36, z, 0.087, 0.09, 0.36)
    }
  }
  pitchedRoof(top.box,{x:0,z:0,w:12.81,d:10.73,h:5.19,rise:2.41},'#963d28')
  for(const side of [-1,1]){
    top.box('#65412d',side*6.14,2.52,-5.17,.23,5.04,.46)
    top.box('#b88452',side*5.79,4.52,-5.5,.82,.16,.18,0,0,side*.74)
  }
  top.finish()
  plaque(root, 'G', 4, 1.6, -4.77, 0.6, 0.6, 0, '#1c2a30', '#ffc146')
  const marker = batch(root)
  marker.box(ink, 4.17, 2.88, -4.89, 3.12, 0.72, 0.13)
  marker.box(ink, 4, 1.43, -4.87, 0.17, 2.86, 0.16)
  marker.ring(amber, 4, 0.07, -5, 0.9, 0.047, 0, Math.PI / 2)
  marker.finish()
  plaque(root, 'G', 4, 1.6, -4.98, 0.6, 0.6, Math.PI, '#1c2a30', '#ffc146')
  // Bake walls, roof, floor and furniture in lot coordinates. Each finish gets
  // one draw across all occupied lots, independent of player names and drops.
  const cells = lots.map(({ x, z }, i) => ({
    region: regions[i],
    items: [{ matrix: new T.Matrix4().makeTranslation(x, 0, z) }],
  }))
  const cullers = [spareTires(scene, regions)]
  // The mapped walls, fascia and roof share one closed shadow caster.
  for (const mesh of bay.children)
    cullers.push(staticInstances(scene, mesh.geometry, mesh.material, cells, mesh.name === 'Envelope'))

  // Reuse the packed wear maps for subtle pits in the painted steelwork.
  const slab = bay.getObjectByName('Slab').material
  const enamel = paint.clone()
  enamel.roughnessMap = slab.roughnessMap
  enamel.roughness = 0.78
  enamel.normalMap = slab.normalMap
  enamel.normalScale.set(0.16, 0.16)
  enamel.aoMap = slab.aoMap
  enamel.aoMapIntensity = 0.65

  const tubes = lots.map((lot, i) => {
    const region = regions[i],
      items = []
    for (const f of fixtures) {
      const x = lot.x + f.x,
        z = lot.z + f.z
      addLight(x, 4.18, z, region)
      for (const dz of [-0.088, 0.088])
        items.push({ matrix: new T.Matrix4().makeTranslation(x, 4.35, z + dz) })
    }
    return { region, items }
  })
  const diffuser = new T.MeshBasicMaterial({ color: new T.Color(4.4, 3.25, 1.96) })
  const tube = new T.CylinderGeometry(0.043, 0.043, 2.96, 8).rotateZ(Math.PI / 2)
  cullers.push(staticInstances(scene, tube, diffuser, tubes, false))

  const pieces = new Map()
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    if (!o.isMesh) return
    if (!pieces.has(o.material)) pieces.set(o.material, [])
    pieces.get(o.material).push(bakedGeometry(o))
  })
  for (const [material, geometries] of pieces) {
    const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries)
    cullers.push(staticInstances(scene, geometry, material === paint ? enamel : material, cells, false))
  }
  return cullers
}
function garage(player) {
  const root = new T.Group()
  root.position.set(lots[player.lot].x, 0, lots[player.lot].z)
  const sign = player.sign || player.name
  plaque(root, sign, 0, 4.47, -5.41, 6, 0.79, Math.PI)
  plaque(root, sign, 4.17, 2.88, -4.8, 2.96, 0.6)
  plaque(root, sign, 4.17, 2.88, -4.98, 2.96, 0.6, Math.PI)
  const drops = new T.Group()
  root.add(drops)
  return { root, drops, sign, dropKey: '' }
}

function release(group) {
  group.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    if (o.material === paint) return
    o.material.map?.dispose()
    o.material.dispose()
  })
  group.removeFromParent()
}

function spill(group, drops) {
  for (const child of [...group.children]) release(child)
  const { box, cyl, ring, finish } = batch(group)
  drops.forEach(({ part, tier }, i) => {
    const { x, z } = spot({ x: 0, z: 0 }, i)
    box(ink, x, 0.095, z, 1.06, 0.18, 1.05)
    box(amber, x, 0.19, z, 1.04, 0.025, 1.05)
    switch (part) {
      case 'wheels':
      case 'tow':
        ring(ink, x, 0.34, z, 0.31, 0.13, 0, Math.PI / 2)
        break
      case 'engine':
      case 'winch':
        box(steel, x, 0.42, z, 0.73, 0.43, 0.48)
        for (let j = -1; j <= 1; j++) cyl(ink, x + j * 0.22, 0.66, z, 0.084, 0.18)
        break
      case 'tank':
      case 'suspension':
        cyl(steel, x, 0.42, z, 0.22, 0.8, 0, 0, Math.PI / 2)
        break
      case 'lights':
        for (const d of [-1, 1]) cyl(white, x + d * 0.22, 0.34, z, 0.18, 0.23)
        break
      default:
        box(part === 'glass' ? 0x81b3c6 : teal, x, 0.39, z, 0.81, 0.32, 0.6)
        break
    }
    plaque(group, (labels[part] || part) + ' · ' + tier, x, 0.39, z + 0.535, 1.11, 0.27)
  })
  finish()
}

/** Keep occupied workshops enclosed at every camera angle. */
export function workshops(scene, bay, addLight) {
  const active = new Map()
  const regions = lots.map(() => ({ visible: false }))
  let shell
  return function update(players, me, view, shadow) {
    const focus = me.foot || me.s
    shell ??= workshopShell(scene, regions, bay, addLight)
    for (const region of regions) region.visible = false
    for (const [name, b] of active)
      if (!players.some((p) => p.name === name)) {
        release(b.root)
        active.delete(name)
      }
    for (const player of players) {
      let b = active.get(player.name)
      if (!b || b.sign !== (player.sign || player.name) || b.root.position.x !== lots[player.lot].x) {
        if (b) release(b.root)
        b = garage(player)
        active.set(player.name, b)
        scene.add(b.root)
      }
      const { x, z } = b.root.position
      b.root.visible = Math.hypot(focus.x - x, focus.z - z) < 390
      if (!b.root.visible) continue
      regions[player.lot].visible = true
      if (player.name === me.name) {
        const key = JSON.stringify(me.drops || [])
        if (key !== b.dropKey) {
          spill(b.drops, me.drops || [])
          b.dropKey = key
        }
      }
    }
    for (const cull of shell) cull(view, shadow)
  }
}
