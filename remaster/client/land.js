import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { staticInstances, bakedGeometry } from './instances.js'
import { buildingMaterials } from './masonry.js'
import {buildVillage,villageMaterials,laneShader} from './village.js'
import {parkedCars} from '../shared/village.js'
import { makeCar, contactPlane, contactMaterial } from './vehicle.js'
import {
  townTrees,
  huts,
  temples,
  mountains,
  features,
  height,
  noise,
  forbiddenZones,
  approach,
  bridgeAt,
  sectorRevision,
  terrainAt,
} from '../shared/world.js'
import { WORLD as W, basic } from '../shared/config.js'
const { sin, cos, hypot, floor, PI, abs } = Math
import { meadow } from '../shared/wilderness.js'
const n = W.cell
const planted = new Set(townTrees)
const shapes = {
  box: new T.BoxGeometry(),
  stone: new T.DodecahedronGeometry(1),
  leaf: new T.OctahedronGeometry(1),
  cone: new T.ConeGeometry(1, 1, 7),
  post: new T.CylinderGeometry(0.8, 1, 1, 7),
}
const matt = new T.MeshStandardMaterial({ roughness: 0.88, flatShading: true })
const leaf = ['#a94922', '#cd7226', '#bca440', '#e7a43a', '#8e983e']
const metal = '#283638',
  accent = '#ffab28'
// Per-instance tint in linear space keeps variation across repeated leaf clusters.
const foliage = [
  new T.Color(1.05, 1.16, 0.9),
  new T.Color(1.32, 1.24, 0.72),
  new T.Color(1.66, 1.17, 0.59),
  new T.Color(1.18, 1.07, 0.83),
  new T.Color(1.86, 1.05, 0.58),
]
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
shapes.fir = fir()
const shadowCasters = new Set(['structure','brick','concrete','timber','tiles'])
const stamp = new T.Object3D(),
  color = new T.Color()
/** Local instance batches share geometry across streamed sections. */
function batch(group, { materials = {}, models = {}, village } = {}) {
  const pool = {}
  function put(shape, col, x, y, z, w, h, d, yaw = 0, tilt = 0, bank = 0) {
    ;(pool[shape] ??= []).push([col, x, y, z, w, h, d, yaw, tilt, bank])
  }
  function finish() {
    for (const [key, items] of Object.entries(pool)) {
      const material = models[key]?.material ?? materials[key] ?? matt
      const geometry = models[key]?.geometry ?? shapes[key] ?? shapes.box
      const cast = shadowCasters.has(key)
      const mesh = village ? null : new T.InstancedMesh(geometry, material, items.length)
      const cells = new Map()
      items.forEach(([col, x, y, z, w, h, d, yaw, tilt, bank], i) => {
        stamp.position.set(x, y, z)
        stamp.scale.set(w, h, d)
        stamp.rotation.set(tilt, yaw, bank, 'YXZ')
        stamp.updateMatrix()
        if (village) {
          const id = floor(x / 30) + ',' + floor(z / 30)
          if (!cells.has(id)) cells.set(id, { region: group, items: [] })
          cells.get(id).items.push({ matrix: stamp.matrix.clone(), color: new T.Color(col) })
        } else {
          mesh.setMatrixAt(i, stamp.matrix)
          mesh.setColorAt(i, color.set(col))
        }
      })
      if (village) {
        village.add(key, geometry, material, cast, cells)
        continue
      }
      mesh.castShadow = cast
      mesh.receiveShadow = true
      mesh.frustumCulled = true
      mesh.matrixAutoUpdate = false
      mesh.computeBoundingSphere()
      group.add(mesh)
    }
    for (const key of Object.keys(pool)) delete pool[key]
  }
  return { put, box: (...a) => put('box', ...a), finish }
}

function paintSign(p, text, bg = '#213e3a', fg = '#ffffff') {
  p.fillStyle = bg
  p.fillRect(0, 0, 512, 100)
  p.strokeStyle = fg
  p.lineWidth = 4
  p.strokeRect(7, 7, 498, 86)
  p.textAlign = 'center'
  p.fillStyle = fg
  p.font = 'bold 54px sans-serif'
  p.fillText(text, 256, 69, 470)
}

function sign(group, text, x, y, z, width, angle = 0, bg, fg) {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 100
  paintSign(c.getContext('2d'), text, bg, fg)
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

// Preserve each 512 x 100 sign while sharing one texture and one plane.
function signAtlas(group, signs) {
  const canvas = document.createElement('canvas')
  const columns = 4
  canvas.width = columns * 512
  canvas.height = Math.ceil(signs.length / columns) * 112
  const ctx = canvas.getContext('2d')
  const plane = new T.PlaneGeometry()
  const offset = new T.InstancedBufferAttribute(new Float32Array(signs.length * 2), 2)
  plane.setAttribute('signOffset', offset)
  const cells = signs.map(({ region, text, x, y, z, width, angle, bg, fg }, i) => {
    const left = (i % columns) * 512
    const top = floor(i / columns) * 112 + 6
    ctx.save()
    ctx.translate(left, top)
    ctx.fillStyle = bg
    ctx.fillRect(0, -6, 512, 112)
    paintSign(ctx, text, bg, fg)
    ctx.restore()
    offset.setXY(i, left / canvas.width, 1 - (top + 100) / canvas.height)
    const matrix = new T.Matrix4().makeRotationY(angle)
    matrix.scale(new T.Vector3(width, (width * 100) / 512, 1)).setPosition(x, y, z)
    return { region, items: [{ matrix }] }
  })
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.repeat.set(512 / canvas.width, 100 / canvas.height)
  const material = new T.MeshBasicMaterial({ map })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec2 signOffset;\n' +
      shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv += signOffset;')
  }
  return staticInstances(group, plane, material, cells, false)
}

// A parked model never articulates. Bake its wheels and body once per material,
// then share the result across all parking spaces, including different paint colours.
function parkedFleet(group, parked, cullers) {
  const contacts = parked.map((space) => ({ region: space, items: [{ matrix: space.matrix }] }))
  cullers.push(staticInstances(group, contactPlane, contactMaterial(true), contacts, false))
  const parts = Object.fromEntries(basic.map((key) => [key, 1]))
  for (const model of new Set(parked.map((space) => space.model))) {
    const prototype = makeCar({ model, parts, paint: '#ffffff' })
    prototype.updateMatrixWorld(true)
    const batches = new Map()
    prototype.traverseVisible((mesh) => {
      if (!mesh.isMesh) return
      if (!batches.has(mesh.name)) batches.set(mesh.name, { material: mesh.material, pieces: [] })
      batches.get(mesh.name).pieces.push(bakedGeometry(mesh))
    })
    const spaces = parked.filter((space) => space.model === model)
    for (const [name, { material, pieces }] of batches) {
      const geometry = mergeGeometries(pieces)
      const cells = spaces.map((space) => ({
        region: space,
        items: [{ matrix: space.matrix, color: name === 'paint' ? space.paint : null }],
      }))
      cullers.push(staticInstances(group, geometry, material, cells, false))
    }
  }
}

// A row can span several terrain cells. Cull each crown and trunk separately,
// with just two instanced draws for each of the two detail levels.
function streetTrees(group, models, cullers, software) {
  const trees = townTrees.map(({ x, z, scale }) => {
    const yaw = noise(floor(x), floor(z), 8) * 6
    const matrix = new T.Matrix4()
      .makeRotationY(yaw)
      .scale(new T.Vector3(scale, scale * (0.93 + 0.14 * noise(x, z, 31)), scale))
      .setPosition(x, height(x, z), z)
    const color = foliage[floor(noise(x, z, 11) * foliage.length)]
    return { x, z, matrix, color, near: {}, far: {} }
  })
  for (const [level, prefix] of [
    ['near', ''],
    ['far', 'Distant'],
  ]) {
    for (const part of ['Trunk', 'Crown']) {
      const { geometry, material } = models[prefix + part]
      const cells = trees.map((t) => ({
        region: t[level],
        items: [{ matrix: t.matrix, color: part === 'Crown' ? t.color : null }],
      }))
      cullers.push(staticInstances(group, geometry, material, cells, false))
    }
  }
  const near = (software ? 25 : 48) ** 2,
    far = (software ? 195 : 440) ** 2
  return (x, z) => {
    for (const t of trees) {
      const d = (t.x - x) ** 2 + (t.z - z) ** 2
      t.near.visible = d < near
      t.far.visible = d >= near && d < far
    }
  }
}

function town(software, addLight, models) {
  const signs = []
  function sign(region, text, x, y, z, width, angle = 0, bg = '#213e3a', fg) {
    signs.push({ region, text, x, y, z, width, angle, bg, fg })
  }
  const materials={...buildingMaterials(),...villageMaterials()}
  const cullers = []
  const batches = new Map()
  const village = {
    add(key, geometry, material, cast, cells) {
      const id = key + ':' + cast
      if (!batches.has(id)) batches.set(id, { geometry, material, cast, cells: [] })
      batches.get(id).cells.push(...cells.values())
    },
  }
  const group=new T.Group()
  const base=batch(group,{materials,village,models})
  const districts=new Map()
  function detailAt(x,z){
    const i=Math.floor(x/32),j=Math.floor(z/32),k=i*100+j
    if(!districts.has(k)){
      const trim=new T.Group()
      group.add(trim)
      districts.set(k,{trim,x:(i+.5)*32,z:(j+.5)*32,...batch(trim,{materials,village})})
    }
    return districts.get(k)
  }
  const detail={
    box:(color,x,y,z,...args)=>detailAt(x,z).box(color,x,y,z,...args),
    put:(shape,color,x,y,z,...args)=>detailAt(x,z).put(shape,color,x,y,z,...args),
  }
  const hearths=buildVillage(group,base,detail,(...args)=>sign(group,...args),addLight)
  const parked=parkedCars.map(({x,z},i)=>({
    x,z,visible:true,model:i%2?3:4,
    matrix:new T.Matrix4().makeRotationY((i%2?1:-1)*PI/2).setPosition(x,0,z),
    paint:new T.Color(['#57736d','#a33a27','#d6ae6e'][i]),
  }))
  parkedFleet(group,parked,cullers)
  const updateTrees=streetTrees(group,models,cullers,software)
  base.finish()
  for (const block of districts.values())block.finish()
  group.userData.detail=(x,z,view,shadow)=>{
    const limit=software?65:108
    for(const space of parked)space.visible=(space.x-x)**2+(space.z-z)**2<limit**2
    for(const block of districts.values())block.trim.visible=(block.x-x)**2+(block.z-z)**2<limit**2
    updateTrees(x,z)
    hearths(x,z)
    for(const cull of cullers)cull(view,shadow)
  }
  cullers.push(signAtlas(group, signs))
  for (const { geometry, material, cells, cast } of batches.values())
    cullers.push(staticInstances(group, geometry, material, cells, cast))
  batches.clear()
  return group
}

function boardwalk(m, span, fragile) {
  const group = new T.Group(),
    { box, finish } = batch(group)
  const { start, end, width, u, planks } = span
  const yaw = -Math.atan2(m.s, m.c)
  const xyz = (v, dx, dy) => [
    m.x + m.s * v + m.c * (u + dx),
    m.elevation(v / m.duration) + dy,
    m.z - m.c * v + m.s * (u + dx),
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
  if (m.id === 6)
    for (const { x, y, z, r } of temples) {
      put('structure', '#ad7040', x, y - 6, z, r * 2, 12, r * 2)
      const sandstone = ['#dea55f', '#db9d56', '#d0995d', '#dbad70', '#e9b46b']
      for (let i = 0; i < r; i++) {
        const width = (r - i) * 2
        const course = sandstone[floor(noise(x, i) * sandstone.length)]
        put('structure', course, x, y + i * 0.97 + 0.46, z, width, 0.99, width)
        for (const dir of [-1, 1]) {
          // Narrow mortar joints and a few darker replacement stones.
          const v = (noise(i, r, dir) - 0.5) * (width - 2)
          const tint = i < r - 2 ? '#bb8147' : '#ffc572'
          box(tint, x + v, y + i * 0.97 + 0.48, z + dir * (width * 0.5 + 0.01), 1.69, 0.89, 0.06)
          box(tint, x + dir * (width * 0.5 + 0.01), y + i * 0.97 + 0.48, z + v, 0.06, 0.89, 1.81)
        }
      }
      put('structure', '#ffca72', x, y + r * 0.97 + 0.22, z, 2.24, 0.5, 2.24)
    }
  for (const span of m.bridges) group.add(boardwalk(m, span, fragile))
  for (const [point, text] of [
    [m, 'ŠTART   /   ' + m.id],
    [m.path.at(-1), m.name],
  ]) {
    if ((point === m && m.lo !== 0) || (point !== m && m.hi !== m.duration)) continue
    const { x } = point,
      z = point === m ? point.z : point.z - 3.5,
      y = height(x, z)
    for (const d of [-1, 1]) {
      box(metal, x + d * m.c * 5, y + 2, z + d * m.s * 5, 0.25, 6, 0.25, angle)
      box(accent, x + d * m.c * 5, y + 3, z + d * m.s * 5, 0.4, 1.7, 0.4, angle)
    }
    box(metal, x, y + 5, z, 10.5, 1.55, 0.4, angle)
    sign(group, text, x - 0.24 * m.s, y + 5, z + 0.24 * m.c, 7.5, angle, '#252e32', accent)
  }
  if (m.lo === 0) {
    const hut = huts[m.id - 1],
      y = height(hut.x, hut.z)
    const wall = (col, x, h, z, w, t, d, a = 0) =>
      put('structure', col, hut.x + x, y + h, hut.z + z, w, t, d, 0, a)
    wall('#886042', 0, 1.5, -3, 8, 4, 0.28)
    for (const d of [-1, 1]) {
      wall('#876044', d * 3.86, 1.5, 0, 0.28, 4, 6)
      wall('#996a46', d * 2.7, 1.5, 3, 2.6, 4, 0.28)
      wall('#334a4c', 0, 4, d * 1.72, 9, 0.35, 4.2, d * 0.48)
      wall('#abcacd', d * 2.66, 1.95, 3.16, 1.4, 1, 0.1)
    }
    sign(group, 'ÚTULŇA', hut.x, y + 3, hut.z + 3.18, 2.9)
  }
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
    if (m.id === 12 && i % 12) continue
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
        v = m.z - i
      const slope = (m.offset((i + 1) / m.duration) - m.offset((i - 1) / m.duration)) * 0.5
      for (const dir of [-1, 1]) {
        const seed = noise(i, dir)
        const x = m.x + u + dir * (m.width * 0.49 + seed * 0.8) * hypot(1, slope),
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
        const lx = m.x + u + dir * (m.width * 0.5 - noise(dir, i) * 1.6)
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
    if (m.hi === m.duration)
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
          put(
            'stone',
            stone,
            ...pos(dir * 4.5, 0.24 + k * 0.37, 5),
            1 - 0.13 * k,
            0.34,
            0.82 - 0.1 * k,
            k
          )
      }
    if (m.id === 12 && m.hi === m.duration) {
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
      sign(group, 'WHITE CROWN   /   XII', ...pos(0, 6.45, 8.5), 7.8, angle, '#483025', '#ffcd57')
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
  const xx = m.x + m.s * t * m.duration + m.c * m.offset(t)
  const zz = m.z - m.c * t * m.duration + m.s * m.offset(t)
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
  const material = new T.MeshStandardMaterial({ vertexColors: true, map, roughness: 0.91 })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
   #include <color_fragment>
   vec2 p=vMapUv*9.;
   vec3 grit=texture2D(map,p*.57).rgb;
   diffuseColor.rgb*=mix(vec3(1.),grit+.18,1.-smoothstep(8.,30.,length(vViewPosition)));
   float r=length(p);
   float aa=clamp(length(fwidth(p))*.42,.009,.24);
   float grain=grit.r-.76;
   float mottling=texture2D(map,p*.033).r-.76;
   float gravel=texture2D(map,p*.21).r-.76;
   if(r < 300.) {
     float edge=1000.;
     ${laneShader}
     float irregular=edge+grain*.25+mottling*.87+gravel*.34;
     float shoulder=1.-smoothstep(.06,1.35,irregular+gravel*.51);
     vec3 dust=vec3(.39,.285,.157)*(.92+gravel*.84+grain*.6);
     diffuseColor.rgb=mix(diffuseColor.rgb,dust,shoulder*.81);
     float tracks=1.-smoothstep(.19,.62,abs(-edge-2.48));
     float stones=smoothstep(.84,.95,grit.r)*.14;
     float mainStreet=1.-smoothstep(3.47,5.25,min(abs(p.y),max(abs(p.x),p.y)));
     float seal=mainStreet*(1.-smoothstep(68.,223.,r))*(1.-smoothstep(-1.,.04,irregular));
     vec3 road=mix(vec3(.337,.264,.17),vec3(.167,.146,.119),seal);
     road=road*(1.+grain*1.12+mottling*.81+gravel*.6-.126*tracks)+stones;
     road=mix(road,dust,.36*smoothstep(-1.28,-.04,irregular));
     float end=1.-smoothstep(282.,296.,r);
     diffuseColor.rgb=mix(diffuseColor.rgb,road,(1.-smoothstep(-.16-aa,.18+aa,irregular))*end);
   }
  `
    )
  }
  return material
}
const palette = {
  grass: '#7e9049',
  mud: '#684530',
  // The fragment shader lays the pavement over a continuous grass base.
  road: '#7e9049',
  trail: '#b29673',
  snow: '#d9e8f7',
  rock: '#756f65',
  bridge: '#a49371',
  sand: '#d6a467',
  ice: '#83bfce',
  water: '#476960',
}
// A close chase camera can end up inside a canopy. Dither only the intervening
// foliage and trunks in the near ring, leaving trees ahead of the driver solid.
function foregroundTrees(models) {
  const reach = { value: 0 }
  const canopy = { ...models }
  for (const key of ['fir', 'post', 'crown', 'blossoms', 'DistantCrown', 'DistantTrunk']) {
    const original = models[key]?.material ?? matt,
      mat = original.clone()
    mat.customProgramCacheKey = () => original.customProgramCacheKey() + '-chase'
    mat.onBeforeCompile = (shader, renderer) => {
      original.onBeforeCompile(shader, renderer)
      shader.uniforms.chaseReach = reach
      shader.fragmentShader =
        'uniform float chaseReach;\n' +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
        #include <clipping_planes_fragment>
        if(vViewPosition.z<chaseReach){
          float radial=length(vViewPosition.xy);
          float fade=smoothstep(chaseReach-1.6,chaseReach,vViewPosition.z);
          fade=max(fade,smoothstep(1.48,2.77,radial));
          float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          if(fade<=threshold) discard;
        }`
        )
    }
    canopy[key] = { geometry: models[key]?.geometry ?? shapes[key], material: mat }
  }
  return { canopy, reach }
}
function chunk(i, j, lod, material, models) {
  const group = new T.Group(),
    { put, finish } = batch(group, { models })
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
    const field = terrainAt(x, z, false)
    const { type: s, region, m, a: road, y: h } = field
    position.setXYZ(a, x, h - (border ? 12 : 0), z)
    uv.setXY(a, x / 9, z / 9)
    color.set(palette[s])
    if (s === 'grass') {
      if (region === 'village') color.set(meadow(x,z)?'#a2a257':'#758941')
      else if (region === 'blossom') color.set('#989153')
      else if (region === 'forest') color.set(meadow(x, z) ? '#bd9e52' : '#536c32')
      else if (region === 'canyon') color.set('#867745')
    }
    if (s === 'rock' && !field.trail)
      color.set(region === 'canyon' ? '#93593d' : region === 'desert' ? '#ad724d' : '#7a7966')
    if (field.trail) {
      if (s === 'snow') color.set('#9db1c5')
      if (s === 'ice') color.set('#6196ac')
      if (s === 'rock') color.set(region === 'canyon' ? '#d58f61' : '#b8a287')
      if (s === 'sand') color.set('#bd813e')
      if (field.hidden) color.set('#8b814e')
      const d =
        m && road.v >= -2 && road.d < m.width * 0.5
          ? road.d
          : abs(field.clear + (field.hidden ? 1.86 : 3.18))
      const tread = Math.max(0, 1 - abs(d - 0.97) / 0.81)
      color.multiplyScalar(1 - 0.42 * tread)
    }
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
    if (planted.has(p)) continue
    const { x, z, scale: k } = p,
      h = height(x, z),
      r = noise(floor(x), floor(z), 8)
    if (p.snow && h > 265 && r < 0.61) {
      put(
        'serac',
        r < 0.27 ? '#95c9dc' : '#c6e7ea',
        x,
        h - 0.6,
        z,
        1.15 * k,
        3.8 * k,
        1.28 * k,
        r * 6,
        0.23
      )
      continue
    }
    if (p.kind === 'rock') {
      put(
        'stone',
        p.region === 'desert'
          ? r < 0.28
            ? '#a95f35'
            : r < 0.59
              ? '#a06c4c'
              : '#bf895a'
          : r < 0.5
            ? '#77746c'
            : '#97958d',
        x,
        h + 0.35 * k,
        z,
        k * 1.28,
        p.region === 'desert' ? k * (0.54 + 0.7 * r) : k,
        k * 1.12,
        r * 6,
        0.25
      )
      continue
    }
    const flower = p.region === 'blossom'
    if (!lod && (flower || (!p.snow && r < 0.21))) {
      const tint = flower ? ['#ff99ad', '#ffc5cd', '#ed83a8', '#ffd2d4'][floor(4 * r)] : '#779937'
      put('DistantTrunk', 0xffffff, x, h, z, k, k * 0.83, k, r * 6)
      put(flower ? 'blossoms' : 'DistantCrown', flower ? tint : 0xffffff, x, h, z, k, k * 0.83, k, r * 6)
      if (flower) put('crown', tint, x, h + 4.99 * k, z, 2.1 * k, 1.55 * k, 2.23 * k, r * 6)
      continue
    }
    if (lod < 2) put('post', '#48352b', x, h + 2.6 * k, z, k * 0.226, k * 6.4, k * 0.226)
    if (flower || (!p.snow && r < 0.21)) {
      const pink = ['#ef91a5', '#ffc3c1', '#e66e97', '#f9adb9', '#ffdbd3']
      const greens = ['#7b9638', '#87a042', '#4d802e', '#476c32', '#718940']
      const tint = (flower ? pink : greens)[floor(noise(x, z, 17) * 5)]
      put('stone', tint, x, h + 5.25 * k, z, 3.55 * k, 2.38 * k, 3.5 * k, r * 6, r * 0.17)
    } else {
      const tint = p.snow ? '#71938e' : r < 0.46 ? '#183d2b' : r < 0.73 ? '#345e30' : '#426d39'
      const tall = (9.5 + 3.1 * r) * k
      if (!lod) put('fir', tint, x, h + 0.95 * k, z, 3.08 * k, tall, 3.08 * k, r * 6, r * 0.043)
      else put('cone', tint, x, h + tall * 0.54, z, 3 * k, tall, 3 * k, r * 6)
      if (lod === 1 || p.snow)
        put(
          'cone',
          p.snow ? '#e7f2fe' : tint,
          x,
          h + tall * 0.83,
          z,
          2.17 * k,
          tall * 0.65,
          2.17 * k,
          r * 6
        )
    }
  }
  if (lod < 2) {
    for (let k = 0; k < (lod ? 105 : 810); k++) {
      const x = (i + noise(i, j, k + 6020)) * n,
        z = (j + noise(i, j, k + 7240)) * n
      const { y, type, hidden, clear, region } = terrainAt(x, z)
      if ((type !== 'grass' && !hidden) || (!hidden && clear < 0.15)) continue
      if(region==='village' && abs(x)<121&&abs(z+5)<57){
        // Leave the workshops, patios and the middle of the lanes clear.
        if(clear>1.92||clear<.45||z>23&&z<39&&abs(x)<80)continue
        const tint=noise(i,k,22)
        put('sedge',tint>.53?'#a2ad48':'#718636',x,y-.025,z,1.3,.19+tint*.22,1.1,tint*6.28)
        continue
      }
      const wheat = meadow(x, z),
        f = noise(k, i, j)
      if (!wheat && !hidden && f < 0.45) continue
      const shade = wheat
        ? f < 0.45
          ? '#e8c270'
          : '#bb893d'
        : region === 'blossom'
          ? '#9ca04b'
          : '#819140'
      const scale = hidden ? 0.25 + f * 0.23 : wheat ? 0.78 + f * 0.61 : 0.31 + f * 0.42
      put(lod ? 'sedge' : 'tuft', shade, x, y - 0.06, z, 1.24, scale, 1.24, f * 6.28)
    }
  }
  finish()
  geo.computeBoundingBox()
  const bounds = geo.boundingBox.clone().expandByScalar(6)
  bounds.max.y += 12
  return { group, geo, mud, lod, bounds }
}
/** Stream metre resolution around the vehicle, then two cheaper rings. */
export function createLand(scene, software, tree, addLight) {
  const models = Object.fromEntries(tree.children.map((mesh) => [mesh.name, mesh]))
  const petals = models.DistantCrown.material.clone()
  petals.color.set(0xffffff)
  petals.vertexColors = false
  petals.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      vec4 flowers=texture2D(map,vMapUv);
      diffuseColor.a*=flowers.a;
      diffuseColor.rgb*=.55+1.23*sqrt(flowers.g);
    `
    )
  }
  models.blossoms = { geometry: models.DistantCrown.geometry, material: petals }
  const near = foregroundTrees(models)
  const fragile = new Map(),
    hidden = new Set(),
    collapsed = new T.Matrix4().makeScale(0, 0, 0)
  const material = groundMaterial(),
    active = new Map(),
    village = town(software, addLight, models),
    routes = mountains.map((m) => trail(m, fragile))
  const outdoors = new T.Group()
  outdoors.add(village, ...routes)
  scene.add(outdoors)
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
    outdoors.remove(item.group)
    item.geo.dispose()
    for (const node of item.group.children) if (node.isInstancedMesh) node.dispose()
    active.delete(k)
  }
  let revision = sectorRevision
  function update(x, z, view, shadow, eye) {
    near.reach.value = eye ? Math.max(0, hypot(x - eye.x, z - eye.z) - 0.48) : 0
    if (revision !== sectorRevision) {
      revision = sectorRevision
      const old = routes[11]
      if (old) {
        old.removeFromParent()
        old.traverse((obj) => {
          if (obj.isInstancedMesh) obj.dispose()
          if (obj.material?.map?.isCanvasTexture) {
            obj.geometry.dispose()
            obj.material.map.dispose()
            obj.material.dispose()
          }
        })
        routes.pop()
      }
      fragile.clear()
      hidden.clear()
      if (mountains[11]) {
        const next = trail(mountains[11], fragile)
        routes.push(next)
        outdoors.add(next)
      }
      for (const [k, item] of active) {
        const d = Math.hypot((item.i + 0.5) * n - x, (item.j + 0.5) * n - z)
        if (d > 305 || !old || !mountains[11]) discard(k, item)
      }
      last = ''
    }
    outdoors.visible = !!view
    if (!view) return
    const u = floor(x / n),
      v = floor(z / n),
      key = u + ',' + v
    village.visible = hypot(x, z) < (software ? 408 : 685)
    if (village.visible) village.userData.detail(x, z, view, shadow)
    if (last !== key) {
      const first = !last || !active.has(key)
      last = key
      queue = []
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
    for (const item of active.values()) {
      const inView = view.intersectsBox(item.bounds)
      if (inView && eye) {
        const id = Math.floor(eye.x / 18) * 65536 + Math.floor(eye.z / 18)
        if (item.occlusion !== id || abs(item.eyeY - eye.y) > 5) {
          item.occlusion = id
          item.eyeY = eye.y
          item.behind = occluded(eye, item.bounds)
        }
      }
      item.group.visible = (inView && !item.behind) || !!shadow?.intersectsBox(item.bounds)
    }
  }
  function build({ i, j, lod, k }) {
    if (active.has(k)) discard(k, active.get(k))
    const item = chunk(i, j, lod, material, lod ? models : near.canopy)
    item.i = i
    item.j = j
    active.set(k, item)
    outdoors.add(item.group)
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

// Cull a complete tile only when its upper corners and centre all sit behind
// intervening terrain. Keep nearby tiles and the sunlight frustum conservative.
function occluded(eye, bounds) {
  const u = (bounds.min.x + bounds.max.x) * 0.5,
    v = (bounds.min.z + bounds.max.z) * 0.5
  if (hypot(eye.x - u, eye.z - v) < 153) return false
  for (const [x, z] of [
    [u, v],
    [bounds.min.x, bounds.min.z],
    [bounds.min.x, bounds.max.z],
    [bounds.max.x, bounds.min.z],
    [bounds.max.x, bounds.max.z],
  ]) {
    let blocked = false
    for (let k = 1; k <= 5; k++) {
      const f = k / 6
      if (
        height(eye.x + (x - eye.x) * f, eye.z + (z - eye.z) * f, false) >
        eye.y + (bounds.max.y - eye.y) * f + 9
      ) {
        blocked = true
        break
      }
    }
    if (!blocked) return false
  }
  return true
}
function grassGeometry(count) {
  const v = []
  for (let i = 0; i < count; i++) {
    const a = 2.4 * i,
      x = 0.85 * sin(a) * noise(i, 5),
      z = 0.85 * cos(a) * noise(i, 3),
      y = 0.62 + 0.4 * noise(i, 7)
    const dx = 0.058 * cos(a),
      dz = 0.058 * sin(a)
    const tip = [x + 0.24 * sin(a), y, z + 0.16 * cos(a)]
    v.push(x - dx, 0, z - dz, x + dx, 0, z + dz, ...tip, x + dx, 0, z + dz, x - dx, 0, z - dz, ...tip)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geo.computeVertexNormals()
  return geo
}
shapes.tuft = grassGeometry(16)
shapes.sedge = grassGeometry(4)
shapes.serac = new T.CylinderGeometry(0.56, 1.1, 1.27, 5)
shapes.crown = mergeGeometries(
  Array.from({ length: 13 }, (_, i) => {
    const a = 2.4 * i,
      r = i === 0 ? 0 : 0.62
    return new T.IcosahedronGeometry(i === 0 ? 0.81 : 0.38 + noise(i, 12) * 0.27, 0).translate(
      r * cos(a),
      0.28 * sin(a * 3) + 0.09,
      r * sin(a)
    )
  })
)
shadowCasters.add('fir')
shadowCasters.add('crown')
shadowCasters.add('blossoms')
