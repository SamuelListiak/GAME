import { styleFor } from './tuning.js'
import * as T from '/three.js'
import { box, mesh, mat, tube, label, V, pi } from './world.js'
import { wheels, random, clamp } from './sim.js'
const black = mat(0x161b1f),
  rubber = mat(0x101112),
  alloy = mat(0x919394, 0.37, 0.45),
  steel = mat(0x353a3c, 0.45, 0.36),
  white = mat(0xedece0),
  red = mat(0xb8351d),
  amber = mat(0xe78516)
const lamp = (color) => new T.MeshBasicMaterial({ color })
function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
// Batch only rigid panels in a common local space. Moving or damageable pieces stay separate.
function batchBoxes(parent, exclude = []) {
  const groups = new Map()
  for (const o of parent.children) {
    if (o.geometry?.type !== 'BoxGeometry' || o.isInstancedMesh || exclude.includes(o)) continue
    if (!groups.has(o.material)) groups.set(o.material, [])
    groups.get(o.material).push(o)
  }
  for (const [material, objects] of groups) {
    if (objects.length < 3) continue
    const batch = new T.InstancedMesh(objects[0].geometry, material, objects.length)
    objects.forEach((o, i) => {
      o.updateMatrix()
      batch.setMatrixAt(i, o.matrix)
      o.removeFromParent()
    })
    batch.castShadow = batch.receiveShadow = true
    batch.userData.sharedBox = true
    parent.add(batch)
  }
}
function cylinder(g, m, x, y, z, r, h, n = 24) {
  const o = mesh(g, new T.CylinderGeometry(r, r, h, n), m, x, y, z)
  o.rotation.z = pi / 2
  return o
}
function tire(g, material, detail, compound = 0, rim = alloy) {
  cylinder(g, material, 0, 0, 0, 0.352, 0.246, 32)
  for (const sign of [-1, 1]) {
    cylinder(g, steel, 0.124 * sign, 0, 0, 0.235, 0.013)
    cylinder(g, rim, 0.137 * sign, 0, 0, 0.201, 0.019)
    cylinder(g, black, 0.15 * sign, 0, 0, 0.133, 0.02)
    cylinder(g, steel, 0.161 * sign, 0, 0, 0.074, 0.025)
  }
  if (detail) {
    const count = [36, 29, 21, 43][compound],
      block = new T.InstancedMesh(
        new T.BoxGeometry(0.128, 0.032, compound === 2 ? 0.083 : 0.046),
        material,
        count * 2
      ),
      d = new T.Object3D()
    for (let i = 0; i < count * 2; i++) {
      const sign = i % 2 ? 1 : -1,
        a = (i / count) * pi
      d.position.set(0.064 * sign, 0.35 * Math.cos(a), 0.35 * Math.sin(a))
      d.rotation.set(a, sign * [0.06, 0.22, 0.46, 0.29][compound], 0)
      d.updateMatrix()
      block.setMatrixAt(i, d.matrix)
    }
    block.castShadow = true
    g.add(block)
  }
}
function can(g) {
  box(g, red, 0, 0, 0, 0.33, 0.45, 0.19)
  box(g, black, 0, 0.26, 0, 0.22, 0.06, 0.1)
  for (const sign of [-1, 1]) box(g, steel, 0, 0, 0.096, 0.03, 0.43, 0.01).rotation.z = sign * 0.59
  box(g, black, 0, -0.08, 0, 0.36, 0.065, 0.206)
}
function tool(g) {
  box(g, steel, 0, 0, 0, 0.52, 0.24, 0.34)
  box(g, amber, 0, 0.11, 0, 0.54, 0.07, 0.35)
  box(g, black, 0, 0.16, 0, 0.21, 0.05, 0.08)
  box(g, alloy, 0, 0.06, 0.18, 0.1, 0.085, 0.01)
}
export function equipment(parent, i) {
  const g = group(parent)
  if (i === 0) {
    tire(g, rubber, true)
    g.rotation.z = pi / 2
  }
  if (i === 1) can(g)
  if (i === 2) tool(g)
  if (i === 3) {
    mesh(g, new T.TorusGeometry(0.144, 0.046, 8, 24), amber).rotation.x = pi / 2
    box(g, steel, 0.17, 0.03, 0, 0.09, 0.07, 0.07)
  }
  if (i === 4) {
    box(g, red, 0, 0, 0, 0.4, 0.06, 0.22)
    for (const side of [-1, 1]) box(g, alloy, 0, 0.086, 0, 0.34, 0.046, 0.09).rotation.z = side * 0.51
  }
  if (i === 5) {
    box(g, red, 0, 0, 0, 0.38, 0.27, 0.25)
    for (const side of [0, 1])
      box(g, white, 0, 0, 0.128, 0.16, 0.042, 0.012).rotation.z = (side * pi) / 2
  }
  return g
}
function loft(g, m, rows) {
  const pos = [],
    idx = []
  rows.forEach(([y, x, front, back], i) => {
    const cut = 0.104
    pos.push(
      -x + cut,
      y,
      front,
      x - cut,
      y,
      front,
      x,
      y,
      front + cut,
      x,
      y,
      back - cut,
      x - cut,
      y,
      back,
      -x + cut,
      y,
      back,
      -x,
      y,
      back - cut,
      -x,
      y,
      front + cut
    )
    for (let j = 0; j < 8 && i; j++) {
      const a = i * 8 + j,
        b = i * 8 + ((j + 1) % 8)
      idx.push(a - 8, a, b, b, b - 8, a - 8)
    }
  })
  for (let i = 1; i < 7; i++) {
    const a = (rows.length - 1) * 8
    idx.push(0, i, i + 1, a, a + i + 1, a + i)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  m.side = T.DoubleSide
  m.flatShading = true
  return mesh(g, geo, m)
}
function cockpit(g) {
  const dash = group(g)
  const vinyl = lamp(0x25292d),
    rim = lamp(0x474e51),
    shadow = lamp(0x101419)
  box(dash, vinyl, 0, 0.42, -1.122, 1.89, 0.728, 0.508)
  box(dash, shadow, 0, 0.793, -1.122, 1.89, 0.045, 0.528)
  box(dash, rim, 0, 0.732, -0.86, 1.88, 0.008, 0.024)
  for (const sign of [-1, 1]) {
    box(dash, vinyl, 0.866 * sign, 0.365, 0.05, 0.083, 0.698, 2.38)
    box(dash, shadow, 0.855 * sign, 0.728, 0.05, 0.092, 0.032, 2.38)
    box(dash, steel, 0.806 * sign, 0.56, -0.39, 0.06, 0.053, 0.27)
    for (const x of [0.69, 0.116]) {
      box(dash, shadow, x * sign, 0.67, -0.851, 0.194, 0.082, 0.022)
      for (let i = 0; i < 4; i++)
        box(dash, rim, x * sign, 0.644 + i * 0.017, -0.839, 0.176, 0.005, 0.009)
    }
  }
  box(dash, shadow, 0, 0.49, -0.827, 0.365, 0.226, 0.103)
  label(dash, 'FM   87.6     •     SK', 0, 0.528, -0.772, 0.286, 0.052, '#201e12', '#ffce6c')
  label(dash, 'RIDGELINE', 0.419, 0.665, -0.847, 0.232, 0.035, '#25292d', '#bdc3c5')
  const steering = mesh(dash, new T.TorusGeometry(0.181, 0.018, 10, 40), shadow, -0.37, 0.742, -0.758)
  steering.rotation.x = -0.36
  box(steering, rim, 0, 0, 0, 0.361, 0.042, 0.024)
  box(steering, vinyl, 0, -0.08, 0, 0.046, 0.16, 0.03)
  box(steering, shadow, 0, 0, 0.015, 0.122, 0.084, 0.032)
  label(steering, '▲', 0, 0, 0.033, 0.052, 0.041, '#101419', '#ffbd44')
  const needles = []
  box(dash, shadow, -0.37, 0.806, -0.886, 0.449, 0.163, 0.125)
  for (const sign of [-1, 1]) {
    const x = -0.37 + sign * 0.103
    const dial = document.createElement('canvas')
    dial.width = dial.height = 256
    const ctx = dial.getContext('2d')
    ctx.translate(128, 128)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 22px sans-serif'
    ctx.strokeStyle = '#626769'
    ctx.lineWidth = 7
    ctx.beginPath()
    ctx.arc(0, 0, 122, 0, 2 * pi)
    ctx.stroke()
    for (let i = 0; i <= 32; i++) {
      const a = -2.3 + (i / 32) * 4.6
      ctx.fillStyle = sign === 1 && i > 23 ? '#ff643d' : '#e5e9d8'
      ctx.save()
      ctx.rotate(a)
      ctx.fillRect(-2, -114, 4, i % 4 ? 7 : 15)
      ctx.restore()
      if (i % 4 === 0)
        ctx.fillText(String(i * (sign === 1 ? 0.25 : 5)), Math.sin(a) * 82, -Math.cos(a) * 82)
    }
    ctx.fillStyle = '#ffcb73'
    ctx.fillText(sign === 1 ? '×1000' : 'km/h', 0, 66)
    const texture = new T.CanvasTexture(dial)
    texture.colorSpace = T.SRGBColorSpace
    mesh(
      dash,
      new T.PlaneGeometry(0.151, 0.151),
      new T.MeshBasicMaterial({ map: texture, transparent: true }),
      x,
      0.808,
      -0.82
    )
    const needle = group(dash, x, 0.808, -0.817)
    box(needle, lamp(0xff7143), 0, 0.027, 0, 0.004, 0.064, 0.002)
    needles.push(needle)
  }
  return (p) => {
    steering.rotation.z = -p.steer * 2.8
    needles[0].rotation.z = 2.3 - 4.6 * clamp((Math.abs(p.speed) * 3.6) / 160)
    needles[1].rotation.z = 2.3 - 4.6 * clamp(p.rpm / 8000)
  }
}
/** Build one shared vehicle design for display, driving and remote players. */
export function car(scene, suv = false, remote = false, compound = 0, appearance) {
  const style = styleFor(appearance, suv)
  const rim = mat([0x919394, 0x272d34, 0xd18c45][style.wheels], 0.37, 0.45)
  const g = group(scene),
    body = group(g),
    paint = new T.MeshPhysicalMaterial({
      color: style.paint,
      metalness: [0.39, 0.09, 0.58][style.finish],
      roughness: 0.27,
      clearcoat: [0.65, 0, 0.39][style.finish],
      clearcoatRoughness: 0.22,
    })
  const glass = mat(0x223342, 0.19, 0.28),
    tireMat = rubber.clone(),
    dirt = mat(0x523e2f),
    tail = lamp(0xff3516)
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      float ridge=.17+.083*sin(14.*ray.x)+.055*cos(29.*ray.x)+.02*sin(114.*ray.x);
      float sky=smoothstep(ridge-.05,ridge+.05,ray.y);
      outgoingLight+=mix(vec3(.016,.03,.044),vec3(.057,.092,.14),sky)*(.69+.27*ray.z);
      #include <opaque_fragment>`
    )
  }
  const rear = suv ? 1.83 : 1.55,
    top = suv ? 1.43 : 1.25
  // Cut the arches out of both sills. The center tunnel remains inside the steered tire envelope.
  const bottom = group(body)
  const panel = new T.Shape()
  panel.moveTo(-1.88, 0.0)
  for (const z of [-1.18, 1.18]) {
    panel.lineTo(z - 0.514, 0)
    panel.absarc(z, 0, 0.514, pi, 0, true)
  }
  panel.lineTo(1.86, 0)
  panel.lineTo(1.86, 0.535)
  panel.lineTo(1.798, 0.72)
  panel.lineTo(-1.82, 0.72)
  panel.lineTo(-1.9, 0.54)
  panel.closePath()
  const shell = new T.ExtrudeGeometry(panel, { depth: 0.415, bevelEnabled: false, curveSegments: 18 })
  box(bottom, paint, 0, 0.375, 0, 1.036, 0.685, 3.717)
  const fenders = mat(0x191d20),
    belly = mat(0x25292e, 0.59, 0.32)
  const head = lamp(0xfff1bf)
  const bumpers = [],
    rack = group(body)
  rack.visible = !!style.rack
  if (style.rack === 2) {
    for (const side of [-1, 1]) {
      box(rack, steel, side * 0.78, top + 0.42, 0.35, 0.046, 0.055, 1.72)
      for (const z of [-0.46, 0.35, 1.16])
        box(rack, steel, side * 0.78, top + 0.35, z, 0.046, 0.17, 0.046)
    }
  }
  if (style.bumper === 1) {
    for (const side of [-1, 1]) box(body, steel, side * 0.36, 0.42, -2.066, 0.082, 0.62, 0.094)
    for (const h of [0.36, 0.68]) box(body, steel, 0, h, -2.08, 1.81, 0.074, 0.08)
  }
  const auxiliary = lamp(0xffcd6a)
  if (style.lamps) {
    box(body, black, 0, top + 0.14, -0.61, 1.37, 0.16, 0.126)
    for (let i = -4; i <= 4; i++) box(body, auxiliary, i * 0.145, top + 0.15, -0.68, 0.119, 0.094, 0.032)
  }
  if (style.extra === 1) {
    tube(body, black, new V(-0.96, 0.44, -1.34), new V(-0.96, top + 0.23, -0.88), 0.076)
    box(body, black, -0.96, top + 0.23, -0.9, 0.18, 0.155, 0.25)
  } else if (style.extra === 2) {
    for (const side of [-1, 1]) {
      tube(body, steel, new V(side * 0.83, 0.67, 1.64), new V(side * 0.84, top + 0.73, 1.73), 0.016)
      box(body, amber, side * 0.84, top + 0.6, 1.92, 0.018, 0.23, 0.4)
    }
  }
  for (const sign of [-1, 1]) {
    mesh(bottom, shell, paint, sign > 0 ? 0.936 : -0.521, 0, 0).rotation.y = -pi / 2
    box(bottom, belly, 0.4 * sign, -0.04, 0, 0.1, 0.132, 3.38)
    box(bottom, black, 0.915 * sign, 0.112, 0, 0.092, 0.146, 1.25)
    for (const z of [-1.18, 1.18]) {
      const arch = mesh(
        bottom,
        new T.TorusGeometry(0.527, 0.029, 8, 40, pi),
        fenders,
        sign * 0.948,
        0,
        z
      )
      arch.rotation.y = pi / 2
      cylinder(bottom, belly, sign * 0.502, 0.123, z, 0.261, 0.022)
      cylinder(bottom, alloy, sign * 0.642, 0, z, 0.037, 0.39)
      mesh(bottom, new T.CylinderGeometry(0.048, 0.048, 0.37, 8), red, sign * 0.557, 0.226, z)
    }
  }
  box(bottom, belly, 0, -0.056, 0, 0.81, 0.132, 3.42)
  const lining = loft(body, black, [
    [0.68, 0.9, -1.27, 1.84],
    [top, 0.779, -0.715, rear],
  ])
  const windows = loft(body, glass, [
    [0.741, 0.9, -1.24, 1.839],
    [top - 0.044, 0.804, -0.768, rear + 0.045],
  ])
  loft(body, paint, [
    [top - 0.03, 0.81, -0.77, rear + 0.04],
    [top + 0.052, 0.77, -0.7, rear],
  ])

  for (const sign of [-1, 1]) {
    const x = sign * 0.91
    box(body, black, x, 0.435, 0, 0.075, 0.086, 1.34)
    box(body, paint, 0.85 * sign, (top + 0.68) / 2, 0.29, 0.085, top - 0.62, 0.13).rotation.z =
      sign * 0.18
    tube(body, paint, new V(0.85 * sign, 0.68, 1.76), new V(0.755 * sign, top, rear - 0.025), 0.092)
    tube(body, paint, new V(0.856 * sign, 0.68, -1.195), new V(0.743 * sign, top, -0.686), 0.06)
    box(body, black, sign * 0.948, 0.569, 0.12, 0.034, 0.048, 0.215)
    box(body, black, sign * 1.01, 0.807, -0.96, 0.28, 0.134, 0.172)
    box(body, alloy, sign * 1.04, 0.81, -0.867, 0.192, 0.094, 0.012)
    bumpers.push(box(body, style.bumper === 2 ? paint : black, 0, 0.17, sign * 1.902, 1.95, 0.22, 0.248))
    box(body, steel, 0, 0.2, sign * 2.03, 1.55, 0.058, 0.018)
    box(body, black, sign * 0.634, 0.531, 1.892, 0.501, 0.239, 0.045)
    box(body, tail, sign * 0.58, 0.549, 1.922, 0.32, 0.151, 0.02)
    box(body, lamp(0xffa338), sign * 0.79, 0.553, 1.923, 0.074, 0.15, 0.02)
    box(body, white, sign * 0.58, 0.482, 1.934, 0.19, 0.021, 0.01)
    box(body, head, sign * 0.622, 0.5, -1.962, 0.481, 0.21, 0.085)
    box(body, red, sign * 0.66, 0.011, 1.934, 0.095, 0.135, 0.091)
    box(body, black, sign * 0.826, -0.109, 1.715, 0.28, 0.244, 0.034)
    for (let j = 0; j < 6; j++) {
      box(body, alloy, sign * (0.44 + j * 0.073), 0.503, -2.008, 0.008, 0.18, 0.012)
      box(body, red, sign * (0.442 + j * 0.057), 0.55, 1.938, 0.009, 0.139, 0.009)
    }
    for (const z of [-0.34, 0.99]) {
      box(rack, black, sign * 0.65, top + 0.138, z, 0.08, 0.19, 0.115)
      box(rack, steel, 0, top + 0.21, z, 1.72, 0.062, 0.07)
    }
    box(rack, black, sign * 0.764, top + 0.29, 0.35, 0.048, 0.068, 1.72)
    box(rack, black, 0, top + 0.29, 0.35 + sign * 0.84, 1.57, 0.068, 0.054)
  }
  for (let j = -3; j <= 3; j++) box(rack, steel, j * 0.22, top + 0.199, 0.35, 0.034, 0.038, 1.72)
  box(body, black, 0, 0.514, 1.892, 0.786, 0.222, 0.036)
  label(body, 'SK   •   047', 0, 0.52, 1.916, 0.52, 0.14, '#efece0', '#14191e')
  box(body, black, 0, 0.51, -1.97, 0.776, 0.229, 0.05)
  for (let i = 0; i < 4; i++) box(body, alloy, 0, 0.44 + i * 0.046, -2, 0.75, 0.01, 0.01)
  tube(body, alloy, new V(-0.58, -0.026, 1.69), new V(-0.58, -0.026, 2.087), 0.065)
  tube(body, black, new V(-0.692, top + 0.1, 1.17), new V(-0.723, top + 0.906, 1.563), 0.011)
  tube(body, black, new V(-0.39, 0.757, 1.843), new V(0.502, 0.867, 1.79), 0.019)
  for (let i = 0; i < 4; i++)
    box(
      body,
      black,
      0,
      0.809 + 0.099 * i,
      1.819 - (0.099 * i * (1.84 - rear)) / (top - 0.68),
      1.378,
      0.009,
      0.012
    )
  const cargoKeys = ['spare', 'can', 'kit', 'strap', 'jack', 'aid']
  const items = [0, 1, 2, 3, 4, 5].map((i) => equipment(body, i))
  items[0].position.set(-0.31, top + 0.364, 0.45)
  items[1].position.set(0.451, top + 0.466, 0.948)
  items[2].position.set(0.419, top + 0.357, 0.255)
  items[3].position.set(-0.33, top + 0.58, 0.46)
  items[4].position.set(-0.38, top + 0.23, -0.216)
  items[5].position.set(0.37, top + 0.35, -0.286)
  const tires = wheels.map(([x, z]) => {
    const mount = group(g, x, 0, -z),
      wheel = group(mount)
    tire(wheel, tireMat, true, compound, rim)
    return { mount, wheel }
  })
  const dashboard = group(g)
  dashboard.visible = false
  let updateDashboard
  const flecks = new T.InstancedMesh(new T.DodecahedronGeometry(1), dirt, 420),
    rng = random(61),
    dummy = new T.Object3D()
  for (let i = 0; i < 420; i++) {
    const a = rng(),
      h = rng() * 0.51
    dummy.position.set(
      a < 0.68 ? (a < 0.34 ? -0.954 : 0.954) : rng() * 1.8 - 0.9,
      h,
      a < 0.68 ? rng() * 3.52 - 1.76 : 1.924
    )
    dummy.scale.setScalar(0.012 + rng() * 0.037)
    dummy.updateMatrix()
    flecks.setMatrixAt(i, dummy.matrix)
  }
  body.add(flecks)
  flecks.count = 0
  const powder = box(body, white, 0, top + 0.057, 0.413, 1.5, 0.04, 2.09)
  const lights = []
  if (!remote)
    for (const x of [-0.63, 0.63]) {
      const light = new T.SpotLight(0xffe6b6, 49, 28, 0.54, 0.78, 1.44)
      body.add(light, light.target)
      light.position.set(x, 0.55, -2.05)
      light.target.position.set(x, -0.86, -14)
      lights.push(light)
    }
  // The driver takes the same pair of spotlights into a borrowed car.
  function transferLights(target) {
    for (const light of lights) {
      target.body.add(light, light.target)
      target.lights.push(light)
    }
    lights.length = 0
  }
  const shadeCanvas = document.createElement('canvas')
  shadeCanvas.width = shadeCanvas.height = 128
  const ctx = shadeCanvas.getContext('2d'),
    gradient = ctx.createRadialGradient(64, 64, 16, 64, 64, 64)
  gradient.addColorStop(0, '#0009')
  gradient.addColorStop(1, '#0000')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const shade = mesh(
    g,
    new T.PlaneGeometry(3.4, 6),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(shadeCanvas),
      transparent: true,
      depthWrite: false,
    }),
    0,
    -0.3,
    0
  )
  shade.rotation.x = -pi / 2
  shade.castShadow = false
  const hoodSnow = box(body, white, 0, 0.725, -1.535, 1.67, 0.022, 0.49)
  // Distant vehicles keep the paint, silhouette and wheels, without the cockpit and running gear.
  const distant = group(g)
  distant.visible = false
  box(distant, paint, 0, 0.37, 0, 1.87, 0.69, 3.8)
  box(distant, glass, 0, (top + 0.72) * 0.5, 0.35, 1.65, top - 0.72, 2.4)
  box(distant, paint, 0, top, 0.35, 1.64, 0.08, 2.35)
  for (const z of [-1.18, 1.18]) cylinder(distant, tireMat, 0, 0, z, 0.35, 2.01, 10)
  const scrapes = []
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1,
      end = i < 2 ? -1 : 1,
      damage = group(body, side * 0.938, 0.585, end * 1.35)
    for (let j = 0; j < 3; j++) {
      box(damage, steel, 0, j * 0.025, 0, 0.01, 0.009, 0.46 - j * 0.075).rotation.x = 0.07 - j * 0.06
    }
    scrapes.push(damage)
  }
  function update(p, dt, inside, braking, air = { rain: 0 }, far = false) {
    g.position.set(p.x, p.y, -p.s)
    g.rotation.set(p.pitch, -p.yaw, p.roll, 'YXZ')
    if (far !== distant.visible) {
      distant.visible = far
      body.visible = !far
      for (const { mount } of tires) mount.visible = !far
      dashboard.visible = shade.visible = false
    }
    if (far) return
    scrapes.forEach((o, i) => {
      o.visible = p.dent[i] > 0.02
      o.scale.z = Math.sqrt(p.dent[i])
    })

    const wet = air.rain + p.water * 0.4
    paint.roughness = clamp([0.32, 0.88, 0.21][style.finish] - 0.14 * wet + 0.25 * p.mud, 0.08, 1)
    glass.roughness = 0.19 - 0.06 * wet + 0.13 * p.snow
    belly.color.set(0x25292e).lerp(dirt.color, p.mud)
    fenders.color.set(0x191d20).lerp(dirt.color, p.mud * 0.93)
    auxiliary.color.set(p.lights && p.lamps > 15 ? (style.lamps === 2 ? 0xffa41b : 0xecffff) : 0x434748)
    head.color.set(p.lights && p.lamps > 15 ? 0xfff1bf : 0x60615b)
    for (const light of lights) light.intensity = p.lights && p.lamps > 15 ? (49 * p.lamps) / 100 : 0
    hoodSnow.visible = p.snow > 0.13
    hoodSnow.scale.y = 0.035 * p.snow
    bumpers.forEach((o, j) => {
      const a = p.dent[2 * j],
        b = p.dent[2 * j + 1]
      o.position.z = (j ? 1 : -1) * (1.902 - 0.069 * (a + b))
      o.rotation.y = (a - b) * 0.085
    })

    lining.visible = windows.visible = !inside
    dashboard.visible = inside
    if (inside) {
      updateDashboard ??= cockpit(dashboard)
      updateDashboard(p)
    }
    bottom.visible = !inside
    shade.visible = p.ground
    tail.color.set(braking ? 0xff8673 : 0xff2813)
    tires.forEach(({ mount, wheel }, i) => {
      const q = p.contacts[i]
      if (q)
        mount.position.y = clamp(
          q.h +
            0.36 -
            p.y +
            (i < 2 ? p.shock * 0.085 : 0) -
            Math.sin(p.pitch) * wheels[i][1] -
            Math.sin(p.roll) * wheels[i][0],
          -0.147,
          0.094
        )
      mount.rotation.y = i < 2 ? -p.steer : 0
      mount.scale.y = p.tires[i] <= 0 ? 0.59 : 1 - 0.027 * (q?.load || 1)
      wheel.rotation.x -=
        (dt *
          (p.speed * (braking && i >= 2 ? 1 - p.skid : 1) + Math.sign(p.gear) * p.wheelSlip[i] * 11)) /
        0.36
    })
    let cargo = false
    for (let i = 0; i < items.length; i++) {
      items[i].visible = !!p[cargoKeys[i]]
      if (items[i].visible) cargo = true
    }
    rack.visible = !!style.rack || cargo
    flecks.count = Math.floor(420 * p.mud)
    tireMat.color.set(0x121417).lerp(dirt.color, p.mud)
    powder.visible = p.snow > 0.05
    powder.scale.x = p.snow * 1.5
    paint.color
      .set(style.paint)
      .lerp(dirt.color, p.mud * 0.35)
      .lerp(white.color, p.snow * 0.37)
  }
  batchBoxes(body, [...bumpers, powder, hoodSnow])
  batchBoxes(bottom)
  batchBoxes(rack)
  function dispose() {
    g.removeFromParent()
    const shared = [black, rubber, alloy, steel, white, red, amber]
    g.traverse((o) => {
      if (o.isInstancedMesh) o.dispose()
      if (!o.isMesh) return
      if (o.geometry.type !== 'BoxGeometry' || (o.isInstancedMesh && !o.userData.sharedBox))
        o.geometry.dispose()
      if (!shared.includes(o.material)) {
        o.material.map?.dispose()
        o.material.dispose()
      }
    })
  }
  return { g, body, transferLights, update, lights, items, tires, bottom, style, rack, paint, dispose }
}

export function camp(scene, route, world) {
  const wood = mat(0x70412a),
    roof = mat(0x303a41),
    snow = mat(route.map === 0 ? 0xe6edf2 : 0x64514a),
    glow = lamp(0xffca79)
  const timber = document.createElement('canvas')
  timber.width = 512
  timber.height = 64
  const ctx = timber.getContext('2d'),
    rng = random(112)
  ctx.fillStyle = '#ddcaba'
  ctx.fillRect(0, 0, 512, 64)
  for (let i = 0; i < 620; i++) {
    ctx.fillStyle = rng() > 0.5 ? '#fff2' : '#1a0e001c'
    ctx.fillRect(rng() * 512, rng() * 64, rng() * 202, 1 + rng())
  }
  wood.map = new T.CanvasTexture(timber)
  const cabin = group(scene, -8.7, -0.102, -5.7)
  cabin.rotation.y = 0.35
  box(cabin, wood, 0, 1.54, 0, 6.6, 3.21, 5.17)
  for (let i = 0; i < 16; i++) box(cabin, wood, 0, i * 0.2, 0, 6.78, 0.175, 5.28)
  for (const sign of [-1, 1]) {
    box(cabin, roof, sign * 1.81, 3.72, 0, 4.21, 0.215, 6.57).rotation.z = -sign * 0.435
    box(cabin, snow, sign * 1.81, 3.868, 0, 4.26, 0.158, 6.588).rotation.z = -sign * 0.435
    box(cabin, black, sign * 1.98, 1.62, 2.67, 1.49, 1.29, 0.1)
    for (const j of [-1, 1])
      for (const k of [-1, 1])
        box(cabin, glow, sign * 1.98 + j * 0.327, 1.62 + k * 0.282, 2.746, 0.591, 0.499, 0.02)
    box(cabin, wood, sign * 3.11, 1.474, 3.01, 0.18, 2.98, 0.18)
  }
  for (let i = 0; i < 8; i++) box(cabin, wood, 0, 3.19 + i * 0.18, 0, 6.15 - i * 0.81, 0.187, 5.14)
  box(cabin, roof, 0, 1.153, 2.661, 1.32, 2.37, 0.131)
  label(cabin, 'BASE CAMP', 0, 2.75, 2.77, 3.59, 0.48)
  for (const sign of [-1, 1]) {
    box(cabin, wood, sign * 0.714, 1.14, 2.788, 0.1, 2.31, 0.1)
    box(cabin, black, sign * 1.98, 0.91, 2.829, 1.69, 0.097, 0.34)
    box(cabin, snow, sign * 1.98, 0.981, 2.829, 1.72, 0.068, 0.37)
  }
  for (let i = 0; i < 3; i++) box(cabin, wood, 0, 0.136 + i * 0.091, 3.54 - i * 0.32, 1.87, 0.174, 0.35)
  box(cabin, steel, 0.438, 1.27, 2.785, 0.22, 0.059, 0.073)
  box(cabin, glow, 0, 1.768, 2.75, 0.71, 0.462, 0.035)
  box(cabin, black, 0, 1.768, 2.787, 0.048, 0.5, 0.029)
  box(cabin, steel, -1.73, 4.18, -0.97, 0.5, 2.28, 0.53)
  world.obstacles.push({ x: -8.7, s: 5.7, r: 3.71 })
  const lantern = new T.PointLight(0xffab56, 17, 8)
  scene.add(lantern)
  lantern.position.set(-7, 2.35, -1.31)
  const station = group(scene, 5.65, -0.12, -5.65)
  station.rotation.y = -0.32
  const supplies = []
  for (let i = 0; i < 6; i++) {
    const x = ((i % 3) - 1) * 1.13
    if (i < 3) box(station, wood, x, 0.414, 0, 1.06, 0.82, 0.86)
    else box(station, wood, x, 0.176, 1.55, 1.06, 0.39, 0.61)
    if (i < 3)
      for (const sign of [-1, 1]) box(station, steel, x + 0.401 * sign, 0.42, 0, 0.065, 0.86, 0.873)
    const o = equipment(station, i)
    o.position.set(x, [0.991, 1.075, 0.963, 0.44, 0.47, 0.54][i], i < 3 ? 0 : 1.55)
    supplies.push(o)
  }
  world.obstacles.push({ x: 5.65, s: 5.65, r: 1.37 })
  for (const x of [-1.86, 1.86]) box(station, wood, x, 1.32, -0.46, 0.128, 2.62, 0.128)
  label(station, '+   SUPPLIES', 0, 1.98, -0.348, 3.81, 0.68, '#edaa2d', '#1b2225')
  box(station, roof, 0, 1.98, -0.449, 3.87, 0.723, 0.177)
  for (const s of [17, 445, route.end - 140, route.end]) {
    const x = route.center(s) + (s === 17 ? -1 : 1) * (route.width(s) - 0.22),
      y = route.height(x, s)
    box(scene, wood, x, y + 1.285, -s, 0.142, 2.87, 0.152)
    box(scene, black, x, y + 2.19, -s, 2.55, 0.65, 0.14)
    label(
      scene,
      s === 17 ? 'SUMMIT  ↑' : s === route.end ? 'FINISH' : '!  NO ANCHORS',
      x,
      y + 2.19,
      -s + 0.081,
      2.49,
      0.579,
      '#263033',
      '#ffcb50'
    )
  }
  for (const s of [16, 36, 54, 74, route.end]) {
    const x = route.center(s) - route.width(s) - 0.52,
      y = route.height(x, s)
    box(scene, steel, x, y + 2.47, -s, 0.072, 5, 0.072)
    box(scene, amber, x + 0.643, y + 4.48, -s, 1.27, 0.777, 0.054)
    box(scene, black, x + 0.472, y + 4.48, -s, 0.22, 0.78, 0.057)
  }
  let previous
  for (const [x, s] of [
    [-5.3, 9],
    [-6.2, 24],
    [4.3, 40],
  ]) {
    const y = route.height(x, s)
    const head = new V(x, y + 5.9, -s)
    tube(scene, wood, new V(x, y - 0.22, -s), head, 0.117)
    box(scene, wood, x, y + 5.52, -s, 1.54, 0.12, 0.17)
    for (const side of [-1, 1]) {
      box(scene, steel, x + 0.58 * side, y + 5.69, -s, 0.12, 0.28, 0.12)
      if (previous) {
        const pts = []
        for (let i = 0; i <= 12; i++) {
          const point = previous.clone().lerp(head, i / 12)
          point.x += side * 0.58
          point.y -= 0.11 + 0.77 * Math.sin((i * pi) / 12)
          pts.push(point)
        }
        mesh(scene, new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, 0.018, 4), black)
      }
    }
    previous = head
    world.obstacles.push({ x, s, r: 0.12 })
  }
  const end = route.end,
    x = route.center(end),
    y = route.altitude(end)
  for (const side of [-1, 1]) box(scene, steel, x + side * 3.7, y + 2.37, -end, 0.18, 5, 0.18)
  box(scene, black, x, y + 4.42, -end, 7.66, 1.08, 0.24)
  label(scene, '▲    SUMMIT    ▲', x, y + 4.42, -end + 0.126, 7.62, 1, '#ffb62e', '#141b1d')
  batchBoxes(cabin)
  batchBoxes(station)
  return supplies
}
