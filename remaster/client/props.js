// TR-peaks-001. Build each small accessory once, with one draw per instance.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { huts, height } from '../shared/world.js'
import { CFG, fitment } from '../shared/config.js'

const cache = new Map()
const amber = 0xffbe29,
  coal = 0x172b32,
  red = 0xe3412a,
  mint = 0x31c8a9,
  white = 0xffedcc,
  steel = 0xa7becb
const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, flatShading: true })

function bake(id) {
  const pieces = []
  const put = (shape, c, x, y, z, rz = 0, rx = 0) => {
    const geo = shape.index ? shape.toNonIndexed() : shape
    geo.rotateZ(rz).rotateX(rx).translate(x, y, z).deleteAttribute('uv')
    const rgb = new Float32Array(geo.attributes.position.count * 3),
      color = new T.Color(c)
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i)
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
    pieces.push(geo)
  }
  const box = (c, x, y, z, w, h, d, r) => put(new T.BoxGeometry(w, h, d), c, x, y, z, r)
  const cyl = (c, y, r, h, top = r) => put(new T.CylinderGeometry(top, r, h, 14), c, 0, y, 0)
  const ball = (c, x, y, z, r) => put(new T.DodecahedronGeometry(r), c, x, y, z)
  switch (id) {
    case 0:
      cyl(0xab6431, 0.035, 0.43, 0.07)
      cyl(0xcf8b42, 0.183, 0.309, 0.251, 0.26)
      cyl(coal, 0.119, 0.306, 0.08)
      box(amber, 0, 0.117, -0.301, 0.116, 0.085, 0.027)
      box(red, 0.279, 0.267, 0.009, 0.063, 0.382, 0.047, -0.43)
      break
    case 1:
      ball(0x743c1b, 0, 0.229, 0, 0.259)
      cyl(0xe5b579, 0.418, 0.191, 0.054, 0.167)
      cyl(white, 0.451, 0.151, 0.02)
      box(red, 0.073, 0.572, 0, 0.028, 0.29, 0.03, -0.31)
      box(white, 0.087, 0.623, 0, 0.03, 0.046, 0.032, -0.31)
      for (const s of [-1, 1]) ball(coal, s * 0.07, 0.286, -0.206, 0.037)
      break
    case 2: {
      const blade = new T.Shape()
      blade.moveTo(-0.08, 0.264)
      blade.lineTo(-0.08, 0.731)
      blade.quadraticCurveTo(0.039, 0.668, 0.067, 0.482)
      blade.lineTo(0.067, 0.264)
      put(
        new T.ExtrudeGeometry(blade, { depth: 0.028, bevelEnabled: false, curveSegments: 4 }),
        steel,
        0,
        0,
        -0.014
      )
      box(coal, 0, 0.13, 0, 0.102, 0.26, 0.092)
      box(white, 0, 0.264, 0, 0.186, 0.035, 0.108)
      for (let i = 0; i < 3; i++) ball(amber, 0, 0.051 + i * 0.071, -0.046, 0.012)
      break
    }
    case 3:
      for (let i = -2; i <= 2; i++) {
        ball(i % 2 ? 0xa9501c : 0xc36723, i * 0.131, 0.15 - 0.017 * i * i, 0.01, 0.198)
        put(new T.ConeGeometry(0.15, 0.31, 5), 0xd77a27, i * 0.14, 0.25 - 0.02 * i * i, -0.083, -0.54)
      }
      break
    case 4: {
      const star = new T.Shape()
      for (let n = 0; n < 10; n++) {
        const a = (n * Math.PI) / 5,
          r = n % 2 ? 0.052 : 0.108
        star[n ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r)
      }
      box(coal, 0, 0.118, 0, 1.08, 0.236, 0.065)
      for (let n = -2; n <= 2; n++)
        put(
          new T.ExtrudeGeometry(star, { depth: 0.092, bevelEnabled: false }),
          amber,
          n * 0.207,
          0.11,
          -0.046
        )
      break
    }
    case 'hook':
      put(new T.TorusGeometry(0.098, 0.026, 6, 16, 5.1), red, 0, -0.19, -0.079, 1.62)
      box(steel, 0.052, -0.118, -0.079, 0.012, 0.123, 0.02, 0.78)
      box(red, 0, -0.031, -0.079, 0.064, 0.175, 0.064)
      box(amber, 0, 0.013, -0.009, 0.069, 0.074, 0.154)
      break
    case 5:
      box(0xe44938, 0, 0.057, 0, 0.791, 0.137, 0.622)
      box(0xac352a, 0, 0.017, -0.373, 0.714, 0.056, 0.302)
      box(white, 0, 0.061, -0.316, 0.099, 0.098, 0.021)
      break
    case 6:
      cyl(amber, 0.037, 0.498, 0.071)
      cyl(amber, 0.123, 0.365, 0.171, 0.312)
      box(white, 0, 0.211, 0, 0.084, 0.052, 0.598)
      break
    case 7:
      cyl(0x385380, 0.062, 0.409, 0.141, 0.373)
      cyl(mint, 0.154, 0.35, 0.123, 0.214)
      ball(white, 0, 0.278, 0, 0.112)
      break
    case 8:
      for (const s of [-1, 1]) {
        box(coal, s * 0.381, -0.243, 0, 0.106, 0.23, 0.22)
        box(mint, s * 0.44, -0.243, 0, 0.034, 0.157, 0.16)
        box(coal, s * 0.387, -0.083, 0, 0.042, 0.289, 0.083)
      }
      box(coal, 0, 0.062, 0, 0.814, 0.057, 0.086)
      break
    case 9:
      cyl(coal, 0.045, 0.42, 0.089)
      cyl(coal, 0.193, 0.292, 0.272)
      cyl(red, 0.123, 0.306, 0.075)
      break
  }
  return new T.Mesh(mergeGeometries(pieces), material)
}

function prop(id, group, x, y, z, scale = 1) {
  if (!cache.has(id)) cache.set(id, bake(id))
  const obj = cache.get(id).clone()
  obj.position.set(x, y, z)
  obj.scale.setScalar(scale)
  group.add(obj)
  return obj
}

const outfit = [5, 6, 0, 7, 8, 9, 3]
function wearable(a, p) {
  if (a.doll !== a.accessories) {
    a.accessories = a.doll
    prop(outfit[p.style] ?? 5, a.doll.userData.head, 0, 0.285, 0, 0.56)
    a.handItem = null
  }
  const held = p.rope?.held ? 'hook' : p.hand?.egg
  if (a.handItem?.userData.id === held) return
  a.handItem?.removeFromParent()
  a.handItem = null
  if (held == null) return
  a.handItem =
    held === 'hook'
      ? prop(held, a.doll.userData.grip, 0, 0, -0.045, 0.64)
      : prop(held, a.doll.userData.grip, 0, 0, -0.055, 0.43)
  a.handItem.userData.id = held
}

function ornament(a, p) {
  if (a.ornamentOn === a.car) return
  a.ornamentOn = a.car
  const { model, egg, parts, shell } = p.car
  if (egg == null || (shell ? !shell.cabin : !parts.body)) return
  const y = a.car.userData.roof ?? (model === 0 && parts.awd ? 2.082 : fitment[model].roof)
  const item = prop(
    egg,
    a.car,
    0,
    y,
    shell ? 0.52 : model === 0 ? 0.73 : model === 1 ? 0.13 : model >= 3 ? 0.59 : 0.067,
    0.78
  )
  if (egg === 2) item.rotation.z = 0.55
}

/** Synchronize shared props and show each unclaimed item inside its shelter. */
export function props(scene) {
  const ring = new T.TorusGeometry(0.485, 0.021, 5, 32)
  const rim = new T.MeshBasicMaterial({ color: amber })
  function lootAt({ x, z }, i) {
    const group = new T.Group(),
      id = i % CFG.eggs.length
    group.position.set(x, height(x, z), z)
    const marker = new T.Mesh(ring, rim)
    marker.position.y = 0.61
    marker.rotation.x = Math.PI * 0.5
    group.add(marker)
    const item = prop(id, group, 0, 0.75, 0)
    group.visible = false
    scene.add(group)
    return { id, item, group, marker }
  }
  const loot = huts.map(lootAt)
  return (me, players, actors, time) => {
    const pos = me.foot || me.s
    if (huts.length > loot.length) loot.push(lootAt(huts.at(-1), loot.length))
    for (const { group, item, marker, id } of loot) {
      const d = (pos.x - group.position.x) ** 2 + (pos.z - group.position.z) ** 2
      group.visible = d < 64 ** 2 && !me.bag?.includes(id)
      if (!group.visible) continue
      item.rotation.y = time * 1.25
      item.position.y = 0.75 + 0.068 * Math.sin(time * 2.7)
      marker.scale.setScalar(1 + 0.084 * Math.sin(time * 3.1))
    }
    for (const p of players) {
      const a = actors.get(p.name)
      if (!a) continue
      ornament(a, p)
      wearable(a, p)
    }
  }
}
