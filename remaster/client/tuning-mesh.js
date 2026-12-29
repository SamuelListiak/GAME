import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DRIVE } from '../shared/config.js'
import { wheelStyles } from '../shared/tuning.js'

const { PI, sin, cos } = Math,
  turn = PI * 2
const black = 0x14191c,
  carbon = 0x252932,
  steel = 0x616d77,
  alloy = 0xc6cdd1,
  brass = 0xc79546,
  red = 0xc73623
const accent = [0, 0x596878, 0xcc4425, 0xc99343]
const finishes = [
  new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.68, roughness: 0.27 }),
  new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.72 }),
  new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.44 }),
  new T.MeshStandardMaterial({ vertexColors: true, emissive: 0xe9f8ff, emissiveIntensity: 1.75 }),
]
const collection = new Map()
// Each geometry is built once. Merge all pieces of the same finish so even
// the tread blocks, fasteners and spokes cost just one draw per finish.
function model(name, build) {
  if (!collection.has(name)) {
    const group = new T.Group()
    group.name = name
    const bins = finishes.map(() => [])
    function add(geo, color, center = [0, 0, 0], rotation = [0, 0, 0], finish = 0) {
      geo.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)))
      geo.translate(...center)
      geo.deleteAttribute('uv')
      const n = geo.attributes.position.count
      if (!geo.index) geo.setIndex(Array.from({ length: n }, (_, i) => i))
      const rgb = new T.Color(color),
        colors = new Float32Array(n * 3)
      for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
      geo.setAttribute('color', new T.BufferAttribute(colors, 3))
      bins[finish].push(geo)
    }
    function block(color, pos, x, y, z, finish = 0, rotation) {
      add(new T.BoxGeometry(x, y, z), color, pos, rotation, finish)
    }
    function cover(color, pos, w, h, d, r, finish = 0) {
      const s = new T.Shape(),
        x = w / 2,
        y = d / 2
      s.moveTo(-x + r, -y)
      s.lineTo(x - r, -y)
      s.quadraticCurveTo(x, -y, x, -y + r)
      s.lineTo(x, y - r)
      s.quadraticCurveTo(x, y, x - r, y)
      s.lineTo(-x + r, y)
      s.quadraticCurveTo(-x, y, -x, y - r)
      s.lineTo(-x, -y + r)
      s.quadraticCurveTo(-x, -y, -x + r, -y)
      const bevel = Math.min(h * 0.22, r * 0.38)
      const g = new T.ExtrudeGeometry(s, {
        depth: h,
        bevelSegments: 2,
        steps: 1,
        bevelSize: bevel,
        bevelThickness: bevel,
        curveSegments: 3,
      })
      add(g.translate(0, 0, -h / 2), color, pos, [-PI / 2, 0, 0], finish)
    }
    function pipe(color, points, r, finish = 0, steps = 14) {
      const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
      add(new T.TubeGeometry(curve, steps, r, 8, false), color, undefined, undefined, finish)
    }
    function cyl(color, pos, r, len, axis = 'y', sides = 20, finish = 0) {
      const rot = axis === 'x' ? [0, 0, -PI / 2] : axis === 'z' ? [PI / 2, 0, 0] : undefined
      add(new T.CylinderGeometry(r, r, len, sides), color, pos, rot, finish)
    }
    build({ add, block, cover, pipe, cyl })
    bins.forEach((items, i) => {
      if (!items.length) return
      const geometry = mergeGeometries(items)
      geometry.computeBoundingSphere()
      const mesh = new T.Mesh(geometry, finishes[i])
      mesh.receiveShadow = true
      group.add(mesh)
    })
    collection.set(name, group)
  }
  return collection.get(name).clone()
}

function tread(tier) {
  return model('tire-' + tier, ({ add, block }) => {
    const crown = [0, 0.996, 0.969, 0.945][tier]
    const width = [0, 0.303, 0.326, 0.348][tier]
    const profile = [
      [0.59, 0.29],
      [0.63, width],
      [0.72, width + 0.025],
      [0.84, width + 0.024],
      [crown - 0.049, width - 0.006],
      [crown, width - 0.057],
    ]
    const section = [...profile]
    if (tier === 1)
      for (const x of [0.153, 0, -0.153])
        section.push(
          [crown, x + 0.017],
          [crown - 0.038, x + 0.014],
          [crown - 0.038, x - 0.014],
          [crown, x - 0.017]
        )
    section.push(
      ...profile
        .slice()
        .reverse()
        .map(([r, x]) => [r, -x]),
      profile[0]
    )
    add(
      new T.LatheGeometry(
        section.reverse().map(([r, x]) => new T.Vector2(r, x)),
        64
      ),
      0x212329,
      undefined,
      [0, 0, -PI / 2],
      1
    )
    for (const x of [width + 0.025, -width - 0.025])
      for (const r of [0.69, 0.82])
        add(new T.TorusGeometry(r, 0.008, 5, 56), 0x33363a, [x, 0, 0], [0, PI / 2, 0], 1)
    const n = [0, 56, 40, 32][tier]
    for (let i = 0; i < n; i++)
      for (const d of [-1, 1]) {
        const a = (turn * (i + (d === -1 ? 0.38 : 0))) / n
        const h = 1 - crown
        block(
          0x282b30,
          [d * 0.235, (1 - h * 0.55) * cos(a), (1 - h * 0.55) * sin(a)],
          0.155,
          h + 0.008,
          4.35 / n,
          1,
          [a, d * 0.24, 0]
        )
        if (tier > 1) {
          const b = a + 0.048
          block(
            0x25272a,
            [d * 0.077, (1 - h * 0.56) * cos(b), (1 - h * 0.56) * sin(b)],
            0.155,
            h + 0.01,
            3.8 / n,
            1,
            [b, -d * 0.37, 0]
          )
        }
      }
  })
}
function rimModel(index) {
  const [, n, type, sweep, color, edge] = wheelStyles[index]
  return model('rim-' + index, ({ add, block, cyl }) => {
    const ring = (x, r, t, c) => add(new T.TorusGeometry(r, t, 8, 56), c, [x, 0, 0], [0, PI / 2, 0])
    // Recessed rotor, hub, coloured caliper and machined outer bead.
    cyl(black, [0.123, 0, 0], 0.614, 0.23, 'x', 56, 2)
    cyl(steel, [0.236, 0, 0], 0.492, 0.024, 'x', 48)
    ring(0.25, 0.462, 0.009, alloy)
    ring(0.25, 0.312, 0.013, carbon)
    block(index % 2 ? red : brass, [0.258, 0.035, 0.375], 0.049, 0.323, 0.119, 2)
    ring(0.302, 0.613, 0.036, edge)
    ring(0.324, 0.562, 0.015, color)
    ring(0.319, 0.636, 0.009, alloy)
    cyl(color, [0.28, 0, 0], 0.185, 0.146, 'x', 28)
    cyl(edge, [0.357, 0, 0], 0.118, 0.022, 'x', 28)
    cyl(black, [0.37, 0, 0], 0.088, 0.014, 'x', 28)
    cyl(edge, [0.38, 0, 0], 0.049, 0.012, 'x', 6)
    for (let j = 0; j < 5; j++) {
      const a = (turn * j) / 5
      cyl(alloy, [0.363, 0.144 * cos(a), 0.144 * sin(a)], 0.022, 0.032, 'x', 6)
    }
    function spoke(a, r0, r1, delta, w1, w2) {
      const path = new T.Shape()
      const point = (r, w, f) => [
        -r * sin(delta * f) + w * cos(delta * f),
        r * cos(delta * f) + w * sin(delta * f),
      ]
      for (let i = 0; i <= 5; i++) {
        const f = i / 5,
          v = point(r0 + (r1 - r0) * f, w1 + (w2 - w1) * f, f)
        if (!i) path.moveTo(...v)
        else path.lineTo(...v)
      }
      for (let i = 5; i >= 0; i--) {
        const f = i / 5
        path.lineTo(...point(r0 + (r1 - r0) * f, -w1 + (w1 - w2) * f, f))
      }
      path.closePath()
      const piece = new T.ExtrudeGeometry(path, {
        depth: 0.047,
        bevelThickness: 0.007,
        bevelSize: 0.006,
        bevelSegments: 1,
      })
      piece
        .rotateY(PI / 2)
        .translate(0.281, 0, 0)
        .rotateX(a)
      add(piece, color)
    }
    for (let j = 0; j < n; j++) {
      const a = (turn * j) / n
      if (type === 'split' || type === 'fork') {
        const split = type === 'split' ? 0.14 : 0.328
        if (split > 0.2) spoke(a, 0.14, split + 0.026, sweep * 0.42, 0.054, 0.041)
        for (const d of [-1, 1])
          spoke(
            a + (split > 0.2 ? sweep * 0.42 : d * 0.052),
            split,
            0.6,
            (split > 0.2 ? 0.58 : 1) * sweep + d * (split > 0.2 ? 0.11 : 0.052),
            0.024,
            0.018
          )
      } else
        spoke(
          a,
          0.115,
          0.61,
          sweep,
          type === 'thin' ? 0.014 : 0.047,
          type === 'bead' ? 0.105 : type === 'thin' ? 0.016 : 0.068
        )
    }
    if (type === 'bead') {
      ring(0.336, 0.587, 0.041, edge)
      for (let j = 0; j < 18; j++) {
        const a = (turn * j) / 18
        cyl(alloy, [0.374, 0.589 * cos(a), 0.589 * sin(a)], 0.018, 0.016, 'x', 6)
      }
    }
  })
}
export function tunedWheel(tier, index, radius) {
  const wheel = tread(tier)
  wheel.add(rimModel(index))
  wheel.scale.setScalar(radius)
  return wheel
}

function powerUnit(level) {
  return model('motor-' + level, ({ cover, cyl, pipe, block }) => {
    const paint = accent[level],
      rows = level === 1 ? 1 : 2,
      n = level === 3 ? 5 : level === 2 ? 3 : 4
    cover(black, [0, 0.661, -1.365], 0.774, 0.345, 0.693, 0.076, 2)
    cover(steel, [0, 0.831, -1.365], 0.793, 0.09, 0.69, 0.038)
    for (let j = 0; j < rows; j++) {
      const d = rows === 1 ? 0 : j === 0 ? -1 : 1,
        x = 0.249 * d
      cover(paint, [x, 0.966, -1.356], rows === 1 ? 0.405 : 0.219, 0.129, 0.591, 0.035)
      cover(carbon, [x, 1.036, -1.358], rows === 1 ? 0.265 : 0.128, 0.018, 0.492, 0.014, 2)
      for (let i = 0; i < n; i++) {
        const z = -1.574 + (i * 0.43) / (n - 1)
        block(alloy, [x, 1.05, z], rows === 1 ? 0.19 : 0.096, 0.012, 0.014)
        const s = d || 1
        pipe(
          alloy,
          [
            [x + s * 0.094, 0.952, z],
            [x + s * 0.19, 0.98, z],
            [x + s * 0.25, 0.904, z],
            [x + s * 0.262, 0.715, z + 0.05],
          ],
          0.034
        )
        for (const side of [-1, 1])
          cyl(alloy, [x + side * (rows === 1 ? 0.166 : 0.091), 1.032, z], 0.011, 0.019, 'y', 6)
      }
    }
    if (rows === 2) {
      cover(steel, [0, 0.963, -1.365], 0.184, 0.195, 0.576, 0.068)
      for (let i = 0; i < n; i++)
        pipe(
          alloy,
          [
            [-0.128, 0.942, -1.594 + (i * 0.45) / (n - 1)],
            [0, 1.068, -1.594 + (i * 0.45) / (n - 1)],
            [0.128, 0.942, -1.594 + (i * 0.45) / (n - 1)],
          ],
          0.027
        )
    }
    for (const d of level === 3 ? [-1, 1] : [-1]) {
      pipe(
        carbon,
        [
          [d * 0.122, 0.947, -1.62],
          [d * 0.186, 0.942, -1.763],
          [d * 0.459, 0.952, -1.757],
          [d * 0.546, 0.913, -1.544],
        ],
        0.052,
        1
      )
      for (const x of [0.235, 0.424]) cyl(alloy, [d * x, 0.949, -1.761], 0.056, 0.022, 'x')
      if (level > 1) {
        cyl(steel, [d * 0.543, 0.955, -1.565], 0.113, 0.134, 'y')
        cyl(alloy, [d * 0.543, 1.022, -1.565], 0.084, 0.018, 'y')
        cyl(black, [d * 0.543, 1.034, -1.565], 0.059, 0.013, 'y')
        for (let i = 0; i < 8; i++) {
          const a = (i * PI) / 4
          block(
            steel,
            [d * 0.543 + 0.028 * cos(a), 1.043, -1.565 + 0.028 * sin(a)],
            0.047,
            0.008,
            0.01,
            0,
            [0, -a + 0.3, 0]
          )
        }
      }
    }
    cover(black, [0.591, 0.869, -1.032], 0.281, 0.185, 0.274, 0.021, 1)
    block(red, [0.671, 0.974, -1.119], 0.067, 0.03, 0.047)
    cyl(brass, [-0.62, 0.955, -1.075], 0.091, 0.119, 'y')
    cyl(black, [-0.62, 1.021, -1.075], 0.082, 0.031, 'y')
    for (const d of [-1, 1]) {
      cover(carbon, [d * 0.742, 0.953, -1.36], 0.122, 0.086, 0.937, 0.04, 2)
      cyl(steel, [d * 0.725, 1.009, -1.347], 0.091, 0.042)
      cyl(black, [d * 0.725, 1.032, -1.347], 0.048, 0.024)
    }
    pipe(
      steel,
      [
        [0, 0.542, -1.38],
        [0.271, 0.404, -0.425],
        [0.289, 0.388, 1.289],
        [0.487, 0.411, 1.96],
      ],
      0.038
    )
  })
}
function cooling(level) {
  return model('radiator-' + level, ({ block, pipe, cyl, add }) => {
    block(black, [0, 0.825, -1.853], 1.091, 0.371, 0.086, 2)
    for (let j = 0; j < 14; j++) block(steel, [0, 0.671 + j * 0.024, -1.899], 1.03, 0.01, 0.012)
    for (const x of level === 1 ? [0] : [-0.298, 0.298]) {
      const z = -1.787
      add(new T.TorusGeometry(0.142, 0.017, 6, 24), steel, [x, 0.824, z])
      cyl(carbon, [x, 0.824, z], 0.042, 0.024, 'z')
      for (let j = 0; j < 7; j++) {
        const a = (j * turn) / 7
        block(carbon, [x + 0.084 * cos(a), 0.824 + 0.084 * sin(a), z], 0.101, 0.039, 0.014, 1, [
          0,
          0,
          a + 0.27,
        ])
      }
    }
    block(accent[level], [0, 1.016, -1.858], 1.1, 0.035, 0.116)
    if (level > 1)
      for (const d of [-1, 1]) {
        pipe(
          level === 3 ? brass : alloy,
          [
            [d * 0.508, 0.989, -1.851],
            [d * 0.641, 0.996, -1.783],
            [d * 0.665, 0.961, -1.58],
            [d * 0.504, 0.86, -1.487],
          ],
          0.039
        )
      }
    if (level === 3)
      for (let i = -8; i <= 8; i++) block(steel, [i * 0.058, 1.039, -1.856], 0.029, 0.012, 0.1)
  })
}
function coilovers(level) {
  return model('springs-' + level, ({ pipe, cyl }) => {
    const h = 0.375 + 0.044 * (level - 1)
    for (const s of [-1, 1])
      for (const d of [-1, 1]) {
        const x = s * 0.682,
          z = d * DRIVE.axle
        cyl(steel, [x, 0.459 + h / 2, z], 0.034, h)
        for (const y of [0.465, 0.459 + h]) cyl(alloy, [x, y, z], 0.104, 0.036)
        const points = Array.from({ length: 61 }, (_, i) => {
          const f = i / 60,
            a = turn * f * (5 + level)
          return [x + 0.075 * cos(a), 0.472 + (h - 0.024) * f, z + 0.075 * sin(a)]
        })
        pipe([0, steel, red, brass][level], points, 0.014, 0, 72)
        if (level > 1) cyl(accent[level], [x - s * 0.104, 0.49 + h / 2, z], 0.047, h * 0.86)
      }
  })
}
function reinforcement(level) {
  return model('protection-' + level, ({ pipe, cover, block }) => {
    for (const d of [-1, 1]) {
      pipe(
        accent[level],
        [
          [d * 0.622, 0.541, -1.52],
          [d * 0.641, 0.48, -0.77],
          [-d * 0.64, 0.48, 0.76],
          [-d * 0.622, 0.54, 1.52],
        ],
        0.044
      )
      if (level > 1)
        pipe(
          steel,
          [
            [d * 0.48, 0.402, -1.844],
            [d * 0.8, 0.341, -0.68],
            [d * 0.8, 0.341, 0.68],
            [d * 0.48, 0.402, 1.844],
          ],
          0.038
        )
    }
    if (level === 3) {
      cover(steel, [0, 0.289, -0.183], 1.11, 0.034, 1.63, 0.163)
      for (let i = -3; i <= 3; i++) block(black, [i * 0.12, 0.304, -0.18], 0.049, 0.011, 1.316)
    }
  })
}
function driveCouplings() {
  return model('couplings', ({ cyl, cover, block }) => {
    // The shafts, differential housings and skid plate are on the common jig.
    // Add the transfer case lid and the output flanges in a single batch.
    cover(brass, [0, 0.506, 0.016], 0.291, 0.056, 0.35, 0.065)
    for (let j = -2; j <= 2; j++) block(steel, [j * 0.042, 0.541, 0.016], 0.017, 0.012, 0.247)
    for (const d of [-1, 1]) {
      const z = d * DRIVE.axle
      cyl(alloy, [0, 0.428, d * 0.736], 0.057, 0.881, 'z')
      for (const distance of [0.304, 1.174]) {
        cyl(steel, [0, 0.432, d * distance], 0.088, 0.084, 'z')
        cyl(brass, [0, 0.432, d * distance], 0.092, 0.04, 'z')
      }
      cyl(brass, [0, 0.444, z + d * 0.098], 0.136, 0.079, 'z', 12)
      for (const side of [-1, 1]) {
        cyl(alloy, [side * 0.43, 0.446, z], 0.042, 0.531, 'x')
        for (const x of [0.224, 0.601])
          for (let i = 0; i < 4; i++)
            cyl(black, [side * (x + (i - 1.5) * 0.031), 0.446, z], 0.084 - 0.006 * i, 0.027, 'x', 14)
      }
    }
  })
}
function reservoir(level) {
  return model('cell-' + level, ({ cover, block, cyl }) => {
    const w = 0.642 + 0.166 * level,
      z = 1.27
    cover(level === 3 ? steel : carbon, [0, 0.691, z], w, 0.291, 0.622, 0.073, 2)
    for (const s of [-1, 1]) block(accent[level], [s * w * 0.302, 0.693, z], 0.079, 0.324, 0.634)
    cyl(alloy, [0.125, 0.866, z], 0.091, 0.04)
    cyl(accent[level], [0.125, 0.896, z], 0.065, 0.022, 'y', 10)
  })
}
function drivingLights(level) {
  return model('driving-lights-' + level, ({ block, cyl }) => {
    for (const d of [-1, 1]) {
      cyl(black, [d * 0.573, 0.593, -2.163], 0.081, 0.066, 'z')
      cyl(0xdfefff, [d * 0.573, 0.593, -2.201], 0.062, 0.018, 'z', 20, 3)
    }
    if (level === 3) {
      block(black, [0, 0.786, -2.201], 0.735, 0.081, 0.065, 1)
      for (let i = -7; i <= 7; i++) block(0xffffff, [i * 0.046, 0.786, -2.237], 0.032, 0.049, 0.016, 3)
    }
  })
}
const tint = new Map()
export function installHardware(car, parts) {
  const put = (name, shape) => car.getObjectByName(name).add(shape)
  if (parts.engine) put('engine', powerUnit(parts.engine))
  if (parts.hood) put('hood', cooling(parts.hood))
  if (parts.suspension) put('suspension', coilovers(parts.suspension))
  if (parts.body) put('body', reinforcement(parts.body))
  if (parts.awd) put('awd', driveCouplings())
  if (parts.tank) put('tank', reservoir(parts.tank))
  if (parts.lights > 1 && car.getObjectByName('front')) put('lights', drivingLights(parts.lights))
  if (parts.glass > 1)
    car.getObjectByName('glass').traverse((o) => {
      if (!o.isMesh) return
      if (!tint.has(parts.glass)) {
        const mat = o.material.clone()
        mat.color.setHex(parts.glass === 2 ? 0x204250 : 0x172b38)
        mat.opacity = parts.glass === 2 ? 0.71 : 0.8
        tint.set(parts.glass, mat)
      }
      o.material = tint.get(parts.glass)
    })
}
