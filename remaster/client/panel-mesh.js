// Coordinates are in metres, +Y up, -Z forward. All six dies share the belt,
// sill, wheel cut-outs and end sections, regardless of the chosen series.
import * as T from 'three'
import { DRIVE } from '../shared/config.js'
import { grade, slots } from '../shared/bodywork.js'
const { abs, sin, cos, sqrt, PI, exp, pow } = Math
const mix = (a, b, t) => a + (b - a) * t
const clamp = (t) => Math.max(0, Math.min(1, t))
const bell = (t) => exp(-t * t)
const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const sill = 0.35,
  split = 0.78,
  end = 1.96,
  axle = DRIVE.axle,
  cowl = -split,
  division = 0.104,
  sideSteps = 24
const belt = (z) => 1.145 + 0.024 * z - 0.072 * ease((-z - 0.84) / 1.12)
const width = (z) => 0.948 + 0.037 * bell((abs(z) - 1.38) / 0.43) - 0.036 * ease((abs(z) - 1.55) / 0.41)
const flank = (z, y) => {
  const t = clamp((y - sill) / (belt(z) - sill))
  return width(z) - 0.062 * pow(1 - t, 4) - 0.054 * pow(t, 7) + 0.009 * bell((t - 0.76) / 0.065)
}
const rail = (z) => flank(z, belt(z))
const camber = (u) => 0.037 * (1 - u * u)
const ink = 0x131a21,
  rubber = 0x22262b,
  steel = 0x525e67,
  alloy = 0xb3bfca,
  orange = 0xf05621
const materials = {
  paint: new T.MeshStandardMaterial({ side: T.DoubleSide }),
  trim: new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.58,
    metalness: 0.22,
    side: T.DoubleSide,
  }),
  chrome: new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.24,
    metalness: 0.8,
    side: T.DoubleSide,
  }),
  glass: new T.MeshStandardMaterial({
    transparent: true,
    opacity: 0.63,
    depthWrite: false,
    forceSinglePass: true,
    color: 0x263e50,
    metalness: 0.57,
    roughness: 0.105,
    envMapIntensity: 1.55,
    side: T.DoubleSide,
  }),
  lens: new T.MeshStandardMaterial({
    color: 0x182734,
    roughness: 0.14,
    metalness: 0.45,
    side: T.DoubleSide,
  }),
  lamp: new T.MeshStandardMaterial({
    color: 0xe9f7ff,
    emissive: 0xd9eeff,
    emissiveIntensity: 2,
    side: T.DoubleSide,
  }),
  tail: new T.MeshStandardMaterial({
    color: 0xe50b09,
    emissive: 0xff1006,
    emissiveIntensity: 1.45,
    side: T.DoubleSide,
  }),
}
const coated = 'paint',
  bright = 'lamp',
  red = 'tail',
  glass = 'glass'
// Collect indexed surfaces directly into one buffer per finish. A die is
// tessellated only on first use, then shared by previews and all players.
function sculpt() {
  const batches = new Map()
  function grid(finish, nu, nv, surface) {
    const key = typeof finish === 'string' ? finish : Array.isArray(finish) ? 'chrome' : 'trim'
    const tint = materials[key].vertexColors
      ? new T.Color(Array.isArray(finish) ? finish[0] : finish)
      : null
    if (!batches.has(key)) batches.set(key, { pos: [], indices: [], colors: [] })
    const { pos, indices, colors } = batches.get(key)
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const n = pos.length / 3,
          a = n - nu - 1
        pos.push(...surface(i / nu, j / nv))
        if (tint) colors.push(tint.r, tint.g, tint.b)
        if (i && j) indices.push(a - 1, a, n - 1, n - 1, a, n)
      }
  }
  function line(mat, r, points, steps = points.length * 2) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)))
    const { normals, binormals } = curve.computeFrenetFrames(steps, false)
    const centers = curve.getSpacedPoints(steps)
    grid(mat, steps, 6, (u, v) => {
      const i = Math.round(u * steps)
      return centers[i]
        .clone()
        .addScaledVector(normals[i], r * cos(v * 2 * PI))
        .addScaledVector(binormals[i], r * sin(v * 2 * PI))
        .toArray()
    })
  }
  function bead(mat, r, fn, n = 12) {
    line(
      mat,
      r,
      Array.from({ length: n + 1 }, (_, i) => fn(i / n)),
      n
    )
  }
  function oval(mat, [x, y, z], w, h, d) {
    grid(mat, 16, 8, (u, v) => [
      x + w * cos(2 * PI * u) * sin(PI * v),
      y - h * cos(PI * v),
      z + d * sin(2 * PI * u) * sin(PI * v),
    ])
  }
  // Rounded inset bounded by two profiled edges. Faces follow the host skin.
  function inset(mat, fn, x0, x1, y0, y1, r = 0, steps = 10) {
    grid(mat, steps, r ? 10 : 2, (u, v) => {
      const y = mix(y0, y1, 0.5 - 0.5 * cos(PI * v))
      const q = Math.max(0, r - Math.min(y - y0, y1 - y))
      const cut = r - sqrt(Math.max(0, r * r - q * q))
      return fn(mix(x0 + cut, x1 - cut, u), y)
    })
  }
  function finish(name) {
    const group = new T.Group()
    group.name = name
    for (const [key, { pos, indices, colors }] of batches) {
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      if (colors.length) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      geo.setIndex(indices)
      geo.computeVertexNormals()
      geo.computeBoundingSphere()
      const mesh = new T.Mesh(geo, materials[key])
      mesh.name = key
      mesh.castShadow = key === 'paint' || name === 'frame'
      mesh.receiveShadow = true
      group.add(mesh)
    }
    return group
  }
  return { grid, line, bead, oval, inset, finish }
}

function platform({ grid, line }) {
  // Radiused longitudinal rails, cross members and a recessed passenger floor.
  for (const d of [-1, 1]) {
    line(
      steel,
      0.075,
      [
        [d * 0.55, 0.505, -2.07],
        [d * 0.55, 0.555, -1.34],
        [d * 0.55, 0.446, 0],
        [d * 0.55, 0.555, 1.34],
        [d * 0.55, 0.505, 2.07],
      ],
      24
    )
    grid(rubber, 6, 12, (u, v) => [
      d * (0.66 + 0.19 * u),
      0.435 + 0.036 * u * u,
      0.02 + 1.53 * (v - 0.5),
    ])
    for (const sign of [-1, 1]) {
      grid([steel], 14, 5, (u, v) => [
        d * (0.55 + 0.095 * sin(u * PI)),
        0.49 + 0.12 * v,
        sign * (1.66 + 0.43 * u),
      ])
    }
  }
  for (const z of [-2.025, -1.24, -0.64, 0, 0.64, 1.24, 2.025])
    line(
      steel,
      0.062,
      [
        [-0.62, 0.5, z],
        [0.62, 0.5, z],
      ],
      2
    )
  grid(rubber, 10, 8, (u, v) => [1.4 * (u - 0.5), 0.44 + 0.03 * cos(2 * PI * u), 2.02 * (v - 0.5)])
}

function doors({ grid, bead, oval, inset }, tier, k, coupe) {
  for (const d of [-1, 1]) {
    function side(z, y, offset = 0) {
      const t = clamp((y - sill) / (belt(z) - sill)),
        a = (z + split) / (2 * split)
      const crease = 0.28 + 0.09 * k + 0.18 * a
      const contour = sin(PI * a) ** 2 * sin(PI * t) ** 2
      const sculpt =
        (tier === 1 ? -0.012 : tier === 2 ? 0.013 : -0.048) +
        0.022 * bell((t - crease) / 0.11) -
        0.012 * bell((t - 0.63) / 0.095)
      return [d * (flank(z, y) + contour * sculpt + offset), y, z]
    }
    grid(coated, 30, sideSteps, (u, v) => {
      const z = mix(-split, split, u)
      return side(z, mix(sill, belt(z), v))
    })
    grid(rubber, 18, 3, (u, v) => [
      d * mix(0.63, flank(mix(-split, split, u), sill), v),
      sill,
      mix(-split, split, u),
    ])
    for (const z of coupe ? [-split, split] : [-split, division, split])
      bead(ink, 0.0055, (t) => side(z, mix(sill + 0.015, belt(z), t), 0.002))
    const y = 0.98 + k * 0.018
    for (const z of coupe ? [0.47] : [-0.06, 0.61]) {
      oval(ink, side(z, y, 0.002), 0.013, 0.028, 0.105)
      oval(tier === 3 ? ink : [alloy], side(z, y, 0.018), 0.019, 0.016, 0.083)
    }
    const sk = (z, y) => side(z, y, 0.014 + 0.02 * bell((y - 0.4) / 0.05))
    inset(tier === 1 ? rubber : ink, sk, -split, split, 0.35, 0.42 + tier * 0.019 + k * 0.009, 0.019, 22)
    if (tier === 2) {
      bead([k === 2 ? alloy : steel], 0.041, (t) => [d * 1.013, 0.338, mix(-0.715, 0.715, t)])
      for (const z of [-0.54, 0.54]) bead(steel, 0.032, (t) => [d * (0.825 + t * 0.19), 0.34, z], 3)
      for (let j = 0; j < 4 + k; j++)
        bead(rubber, 0.014, (t) => side(-0.61 + j * 0.05, 0.48 + t * 0.129, 0.018), 4)
    } else if (tier === 3) {
      grid(ink, 18, 8, (u, v) => side(0.31 + u * 0.44, 0.47 + 0.17 * u + v * (0.05 + 0.12 * u), 0.009))
      bead([k % 2 ? steel : alloy], 0.011, (t) => side(0.29 + t * 0.46, 0.46 + 0.17 * t, 0.016))
      bead(k === 2 ? orange : [steel], 0.014, (t) => sk(mix(-0.76, 0.76, t), 0.375))
    } else {
      bead(k % 2 ? [alloy] : rubber, 0.013, (t) =>
        side(mix(-0.77, 0.77, t), 0.535 + 0.06 * k + 0.025 * t, 0.007)
      )
    }
  }
}

function wings({ grid, bead, oval }, tier, k) {
  const archHeight = tier === 1 ? 0.57 : 0.607
  for (const d of [-1, 1])
    for (const sign of [-1, 1]) {
      // The lip and wheel well share the exact opening curve of the outer skin.
      const arch = (t, r = 0) => [
        sign * (axle - (0.503 + r) * cos(PI * t)),
        sill + (archHeight + r) * sin(PI * t),
      ]
      const edge = (z, y, off = 0) => {
        const a = abs(z)
        const rad = Math.hypot((a - axle) / 0.503, (y - sill) / archHeight)
        const fade = ease(Math.min(a - split, end - a) / 0.1) * ease((belt(z) - y) / 0.174)
        const shoulder = [0.017, 0.069, 0.101][tier - 1] + k * 0.009
        const volume =
          fade *
          shoulder *
          (0.81 * bell((rad - 1.082) / (0.25 + 0.036 * k)) + 0.19 * bell((a - axle) / 0.5))
        return [d * (flank(z, y) + volume + off), y, z]
      }
      grid(coated, 42, sideSteps, (u, v) => {
        const [z, y] = arch(u)
        return edge(z, mix(y, belt(z), v))
      })
      for (const e of [-1, 1])
        grid(coated, 6, sideSteps, (u, v) => {
          const z = sign * (axle + e * mix(0.503, e < 0 ? axle - split : end - axle, u))
          return edge(z, mix(sill, belt(z), v))
        })
      bead(ink, 0.0035, (t) => edge(sign * end, mix(sill, belt(sign * end), t), 0.001), sideSteps)
      grid(ink, 42, 3, (u, v) => {
        const [z, y] = arch(u)
        return [mix(edge(z, y)[0], d * 0.605, v), y, z]
      })
      grid(0x0d1115, 42, 3, (u, v) => {
        const [z, y] = arch(u)
        return [d * 0.605, mix(sill - 0.019, y, v), z]
      })
      const lip = [0.021, 0.067, 0.048][tier - 1] + 0.004 * k
      grid(tier === 3 && k % 2 ? coated : rubber, 42, 6, (u, v) => {
        const [z, y] = arch(u, lip * v)
        return edge(z, y, 0.006 + 0.013 * sin(v * PI))
      })
      bead(tier === 2 ? [steel] : ink, 0.008, (t) => edge(...arch(t, lip), 0.009), 34)
      if (tier === 2)
        for (let i = 1; i <= 7 + k; i++)
          oval([alloy], edge(...arch(i / (8 + k), lip * 0.59), 0.022), 0.008, 0.014, 0.014)
      if (tier === 3 && sign < 0)
        for (let i = 0; i < 3 + k; i++)
          bead(ink, 0.013, (t) => edge(-1.28 + 0.058 * i - 0.044 * t, 0.967 + 0.087 * t, 0.009), 5)
    }
}
function bonnet({ grid, bead, inset }, tier, k) {
  const skin = (x, t, off = 0) => {
    const z = mix(-end, cowl, t)
    const crown = [0.016, 0.076, 0.112][tier - 1]
    const spine = bell(x / (0.4 + 0.045 * k))
    const fold = bell((abs(x) - (0.39 + 0.055 * k + 0.16 * t)) / 0.085)
    const height = sin(PI * t) ** 2 * (1 - x * x) * (crown * spine + (0.032 + tier * 0.013) * fold)
    return [x * rail(z), belt(z) + camber(x) + height + off, z]
  }
  grid(coated, 44, 26, (u, v) => skin(u * 2 - 1, v))
  for (const d of [-1, 1]) {
    bead(ink, 0.005, (t) => skin(d, t, 0.002))
    if (tier === 1) {
      bead(rubber, 0.009, (t) => skin(d * (0.42 + 0.2 * t), 0.91 + 0.012 * k, 0.005), 5)
      if (k > 0)
        for (let j = 0; j < k + 1; j++)
          bead(ink, 0.009, (t) => skin(d * (0.49 + t * 0.18), 0.69 + 0.043 * j, 0.004))
    } else {
      const n = k + 3
      for (let j = 0; j < n; j++) {
        const s = 0.26 + j * (0.43 / n)
        inset(ink, (x, t) => skin(d * x, t, 0.004), 0.46, 0.75 - 0.02 * k, s, s + 0.033, 0.009)
        bead([steel], 0.008, (t) => skin(d * (0.46 + t * (0.29 - 0.02 * k)), s + 0.033, 0.011))
      }
    }
  }
  if (tier === 2 || (tier === 3 && k % 2)) {
    const x0 = 0.19 + k * 0.028
    grid(coated, 22, 10, (u, v) => {
      const x = u * 2 - 1
      return skin(x * x0 * (1 - 0.23 * v), 0.27 + 0.54 * v, 0.084 * (1 - v * v) * Math.sqrt(1 - x * x))
    })
    grid(ink, 22, 3, (u, v) =>
      skin((u * 2 - 1) * x0, 0.27, 0.084 * sqrt(1 - (2 * u - 1) ** 2) * v + 0.001)
    )
  }
  bead(ink, 0.004, (t) => skin(t * 2 - 1, 0, 0.001), 22)
  bead(ink, 0.006, (t) => skin(t * 2 - 1, 1, 0.002), 22)
}

const heights = [1.611, 1.565, 1.664, 1.54, 1.89, 1.935, 1.985, 1.865, 1.613, 1.57, 1.688, 1.596]
function cabin({ grid, bead, line, oval, inset }, tier, k, coupe) {
  // The roof, windscreen and side glass are sampled from the same curved
  // cross-sections. Different rake and overhang leave the lower seam fixed.
  const i = (tier - 1) * 4 + k
  const peak = heights[i]
  const a = [-0.12, -0.06, -0.18, 0.012, -0.288, -0.32, -0.37, -0.26, 0.025, 0.104, -0.041, 0.066][i]
  const b = [1.421, 1.274, 1.538, 1.14, 1.595, 1.654, 1.72, 1.463, 0.875, 0.713, 1.04, 0.814][i]
  const rake = tier === 2 ? 0.143 : tier === 3 ? 0.222 : 0.18
  function section(z) {
    const t = clamp(Math.min((z - cowl) / (a - cowl), (end - z) / (end - b)))
    const rise = t + 0.074 * sin(t * PI) - 0.033 * bell((t - 0.97) / 0.07) * t
    const u = clamp((z - a) / (b - a))
    const y = mix(belt(z), peak + 0.037 * sin(PI * u), rise)
    return { y, w: mix(rail(z), 0.893 - rake + 0.023 * sin(PI * u), rise), rise }
  }
  const top = (u, z, off = 0) => {
    const { w, y } = section(z)
    return [u * w, y + camber(u) + off, z]
  }
  const side = (d, z, t, off = 0) => {
    const { w, y, rise } = section(z)
    return [d * (mix(rail(z), w, t) + 0.024 * sin(PI * t) * rise + off), mix(belt(z), y, t), z]
  }
  // Build openings, seals and glazing on adjacent strips. There is no painted
  // surface behind the glass, so removing the glazing leaves real apertures.
  function windowPanel(sample, margin, steps, bezel) {
    const plane = (u, v) => sample(mix(margin(v), 1 - margin(v), u), v)
    grid(glass, 16, steps, plane)
    for (const d of [0, 1]) {
      grid(coated, 4, steps, (u, v) => sample(mix(d, d ? 1 - margin(v) : margin(v), u), v))
      bead(ink, bezel, (t) => plane(d, t), steps)
      bead(ink, bezel, (t) => plane(t, d), 16)
    }
  }
  grid(coated, 28, 20, (u, v) => top(u * 2 - 1, mix(a, b, v)))
  for (const [z0, z1] of [
    [cowl, a],
    [b, end],
  ]) {
    const sheet = (u, z) => top(u * 2 - 1, z)
    const pad = Math.min(0.037, (z1 - z0) * 0.087)
    grid(coated, 28, 3, (u, v) => sheet(u, z0 + pad * v))
    grid(coated, 28, 3, (u, v) => sheet(u, z1 - pad * v))
    windowPanel(
      (u, v) => sheet(u, mix(z0 + pad, z1 - pad, v)),
      (v) => 0.043 + 0.018 * pow(2 * v - 1, 12),
      24,
      0.012
    )
  }
  // The door glass is inset inside shaped pillars. A single cut line is
  // shared with the centre seam on the matching four-door skins.
  const pillar = coupe ? 0.563 : division
  bead(ink, 0.004, (t) => top(t * 2 - 1, end, 0.001), 22)
  const rearEnd = end - (tier === 3 ? 0.356 : 0.194)
  for (const d of [-1, 1]) {
    for (const [z0, z1, mat] of [
      [cowl, cowl + 0.122, coated],
      [pillar - 0.043, pillar + 0.043, ink],
      [rearEnd, end, coated],
    ]) {
      grid(mat, 10, 8, (u, v) => side(d, mix(z0, z1, u), v))
    }
    for (const [left, right] of [
      [cowl + 0.122, pillar - 0.043],
      [pillar + 0.043, rearEnd],
    ]) {
      const margin = (v) => {
        const z = mix(left, right, v)
        return Math.min(
          0.421,
          (0.029 + 0.011 * pow(2 * v - 1, 10)) / Math.max(0.025, section(z).y - belt(z))
        )
      }
      windowPanel((u, v) => side(d, mix(left, right, v), u), margin, 34, 0.011)
    }
    bead(
      tier === 3 ? ink : [alloy],
      0.011,
      (t) => side(d, mix(cowl + 0.086, end - 0.149, t), 0.028, 0.013),
      26
    )
    bead(ink, 0.013, (t) => top(d * 0.979, mix(a, b, t), 0.004), 20)
    const z = -0.557,
      y = belt(z) + 0.089
    line(rubber, 0.03, [
      [d * 0.87, y - 0.055, z],
      [d * 1.039, y, z],
    ])
    oval(ink, [d * 1.053, y + 0.031, z], 0.143, 0.069, 0.083)
    oval(coated, [d * 1.053, y + 0.041, z - 0.021], 0.145, 0.066, 0.077)
    oval([alloy], [d * 1.054, y + 0.032, z + 0.064], 0.103, 0.045, 0.013)
    if (tier === 2 || (tier === 1 && k === 2)) {
      const path = (t) =>
        top(d * 0.808, mix(a + 0.03, b - 0.035, t), 0.016 + 0.069 * pow(sin(PI * t), 0.45))
      bead(k % 2 ? [alloy] : ink, 0.025, path, 23)
      for (const f of [0.11, 0.89])
        line(ink, 0.03, [top(d * 0.808, mix(a + 0.03, b - 0.035, f)), path(f)])
    }
  }
  if (tier === 2) {
    for (let n = -2; n <= 2; n++)
      bead(coated, 0.014, (t) => top(0.21 * n, mix(a + 0.15, b - 0.1, t), 0.003), 18)
    if (k === 1 || k === 2)
      for (const z of [a + 0.367, b - 0.367])
        bead([steel], 0.022, (t) => top(0.816 * (2 * t - 1), z, 0.079))
  } else if (k % 2 || tier === 3) {
    inset(ink, (x, z) => top(x, z, 0.009), -0.726, 0.726, a + 0.073, b - 0.089, 0.076, 26)
    inset('lens', (x, z) => top(x, z, 0.014), -0.696, 0.696, a + 0.098, b - 0.114, 0.06, 26)
  }
  for (const d of [-1, 1])
    bead(ink, 0.011, (t) => top(d * mix(0.061, 0.78, t), cowl + 0.064 + t * 0.063, 0.032), 10)
  // Dashboard, wheel, rear shelf and two adjustable head restraints are
  // visible through the tinted windows. The shelf follows the lower rail.
  grid(ink, 14, 24, (u, v) => {
    const z = mix(cowl, end, v)
    return [(u * 2 - 1) * rail(z), belt(z) - 0.016 - 0.41 * (1 - (2 * u - 1) ** 8) * sin(PI * v), z]
  })
  oval(ink, [0, 1.069, -0.505], 0.83, 0.116, 0.247)
  oval(rubber, [-0.397, 1.16, -0.424], 0.208, 0.066, 0.148)
  line(ink, 0.031, [
    [-0.389, 1.142, -0.465],
    [-0.389, 1.18, -0.218],
  ])
  for (const a of [0, PI, PI * 1.5])
    line(ink, 0.013, [
      [-0.389, 1.18, -0.218],
      [-0.389 + 0.155 * cos(a), 1.18 + 0.14 * sin(a), -0.218 - 0.052 * sin(a)],
    ])
  // One upholstered rear bench with a raked back and supported head rests.
  grid(rubber, 22, 18, (u, v) => {
    const theta = v * 2 * PI
    return [
      (u - 0.5) * 1.501,
      0.99 + 0.224 * sin(theta),
      1.095 + 0.072 * cos(theta) + 0.058 * sin(theta),
    ]
  })
  bead(
    ink,
    0.018,
    (t) => [
      -0.389 + 0.155 * cos(2 * PI * t),
      1.18 + 0.14 * sin(2 * PI * t),
      -0.218 - 0.052 * sin(2 * PI * t),
    ],
    30
  )
  oval(ink, [-0.389, 1.18, -0.218], 0.075, 0.051, 0.056)
  for (const d of [-1, 1]) {
    const x = d * 0.407,
      h = Math.min(peak - 0.142, 1.498)
    grid(ink, 22, 16, (u, v) => {
      const theta = u * PI * 2
      const width = 0.249 - 0.036 * v + 0.035 * bell((v - 0.76) / 0.13)
      const lip = 1 - 0.31 * pow(abs(2 * v - 1), 10)
      return [
        x + cos(theta) * width * lip,
        0.83 + (h - 0.915) * v,
        0.134 + 0.129 * v + 0.098 * sin(theta) * lip,
      ]
    })
    oval(ink, [x, 0.865, -0.021], 0.25, 0.074, 0.285)
    oval(rubber, [x, h - 0.126, 0.243], 0.179, 0.074, 0.093)
    for (const s of [-1, 1]) {
      line([steel], 0.008, [
        [x + s * 0.065, h - 0.14, 0.251],
        [x + s * 0.065, h, 0.264],
      ])
      oval(tier === 3 ? 0x5c3126 : rubber, [x + s * 0.186, h - 0.245, 0.177], 0.061, 0.153, 0.074)
    }
    oval(rubber, [x, h, 0.261], 0.143, 0.105, 0.067)
    oval(ink, [x, 1.252, 1.157], 0.15, 0.097, 0.083)
    if (tier === 3) {
      line([steel], 0.023, [
        [d * 0.708, 1.025, 1.387],
        [d * 0.523, peak - 0.082, 0.491],
        [-d * 0.58, 1.071, 0.491],
      ])
    }
  }
  // A low hatch lip grows out of the roof. Only the sport version has
  // a separate airfoil and uprights anchored to the solid rear surround.
  if (tier !== 3) {
    grid(coated, 24, 12, (u, v) => {
      const x = u * 2 - 1,
        q = v * 2 * PI
      const root = top(x, b)
      const reach = 0.062 + 0.012 * k
      return [
        root[0] * 1.025,
        root[1] + 0.006 + 0.026 * sin(q) + 0.011 * cos(q) - 0.012 * x * x,
        b + reach * (0.45 + cos(q)) + 0.02 * x * x,
      ]
    })
    bead(
      red,
      0.011,
      (t) => top((t - 0.5) * 0.81, b, 0.03).map((value, index) => (index === 2 ? value + 0.078 : value)),
      12
    )
    return
  }
  const rootZ = 1.94,
    lipZ = 1.88,
    span = 0.945
  const y = section(1.757).y + 0.209 + k * 0.022
  for (const d of [-1, 1]) {
    const origin = top(d * 0.62, rootZ, 0.004)
    oval(ink, origin, 0.062, 0.025, 0.048)
    line(ink, 0.029, [origin, [d * span * 0.61, y, lipZ]])
  }
  grid(ink, 22, 12, (u, v) => {
    const x = 2 * u - 1,
      angle = 2 * PI * v
    return [
      span * x,
      y + 0.023 * x * x + 0.019 * sin(angle) + 0.016 * cos(angle),
      lipZ + 0.107 * cos(angle) + 0.034 * x * x,
    ]
  })
  for (const d of [-1, 1]) oval(coated, [span * d, y + 0.021, lipZ + 0.033], 0.014, 0.078, 0.152)
  bead(red, 0.011, (t) => top((t - 0.5) * 0.81, b + 0.053, 0.035), 12)
}
function bumper(mesh, tier, k, sign) {
  const { grid, inset, bead, oval, line } = mesh
  const rear = sign > 0,
    z = sign * end
  // A rounded return blends the fascia into both wings. Keep the centre
  // receiver and the rear plate / award land on a flat mounting surface.
  const roll = (u) => sqrt(Math.max(0, 1 - clamp((abs(u) - 0.76) / 0.24) ** 2))
  function lip(u, v) {
    const y = mix(sill, belt(z), v)
    const corner = roll(u)
    const tuck = 0.045 * (1 - v) ** 6 + 0.016 * v ** 9
    const shoulder = ease((abs(u) - 0.43) / 0.28)
    const cut = (0.015 + 0.01 * tier) * bell((v - 0.41) / 0.13) * shoulder
    const waist = 0.19 + k * 0.039 + abs(u) * (0.093 - 0.044 * k)
    const fold =
      shoulder *
      ((0.012 + 0.006 * k) * bell((v - waist) / 0.076) - 0.014 * bell((v - waist - 0.13) / 0.095))
    const nose = rear ? 0 : 0.032 * bell((v - 0.737) / 0.176) * (1 - shoulder) * (0.31 * k + 0.16 * tier)
    return [
      flank(z, y) * u,
      y + camber(u) * v,
      sign * (end + (0.186 - tuck - cut + fold + nose) * corner),
    ]
  }
  grid(coated, 48, sideSteps, (u, v) => lip(sin((u - 0.5) * PI), v))
  for (const v of [0, 1])
    grid(v ? coated : rubber, 48, 5, (u, t) => {
      const p = lip(sin((u - 0.5) * PI), v)
      p[2] = mix(z, p[2], t)
      p[1] += 0.008 * sin(PI * t) * sin(PI * u)
      return p
    })
  // Front grilles, light lenses and cladding follow the return even on the corners.
  const face = (x, y, off = 0) => {
    const t = x / flank(z, y)
    const v = (y - sill) / (belt(z) - sill + camber(t))
    return [x, y, lip(t, v)[2] + sign * off]
  }
  const pad = (mat, x, y, w, h, r, off) =>
    inset(
      mat,
      (u, v) => face(u, v, off),
      x - w / 2,
      x + w / 2,
      y - h / 2,
      y + h / 2,
      r,
      Math.max(8, Math.ceil(w * 28))
    )
  const bar = (mat, r, x0, x1, y, off, tilt = 0) =>
    bead(mat, r, (t) => face(mix(x0, x1, t), y + tilt * t, off), 14)
  // Recessed common winch plate, four countersunk fasteners.
  pad(ink, 0, 0.574, 0.79, 0.263, 0.036, 0.009)
  pad([steel], 0, 0.575, 0.75, 0.218, 0.019, 0.012)
  for (const d of [-1, 1])
    for (const dy of [-0.075, 0.075])
      oval([alloy], [d * 0.328, 0.575 + dy, sign * 2.159], 0.012, 0.012, 0.007)
  const n = 3 + k
  if (rear) {
    // Full-width badge plinth and separate licence pocket above the drum.
    pad(ink, 0, 0.997, 1.465, 0.182, 0.024, 0.016)
    bar([steel], 0.008, -0.705, 0.705, 0.908, 0.021)
    pad(rubber, 0, 0.798, 0.589, 0.165, 0.016, 0.018)
    pad([steel], 0, 0.798, 0.523, 0.117, 0.012, 0.022)
    for (const d of [-1, 1]) {
      const x = d * (0.773 + k * 0.012)
      pad(ink, x, 0.93, 0.144, 0.358, 0.043, 0.019)
      if (k === 0 || k === 2) {
        for (const y of [0.84, 0.935, 1.03]) oval(red, face(x, y, 0.031), 0.055, 0.04, 0.027)
      } else {
        for (let i = 0; i < k + 1; i++)
          bead(red, 0.012, (t) => face(x + d * (i - k / 2) * 0.026, 0.79 + 0.269 * t, 0.034), 8)
      }
      bar(bright, 0.008, d * 0.736, d * 0.81, 0.774, 0.025)
      bar(red, 0.014, d * 0.48, d * 0.705, 0.701, 0.026, k * 0.009)
      if (tier === 3) {
        for (let j = 0; j < (k % 2 ? 2 : 1); j++) {
          const loc = d * (0.617 + j * 0.116)
          oval([alloy], face(loc, 0.454, 0.058), 0.067, 0.056, 0.055)
          oval(ink, face(loc, 0.454, 0.093), 0.056, 0.044, 0.035)
        }
      } else {
        for (let j = 0; j < n; j++)
          bar(rubber, 0.012, d * 0.473, d * (0.792 - j * 0.014), 0.519 + 0.028 * j, 0.029)
      }
    }
    if (tier === 3) bar(red, 0.012, -0.74, 0.74, 1.123, 0.013)
    else bar(k % 2 ? [alloy] : ink, 0.012, -0.69, 0.69, 1.126, 0.013)
  } else {
    const w = [0.875, 1.038, 1.085][tier - 1] - 0.061 * k
    const h = tier === 1 ? 0.193 : 0.257
    const y = 0.867,
      radius = k % 2 ? 0.086 : 0.028
    pad(k === 2 ? [alloy] : rubber, 0, y, w + 0.043, h + 0.035, radius, 0.009)
    pad(ink, 0, y, w, h, radius, 0.016)
    if (k === 1 || k === 2) {
      const teeth = tier === 2 ? 7 : 13
      for (let i = 1; i <= teeth; i++) {
        const x = w * (i / (teeth + 1) - 0.5)
        bead(
          k === 2 ? [steel] : [alloy],
          k === 1 ? 0.011 : 0.018,
          (t) => face(x + (k === 2 ? 0.016 : 0) * sin(PI * t), y + h * (t - 0.5) * 0.8, 0.028),
          6
        )
      }
    } else {
      for (let j = 0; j < n; j++)
        bar(
          [k === 0 ? steel : alloy],
          0.008,
          -w * 0.43,
          w * 0.43,
          y + h * (j / (n - 1) - 0.5) * 0.74,
          0.026
        )
    }
    for (const d of [-1, 1]) {
      const cx = d * 0.697
      if (tier === 2 && k % 2 === 0) {
        oval(ink, face(cx, 0.865, 0.029), 0.146, 0.146, 0.067)
        oval([alloy], face(cx, 0.865, 0.057), 0.129, 0.129, 0.054)
        oval(ink, face(cx, 0.865, 0.083), 0.116, 0.116, 0.039)
        bead(
          bright,
          0.014,
          (t) => face(cx + 0.099 * cos(t * PI * 2), 0.865 + 0.099 * sin(t * PI * 2), 0.117),
          32
        )
        bar(bright, 0.018, cx - 0.095, cx + 0.095, 0.869, 0.126)
      } else {
        const headWidth = 1.695 - w
        const rise = tier === 3 ? 0.066 : k * 0.012
        const lens = (u, v, o) =>
          face(
            d * (w * 0.5 + 0.041 + u * (headWidth / 2 - 0.032)),
            0.813 + rise * u + v * (0.126 - 0.031 * u),
            o
          )
        grid(ink, 16, 6, (u, v) => lens(u, v, 0.026))
        grid('lens', 16, 6, (u, v) => lens(u, 0.075 + 0.85 * v, 0.034))
        for (let j = 0; j < (k === 1 ? 2 : 1); j++)
          bead(bright, 0.012, (t) => lens(0.045 + 0.91 * t, 0.82 - j * 0.53, 0.045), 16)
        if (k === 0 || k === 3)
          for (let j = 0; j < 2 + (k === 3 ? 1 : 0); j++)
            oval(bright, lens(0.25 + j * 0.219, 0.417, 0.049), 0.024, 0.026, 0.016)
        if (k === 2 || tier === 3)
          bead(bright, 0.012, (t) => lens(0.045 + 0.2 * t, 0.83 - 0.72 * t, 0.046), 6)
      }
      pad(ink, d * 0.623, 0.585, 0.385, 0.193, 0.041, 0.013)
      for (let i = 0; i < k + 2; i++)
        bar([steel], 0.009, d * 0.48, d * 0.739, 0.524 + i * (0.118 / (k + 1)), 0.021)
      bar(orange, 0.013, d * 0.746, d * 0.827, 0.741, 0.026, 0.01)
    }
  }
  // Sill, undertray, recovery guard and competition vanes.
  pad(rubber, 0, 0.403, 1.67, 0.106, 0.039, 0.028)
  if (tier === 1) {
    bar(k % 2 ? [alloy] : steel, 0.012, -0.755, 0.755, 0.397 + 0.013 * k, 0.041)
  } else if (tier === 2) {
    line(
      [k === 2 ? alloy : steel],
      0.041,
      [
        [-0.84, 0.501, sign * 2.115],
        [-0.751, 0.412, sign * 2.183],
        [0, 0.392, sign * 2.185],
        [0.751, 0.412, sign * 2.183],
        [0.84, 0.501, sign * 2.115],
      ],
      24
    )
    for (const d of [-1, 1])
      for (let i = 0; i < 2 + k; i++)
        oval([alloy], face(d * (0.199 + 0.093 * i), 0.43, 0.037), 0.011, 0.011, 0.009)
  } else {
    bar(ink, 0.031, -0.806, 0.806, 0.368, 0.065)
    for (const d of [-1, 1]) {
      for (let i = 0; i < 3 + k; i++) {
        const x = d * (0.16 + 0.098 * i)
        line(
          ink,
          0.014,
          [
            [x, 0.344, sign * 2.224],
            [x, 0.414, sign * 2.197],
            [x, 0.449, sign * 2.158],
          ],
          6
        )
      }
      bar(k % 2 ? orange : [alloy], 0.009, d * 0.48, d * 0.78, 0.369, 0.095, 0.013)
    }
  }
}
function brace({ line }) {
  for (const d of [-1, 1]) {
    line(steel, 0.045, [
      [d * 0.59, 0.51, -1.84],
      [d * 0.63, 0.735, -0.75],
      [d * 0.63, 0.74, 1.52],
      [d * 0.58, 0.49, 1.95],
    ])
    line(
      [alloy],
      0.029,
      [
        [d * 0.59, 0.69, -0.61],
        [-d * 0.59, 0.69, 0.83],
      ],
      2
    )
  }
}
// The old 4x4 accessory included a rack at a fixed height. The transfer
// case and differential here mount to the frame, independent of the roof.
function transferCase({ oval, line, bead, grid }) {
  oval(steel, [0, 0.414, 0.016], 0.24, 0.103, 0.288)
  line([steel], 0.056, [
    [0, 0.448, -axle],
    [0, 0.41, 0],
    [0, 0.448, axle],
  ])
  for (const d of [-1, 1]) {
    const z = d * axle
    oval(ink, [0, 0.445, z], 0.17, 0.155, 0.16)
    line(steel, 0.04, [
      [-0.753, 0.446, z],
      [0.753, 0.446, z],
    ])
    for (let i = -2; i <= 2; i++)
      bead([alloy], 0.008, (t) => [i * 0.052, 0.417 - 0.107 * sin(PI * t), z + 0.21 * (t - 0.5)])
    line([steel], 0.023, [
      [d * 0.372, 0.36, -1.66],
      [d * 0.413, 0.328, -0.712],
      [d * 0.352, 0.363, 0.921],
    ])
  }
  grid([steel], 12, 14, (u, v) => [
    0.82 * (u - 0.5),
    0.309 + 0.064 * (2 * v - 1) ** 6 + 0.041 * (2 * u - 1) ** 4,
    -0.926 + 1.37 * v,
  ])
}
const dies = {
  awd: transferCase,
  frame: platform,
  body: brace,
  front: (m, t, k) => bumper(m, t, k, -1),
  bonnet,
  wings,
  doors,
  cabin,
  rear: (m, t, k) => bumper(m, t, k, 1),
}
const templates = new Map()
export function bodyMesh(slot, id, doorId = id) {
  // Only the cabin needs two possible window patterns for each roof.
  const layout = slot === 'cabin' ? doorId : id
  const coupe = grade(layout) === 3 || layout % 4 === 0
  const key = slot + id + (slot === 'cabin' && coupe ? '-coupe' : '')
  if (!templates.has(key)) {
    const mesh = sculpt()
    dies[slot](mesh, grade(id), (id - 1) % 4, coupe)
    templates.set(key, mesh.finish(slot))
  }
  return templates.get(key).clone()
}

export function assembleBody(donor, shell) {
  const car = new T.Group()
  car.add(bodyMesh('frame', 1), bodyMesh('body', 1), bodyMesh('awd', 1))
  car.add(donor.getObjectByName('suspension').clone(), donor.getObjectByName('tow').clone())
  for (const key of ['engine', 'hood', 'tank']) {
    const component = new T.Group()
    component.name = key
    car.add(component)
  }
  const glazing = new T.Group()
  glazing.name = 'glass'
  const lamps = new T.Group()
  lamps.name = 'lights'
  for (const slot of slots) {
    if (!shell[slot]) continue
    const panel = bodyMesh(slot, shell[slot], shell.doors)
    car.add(panel)
    for (const mesh of [...panel.children]) {
      if (mesh.name === 'glass' && slot === 'cabin') glazing.add(mesh)
      if (mesh.name === 'lamp' || mesh.name === 'tail') lamps.add(mesh)
    }
  }
  car.add(glazing, lamps)
  if (shell.cabin)
    car.userData.roof = heights[shell.cabin - 1] + (grade(shell.cabin) === 2 ? 0.071 : 0.084)
  return car
}
