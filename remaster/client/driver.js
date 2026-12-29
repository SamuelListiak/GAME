import * as T from 'three'
import { CFG } from '../shared/config.js'
const sphere = new T.SphereGeometry(1, 12, 9),
  tapered = new T.CylinderGeometry(0.87, 1, 1, 12),
  block = new T.BoxGeometry()
// Sections run from hem to collar. Shared rings keep the silhouette smooth.
function sculpt(rows) {
  const pos = [],
    indices = [],
    n = 20
  for (const [y, w, d, z = 0] of rows) {
    const start = pos.length / 3
    for (let j = 0; j < n; j++) {
      const a = (2 * Math.PI * j) / n
      pos.push(w * Math.cos(a), y, z + d * Math.sin(a))
      const p = start + j,
        q = start + ((j + 1) % n)
      if (start) indices.push(p - n, p, q, q, q - n, p - n)
    }
  }
  const end = pos.length / 3 - n
  for (let j = 1; j < n - 1; j++) indices.push(0, j, j + 1, end, end + j + 1, end + j)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}
const tailored = {
  jacket: sculpt([
    [0.04, 0.178, 0.117],
    [0.075, 0.209, 0.143],
    [0.095, 0.212, 0.145],
    [0.112, 0.201, 0.14],
    [0.136, 0.211, 0.148],
    [0.22, 0.196, 0.137],
    [0.33, 0.222, 0.154],
    [0.394, 0.25, 0.152],
    [0.441, 0.255, 0.142],
    [0.473, 0.236, 0.127],
    [0.51, 0.131, 0.108],
    [0.519, 0.094, 0.084],
  ]),
  face: sculpt([
    [-0.011, 0.052, 0.066, -0.037],
    [0.022, 0.092, 0.098, -0.031],
    [0.085, 0.121, 0.133, -0.017],
    [0.127, 0.133, 0.136, -0.012],
    [0.183, 0.132, 0.136, -0.007],
    [0.23, 0.128, 0.127],
    [0.271, 0.112, 0.103],
    [0.304, 0.073, 0.08],
    [0.316, 0.022, 0.03],
  ]),
  beard: sculpt([
    [-0.019, 0.051, 0.056, -0.056],
    [0.012, 0.094, 0.093, -0.055],
    [0.049, 0.113, 0.109, -0.044],
    [0.083, 0.116, 0.118, -0.031],
    [0.091, 0.106, 0.106, -0.031],
  ]),
  hair: sculpt([
    [0.17, 0.132, 0.104, 0.041],
    [0.208, 0.142, 0.133, 0.016],
    [0.237, 0.147, 0.147, 0.002],
    [0.267, 0.144, 0.147, -0.011],
    [0.311, 0.116, 0.124, -0.006],
    [0.336, 0.068, 0.071],
  ]),
  sleeve: sculpt([
    [-0.308, 0.061, 0.071],
    [-0.273, 0.079, 0.077],
    [-0.25, 0.075, 0.081],
    [-0.21, 0.079, 0.087],
    [-0.162, 0.08, 0.094],
    [-0.056, 0.096, 0.106],
    [0.009, 0.095, 0.096],
    [0.046, 0.075, 0.073],
    [0.067, 0.037, 0.036],
  ]),
  cuff: sculpt([
    [-0.26, 0.058, 0.06],
    [-0.201, 0.066, 0.069],
    [-0.178, 0.074, 0.077],
    [-0.166, 0.067, 0.074],
    [-0.104, 0.078, 0.084],
    [-0.036, 0.077, 0.081],
    [0.008, 0.076, 0.079],
    [0.036, 0.063, 0.065],
  ]),
  thigh: sculpt([
    [-0.46, 0.067, 0.072],
    [-0.414, 0.091, 0.1, -0.005],
    [-0.34, 0.087, 0.09],
    [-0.24, 0.098, 0.103],
    [-0.105, 0.111, 0.117],
    [-0.034, 0.112, 0.114],
    [0.02, 0.089, 0.092],
  ]),
  calf: sculpt([
    [-0.35, 0.067, 0.068],
    [-0.29, 0.076, 0.082],
    [-0.266, 0.072, 0.077],
    [-0.18, 0.081, 0.093, 0.014],
    [-0.116, 0.085, 0.097, 0.012],
    [-0.06, 0.08, 0.087],
    [0.008, 0.089, 0.095],
    [0.047, 0.079, 0.081],
  ]),
  shoe: sculpt([
    [-0.495, 0.089, 0.153, -0.049],
    [-0.46, 0.096, 0.154, -0.054],
    [-0.425, 0.095, 0.147, -0.052],
    [-0.407, 0.091, 0.133, -0.046],
    [-0.371, 0.084, 0.093, -0.009],
    [-0.312, 0.086, 0.091],
    [-0.296, 0.092, 0.096],
    [-0.281, 0.089, 0.091],
  ]),
  sole: sculpt([
    [-0.518, 0.088, 0.148, -0.049],
    [-0.506, 0.096, 0.158, -0.05],
    [-0.477, 0.098, 0.158, -0.05],
    [-0.47, 0.094, 0.153, -0.05],
  ]),
}
const ribbon = (points, r) =>
  new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 12, r, 6, false)
const zip = ribbon(
  [
    [0, 0.078, -0.145],
    [0, 0.148, -0.148],
    [0, 0.228, -0.138],
    [0, 0.34, -0.155],
    [0, 0.425, -0.148],
    [0, 0.503, -0.112],
  ],
  0.009
)
const seam = ribbon(
  [
    [0.068, 0.17, -0.135],
    [0.104, 0.216, -0.119],
    [0.155, 0.259, -0.096],
  ],
  0.006
)

const materials = new Map()
function joint(parent, x, y, z) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}
function part(parent, shape, color, x, y, z, w, h, d) {
  if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: 0.72 }))
  const mesh = new T.Mesh(shape, materials.get(color))
  mesh.position.set(x, y, z)
  mesh.scale.set(w, h, d)
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
export function avatar(style = 0) {
  const g = new T.Group(),
    waist = joint(g, 0, 0.94, 0),
    head = joint(waist, 0, 0.575, 0)
  const jacket = CFG.paint[style],
    navy = 0x203142,
    boot = 0x281f1b,
    skin = 0xd99a70,
    trim = 0xffc15e
  const dress = (parent, geo, color) => part(parent, geo, color, 0, 0, 0, 1, 1, 1)
  part(g, sphere, navy, 0, 0.91, 0, 0.205, 0.135, 0.134)
  dress(waist, tailored.jacket, jacket)

  part(waist, tapered, navy, 0, 0.048, 0, 0.21, 0.067, 0.148)
  dress(waist, zip, navy)
  part(waist, block, trim, 0, 0.428, -0.158, 0.02, 0.042, 0.013)
  const neck = part(waist, tapered, skin, 0, 0.543, 0, 0.08, 0.14, 0.08)
  part(waist, tapered, navy, 0, 0.504, 0, 0.145, 0.077, 0.139)
  dress(head, tailored.face, skin)
  dress(head, tailored.hair, 0x56372a)
  dress(head, tailored.beard, 0x653f2d)
  part(head, sphere, 0xe39c7b, 0, 0.061, -0.151, 0.041, 0.009, 0.006)
  part(head, sphere, 0x69391e, -0.045, 0.262, -0.109, 0.091, 0.043, 0.058).rotation.z = 0.32
  part(head, sphere, skin, 0, 0.109, -0.15, 0.027, 0.037, 0.036)
  part(head, block, boot, 0, 0.154, -0.149, 0.233, 0.025, 0.02)
  const legs = [],
    arms = []
  for (const dir of [-1, 1]) {
    part(head, sphere, skin, 0.126 * dir, 0.111, 0, 0.027, 0.044, 0.026)
    part(head, sphere, 0x172b37, 0.057 * dir, 0.143, -0.141, 0.053, 0.039, 0.017)
    dress(waist, seam, navy).scale.x = dir
    part(waist, block, trim, 0.118 * dir, 0.364, -0.131, 0.109, 0.024, 0.012).rotation.y = -dir * 0.36
    part(head, sphere, 0x8db6bc, dir * 0.063, 0.16, -0.157, 0.029, 0.006, 0.003).rotation.z = 0.28
    const hip = joint(g, 0.113 * dir, 0.933, 0),
      knee = joint(hip, 0, -0.415, 0)
    dress(hip, tailored.thigh, navy)

    dress(knee, tailored.calf, navy)
    dress(knee, tailored.shoe, boot)

    dress(knee, tailored.sole, 0x171b21)
    for (let i = 0; i < 3; i++)
      part(knee, block, 0x957554, 0, -0.409 + 0.013 * i, -0.165 + 0.022 * i, 0.079, 0.008, 0.013)
    const shoulder = joint(waist, dir * 0.249, 0.45, 0),
      elbow = joint(shoulder, 0, -0.29, 0),
      hand = joint(elbow, 0, -0.284, 0)

    dress(shoulder, tailored.sleeve, jacket)
    part(shoulder, tapered, trim, 0, -0.22, 0, 0.081, 0.034, 0.091)

    dress(elbow, tailored.cuff, jacket)
    part(elbow, tapered, navy, 0, -0.238, 0, 0.061, 0.079, 0.067)
    part(hand, sphere, boot, 0, -0.029, 0, 0.057, 0.091, 0.054)
    part(hand, sphere, boot, -dir * 0.046, -0.012, -0.036, 0.025, 0.047, 0.03)
    legs.push({ hip, knee })
    arms.push({ shoulder, elbow, hand })
  }
  g.userData = { waist, head, neck, legs, arms, grip: arms[1].hand, phase: 0, stride: 0 }
  return g
}
export function animateDriver(doll, look, moving, holding, first, dt) {
  const rig = doll.userData
  rig.stride += (Number(moving) - rig.stride) * (1 - Math.exp(-14 * dt))
  rig.phase += dt * 10 * rig.stride
  rig.waist.rotation.x = look * 0.37
  rig.head.rotation.x = look * 0.63
  rig.head.visible = rig.neck.visible = !first
  rig.waist.position.y = 0.94 + 0.014 * rig.stride * Math.cos(2 * rig.phase)
  for (let i = 0; i < 2; i++) {
    const wave = Math.sin(rig.phase + i * Math.PI) * rig.stride
    const { hip, knee } = rig.legs[i],
      { shoulder, elbow, hand } = rig.arms[i]
    hip.rotation.x = 0.52 * wave
    knee.rotation.x = -0.72 * Math.max(0, Math.cos(rig.phase + i * Math.PI)) * rig.stride
    const carry = i === 1 && holding
    shoulder.rotation.x = carry ? 1.09 + look * 0.53 : -wave * 0.42
    elbow.rotation.x = carry ? 0.82 : 0.19
    hand.rotation.x = carry ? -1.91 - look * 0.53 : 0
  }
}
