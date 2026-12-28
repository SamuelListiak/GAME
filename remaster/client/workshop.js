// ADR-0001 • grouped, non-interactive scenery is batched per occlusion region.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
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

function batch(parent) {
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
    const mesh = new T.Mesh(mergeGeometries(parts), paint)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    for (const g of parts) g.dispose()
  }
  return { box, cyl, ring, finish }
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
  box(steel, 0, 2.4, 0, 9.96, 4.8, 0.12)
  box(ink, 0, 0.62, 0.08, 9.92, 1.24, 0.15)
  box(amber, 0, 1.32, 0.08, 9.94, 0.11, 0.16)
  for (let i = -16; i <= 16; i++) box(0x697984, i * 0.302, 3, 0, 0.05, 3.54, 0.22)
  for (let i = -4; i <= 4; i += 2) {
    box(ink, i, 3.66, 0.15, 1.96, 1.07, 0.08)
    for (const side of [-1, 1]) box(0x9ebcc2, i + side * 0.46, 3.66, 0.215, 0.84, 0.88, 0.06)
  }
  box(ink, 0, 2.99, 0.23, 10, 0.18, 0.16)
  box(0xe4f8ff, 0, 2.94, 0.24, 7.9, 0.05, 0.22)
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
  const { box, ring, cyl, finish } = batch(group)
  box(0x878a85, 0, 0.008, 0, 12.25, 0.04, 10.05)
  box(0x505555, 0, 0.031, 0, 4, 0.015, 7.48)
  for (let j = -4; j <= 4; j++) box(0x626962, j * 1.38, 0.03, 0, 0.018, 0.006, 9.95)
  for (let j = -3; j <= 3; j++) box(0x626962, 0, 0.03, j * 1.43, 12.1, 0.006, 0.02)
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
    box(steel, d * 2.24, 1.54, -1.71, 0.075, 2.16, 0.19)
    box(ink, d * 2.4, 2.79, -1.7, 0.41, 0.13, 0.44)
    box(amber, d * 2.39, 1.29, -1.49, 0.24, 0.31, 0.095)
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
  for (let i = 0; i < 4; i++) ring(0x202327, 4.68, 0.22 + 0.367 * i, -3.02, 0.424, 0.185, 0, Math.PI / 2)
  for (let i = 0; i < 3; i++) {
    box(steel, -4.92, 0.34 + i * 0.87, -3.3, 1.38, 0.085, 2.45)
    for (let j = -1; j <= 1; j++) {
      box([0xb9864b, 0xabad99, teal][i], -4.9, 0.67 + i * 0.87, -3.3 + 0.74 * j, 1.05, 0.57, 0.66)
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

function workshopShell() {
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
  rear.box(steel, 0, 2.4, 4.95, 12, 4.8, 0.12)
  for (let j = -6; j <= 6; j++) rear.box(ink, j * 0.96, 2.4, 4.81, 0.1, 4.8, 0.12)
  rear.box(teal, 0, 1, 4.76, 12, 2, 0.095)
  rear.box(amber, 0, 2.05, 4.75, 12, 0.14, 0.12)
  rear.finish()
  shopFloor(root)
  const top = batch(roof)
  top.box(ink, 0, 4.96, 0, 12.86, 0.34, 10.9)
  top.box(teal, 0, 4.48, -5.22, 12.75, 0.95, 0.32)
  top.box(amber, 0, 4, -5.22, 12.75, 0.1, 0.36)
  for (let j = -14; j <= 14; j++) top.box(steel, j * 0.44, 5.15, 0, 0.1, 0.09, 10.9)
  top.finish()
  plaque(root, 'G', 4, 1.6, -4.77, 0.6, 0.6, 0, '#1c2a30', '#ffc146')
  const marker = batch(root)
  marker.box(ink, 4.17, 2.88, -4.89, 3.12, 0.72, 0.13)
  marker.box(ink, 4, 1.43, -4.87, 0.17, 2.86, 0.16)
  marker.ring(amber, 4, 0.07, -5, 0.9, 0.047, 0, Math.PI / 2)
  marker.finish()
  plaque(root, 'G', 4, 1.6, -4.98, 0.6, 0.6, Math.PI, '#1c2a30', '#ffc146')
  // Static geometry, labels and materials are shared across occupied lots.
  root.traverse((o) => {
    if (o.isMesh) o.userData.shared = true
  })
  return root
}
function garage(player, shell) {
  const root = shell.clone()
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
    if (!o.isMesh || o.userData.shared) return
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
export function workshops(scene) {
  const active = new Map()
  let shell
  return function update(players, me) {
    const focus = me.foot || me.s
    for (const [name, b] of active)
      if (!players.some((p) => p.name === name)) {
        release(b.root)
        active.delete(name)
      }
    for (const player of players) {
      let b = active.get(player.name)
      if (!b || b.sign !== (player.sign || player.name) || b.root.position.x !== lots[player.lot].x) {
        if (b) release(b.root)
        b = garage(player, (shell ??= workshopShell()))
        active.set(player.name, b)
        scene.add(b.root)
      }
      const { x, z } = b.root.position
      b.root.visible = Math.hypot(focus.x - x, focus.z - z) < 390
      if (!b.root.visible) continue
      if (player.name === me.name) {
        const key = JSON.stringify(me.drops || [])
        if (key !== b.dropKey) {
          spill(b.drops, me.drops || [])
          b.dropKey = key
        }
      }
    }
  }
}
