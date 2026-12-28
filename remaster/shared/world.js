// The server and renderer address the same continuous metre grid. +X east, -Z north.
import { WORLD as W } from './config.js'
const { abs, sin, cos, floor, PI, hypot, max, min } = Math
const smooth = (a, b, x) => {
  const f = max(0, min(1, (x - a) / (b - a)))
  return f * f * (3 - 2 * f)
}
export const lots = [0, 18, -18, 36, -36, 54, -54, 72].map((x) => ({ x, z: 32 }))
export const pumps = [
  { x: 0, z: -38 },
  { x: 66, z: -38 },
]
const rot = (s, c, u, v) => ({ x: s * v + c * u, z: -c * v + s * u })
// Cache the surveyed road at one metre intervals. Collision queries and rendering
// interpolate the same tables, including the straight and gently rising decks.
function survey(id, length, rise, bend, turns) {
  const u = new Float64Array(length + 1),
    y = new Float64Array(length + 1)
  const spans = W.spans[id] || []
  let segment = 1
  for (let i = 0; i <= length; i++) {
    const t = i / length
    if (id < 4) {
      u[i] = bend * sin(PI * t) * sin(turns * PI * t)
      y[i] = rise * (t - 0.024 * sin(4 * PI * t))
      continue
    }
    while (i > bend[segment][0]) segment++
    const [v0, u0] = bend[segment - 1],
      [v1, u1] = bend[segment]
    u[i] = u0 + (u1 - u0) * (0.5 - 0.5 * cos((PI * (i - v0)) / (v1 - v0)))
    if (!i) continue
    let incline = 1 + (0.21 + 0.025 * (id % 3)) * sin(t * PI * (id % 2 ? 6 : 8) + id)
    const ramp = W.ramps[id]
    if (ramp) {
      const blend = 1 - smooth(24, 56, abs(i - ramp[0]))
      incline += blend * (((ramp[1] * length) / rise) * 1.1 - incline)
    }
    if (id === 8) incline -= 1.12 * smooth(0.28, 0.39, t) * (1 - smooth(0.46, 0.51, t))
    if (id === 12) incline = 1 + 0.09 * sin(t * 16)
    for (const [a, b] of spans) {
      const blend = smooth(a - 11, a, i) * (1 - smooth(b, b + 11, i))
      incline = incline * (1 - blend) + 0.17 * blend
    }
    y[i] = y[i - 1] + incline
  }
  if (id >= 4) {
    const scale = rise / y[length]
    for (let i = 0; i <= length; i++) y[i] *= scale
  }
  const sample = (values, v) => {
    const i = floor(v)
    return i === length ? values[length] : values[i] + (values[i + 1] - values[i]) * (v - i)
  }
  return { offset: (t) => sample(u, t * length), elevation: (t) => sample(y, t * length) }
}
export const mountains = W.peaks.map(([name, width, rise, duration, bend, turns], index) => {
  const angle = (index * PI) / 6,
    s = sin(angle),
    c = cos(angle),
    id = index + 1
  const { offset, elevation } = survey(id, duration, rise, bend, turns)
  const steps = Math.ceil(duration / (id <= 3 ? 12 : W.surveyStep))
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    return rot(s, c, offset(t), W.routeRadius + t * duration)
  })
  const bridges = (W.spans[id] || []).map(([start, end, width, depth], index) => {
    const u = offset(start / duration)
    const planks = Array.from({ length: end - start }, (_, i) => ({
      id: id + ':' + index + ':' + i,
      fragile: id === 12 && i > 4 && i < end - start - 4 && i % W.fragileEvery < W.fragileCount,
    }))
    return { start, end, width, depth, u, planks }
  })
  return { id, name, width, rise, duration, s, c, offset, elevation, path, bridges, ...path[0] }
})
export const forbiddenZones = mountains.map((m) => ({
  ...m.path[floor(m.path.length * 0.69)],
  r: W.noHook,
}))
export const forbidden = (x, z) =>
  forbiddenZones.some((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < a.r * a.r)
export const huts = mountains.map((m) => rot(m.s, m.c, 15, W.routeRadius - 28))
/** Stable [0,1) value per world feature. */
export function noise(i, j, k = 0) {
  let n = Math.imul(i, 1234567) ^ Math.imul(j, 876831) ^ Math.imul(k, 100183)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
const nearest = (x, z) => mountains[(Math.round((Math.atan2(x, -z) * 6) / PI) + 12) % 12]
const roadDist = (x, z, r, m) => {
  const a = abs(x),
    b = abs(z)
  if (max(a, b) < 135) return min(abs(a - Math.round(a / 60) * 60), abs(b - Math.round(b / 60) * 60)) - 5
  const exit = m && r > 160 ? max(abs(m.c * x + m.s * z) - 5, r - W.routeRadius) : Infinity
  return min(abs(r - W.highway) - 10, exit, r < 300 ? min(a, b) - 5 : Infinity)
}
export function approach(m, x, z) {
  const u = x * m.c + z * m.s,
    v = x * m.s - z * m.c - W.routeRadius
  const t = min(1, max(0, v / m.duration)),
    dx = u - m.offset(t)
  const slope = (m.offset(min(1, t + 1 / m.duration)) - m.offset(max(0, t - 1 / m.duration))) * 0.5
  const cross = dx / Math.sqrt(1 + slope * slope)
  return { u, v, t, dx, cross, d: abs(cross) }
}
// Include the sides of the pass so leaving the road cannot bypass the ropes.
export function beyondBelay(x, z) {
  const m = mountains.at(-1)
  if (x * m.s - z * m.c < W.routeRadius + m.bridges[0].start) return false
  const { v, dx } = approach(m, x, z)
  return Math.abs(dx) < W.belayMargin && v <= m.duration + W.belayMargin
}
function spanAt(m, v) {
  for (const span of m.bridges) if (v >= span.start && v < span.end) return span
}
/** Plank address shared by the authoritative server and visual instance table. */
export function bridgeAt(x, z) {
  const m = nearest(x, z)
  if (!m?.bridges.length) return null
  const v = x * m.s - z * m.c - W.routeRadius
  const span = spanAt(m, v)
  if (!span || abs(x * m.c + z * m.s - span.u) > span.width * 0.5) return null
  return span.planks[floor(v - span.start)]
}
function ravine(span, v, d, onDeck) {
  if (onDeck && d <= span.width * 0.5) return 0
  return span.depth * smooth(1.25, 8, min(v - span.start, span.end - v)) * (1 - smooth(24, 93, d))
}
function erosion(m, v, d, cross, t) {
  const lip = m.width * 0.5
  let variation = 0
  if (m.id >= 6) {
    const edge = smooth(lip + 0.45, lip + 7, d)
    const sign = sin(t * PI * 4 + m.id)
    const exposure = m.id === 12 ? 1 : smooth(-0.2, 0.3, cross * sign)
    variation -=
      W.cliffDepth[m.id] * edge * exposure * smooth(0.09, 0.24, t) * (1 - smooth(0.89, 0.99, t))
  }
  const holes = W.craters[m.id]
  if (holes && d < 10) {
    for (let i = 0; i < holes.length; i++) {
      const delta = v - holes[i]
      if (abs(delta) > 6) continue
      const rim = abs(cross - (i % 2 ? 5.3 : -5.3))
      variation -= (9 + m.id * 1.35) * (1 - smooth(1.7, 3.15, rim)) * (1 - smooth(1.7, 5.6, abs(delta)))
    }
  }
  return variation
}
function relief(x, z, r, m, onDeck) {
  const base =
    7 * sin(x * 0.016) * cos(z * 0.026) +
    4 * sin(0.024 * x - 0.019 * z) +
    1.2 * sin(x * 0.061 + z * 0.048) +
    0.36 * cos(x * 0.153) * cos(z * 0.19)
  const edge = smooth(150, 315, r) * smooth(0, 39, roadDist(x, z, r, m))
  if (!m || r < W.routeRadius - 100) return base * edge
  const { v, t, d, u, cross } = approach(m, x, z)
  const side = smooth(m.width * 0.44, m.width * 0.6 + 10, d)
  const mountain =
    smooth(-100, 0, v) *
    (1 - smooth(140, 278, abs(u))) *
    (1 - smooth(m.duration + 12, m.duration + 395, v))
  const rise = m.elevation(t)
  const span = spanAt(m, v)
  if (span && d <= 3) return rise - ravine(span, v, d, onDeck)
  const rocks =
    smooth(-10, 90, v) *
    side *
    (22 * sin(x * 0.031 + z * 0.013) + 13 * cos(z * 0.043) + 2 * cos(x * 0.18 + z * 0.06))
  let bumps = 0.06 * sin(135 * t)
  if (m.id === 2) bumps += 0.16 * sin(t * 330) * smooth(0.25, 0.34, t) * (1 - smooth(0.71, 0.81, t))
  if (m.id === 3) bumps -= 0.85 * (1 - smooth(0.004, 0.023, abs(((t * 3) % 1) - 0.48) / 3))
  if (m.id >= 4) {
    const fade = smooth(0, 30, v) * (1 - smooth(m.duration - 22, m.duration, v))
    bumps = fade * W.scree[m.id] * (sin(v * 0.74 + 0.4 * cross) + 0.51 * sin(v * 1.28 - 0.9 * cross))
    if (m.id >= 10) {
      for (const b of m.bridges) bumps *= smooth(0, 8, min(abs(v - b.start), abs(v - b.end)))
    }
    bumps += erosion(m, v, d, cross, t)
  }
  const terrain = base * edge * (1 - mountain * (1 - side)) + (rise + rocks + bumps) * mountain
  if (!span) return terrain
  const gap = rise - ravine(span, v, d, onDeck)
  return gap + (terrain - gap) * smooth(8, 48, d)
}
/** Continuous terrain used by wheel samples and ground vertices. */
export function height(x, z, onDeck = true) {
  if (abs(x) < 105 && abs(z) < 105) return 0
  const r = Math.sqrt(x * x + z * z)
  return relief(x, z, r, nearest(x, z), onDeck)
}
/** Riding surface, also drives visual tint. */
export function surface(x, z) {
  const r = Math.sqrt(x * x + z * z),
    m = nearest(x, z)
  if (roadDist(x, z, r, m) <= 0 || (abs(x) < 84 && z > -50 && z < 41)) return 'road'
  if (m && r > W.routeRadius - 2) {
    const { d, t, v } = approach(m, x, z)
    const span = spanAt(m, v)
    if (span && abs(d) <= span.width * 0.5) return 'bridge'
    if (d < m.width / 2 && v < m.duration + 12) {
      if (m.id === 12 && t > 0.08 && t < 0.14) return 'mud'
      if (m.id >= 10 && t > (m.id === 10 ? 0.35 : 0.16)) return 'snow'
      if (m.id >= 4 && ((t * 6 + 0.14 * m.id) % 1 < 0.58 || m.id === 9)) return 'rock'
      if ((m.id === 2 && t > 0.15 && t < 0.84) || (m.id === 3 && abs(((t * 3) % 1) - 0.48) < 0.15))
        return 'mud'
      return 'trail'
    }
    if (m.id >= 10 && v > m.duration * (m.id === 10 ? 0.32 : 0.12) && v < m.duration + 135 && d < 185)
      return 'snow'
    if ((d > 22 || m.id >= 4) && v > 50 && v < m.duration + 155) return 'rock'
  }
  return 'grass'
}

export const buildings = []
for (let i = -2; i < 2; i++)
  for (let j = -2; j < 2; j++)
    for (let a of [-1, 1])
      for (let b of [-1, 1]) {
        const x = i * 60 + 30 + 12 * a,
          z = j * 60 + 30 + 12 * b
        if (abs(x) < 84 && abs(z) < 58) continue
        buildings.push({ x, z, r: 10, h: 8 + Math.floor(noise(x, z) * 6) * 3.25, kind: 'house' })
      }
// Match square facade corners as well as the centre of each building.
export const streetProps = [
  { kind: 'cafe', x: -28, z: -38, r: 2.86 },
  { kind: 'cafe', x: 37, z: -39, r: 2.86 },
  ...[-34, -22, 31, 43].map((x) => ({ kind: 'table', x, z: -36, r: 1.28 })),
  ...[-45, 27, 63].map((x) => ({ kind: 'stop', x, z: -11, r: 2.61 })),
  ...[-45, -9, 9, 45, 63].map((x) => ({ kind: 'hydrant', x: x + 2.72, z: 14.5, r: 0.2 })),
]
const barriers = [...buildings, ...streetProps]
for (const x of [-7, 7]) for (const z of [-7, 7]) barriers.push({ x, z, r: 0.14 })
for (const { x, z } of buildings)
  for (const dx of [-7, 7]) for (const dz of [-7, 7]) barriers.push({ x: x + dx, z: z + dz, r: 2.5 })
for (const { x, z } of pumps)
  for (const d of [-1, 1]) {
    barriers.push(
      { x: x + d * 3.75, z, r: 0.94 },
      { x: x + d * 3.75, z: z + 1.6, r: 0.82 },
      { x: x + d * 3.75, z: z - 1.6, r: 0.82 }
    )
  }
// Leave a pedestrian opening at the centre of each cabin's south wall.
const walls = huts.map(({ x, z }) => {
  const result = []
  for (let i = -4; i <= 4; i++) {
    result.push({ x: x + i, z: z - 3, r: 0.54 })
    if (abs(i) > 1) result.push({ x: x + i, z: z + 3, r: 0.54 })
    if (abs(i) < 3) for (const d of [-1, 1]) result.push({ x: x + 3.86 * d, z: z + i, r: 0.54 })
  }
  return result
})
export const plazaTrees = []
for (let x = -63; x <= 81; x += 18)
  for (const z of [17, -17, -31]) {
    if (x === 81 && z < 0) continue
    plazaTrees.push({ x, z })
    if (z !== -31) {
      const d = z > 0 ? 1 : -1
      barriers.push({ x, z: z - 3.1 * d, r: 0.18 })
      for (const dx of [-1.6, -0.8, 0, 0.8]) barriers.push({ x: x + dx, z: z + 3.09 * d, r: 0.44 })
    }
  }
// Two planted strips behind the workshops and filling station. Keep both
// through-roads and the garage exits clear, including the drive to the pumps.
export const avenueTrees = []
for (const side of [-1, 1])
  for (const dir of [-1, 1])
    for (let i = 0; i < 6; i++) {
      const x = dir * (9 + i * 8.6)
      avenueTrees.push({ x, z: side * (side > 0 ? 47 : 52) + noise(i, side, dir) * 2 - 1 })
    }
const townTrees = [...plazaTrees, ...avenueTrees]
for (let i = -7; i <= 7; i++)
  for (let j = -7; j <= 7; j++) {
    const x = i * 18 + 9,
      z = j * 18 + 9
    if (
      (abs(x) > 84 || abs(z) > 58) &&
      roadDist(x, z, 0, null) > 1 &&
      !buildings.some((b) => hypot(x - b.x, z - b.z) < 13)
    )
      townTrees.push({ x, z })
  }
const finalPeak = mountains.find((m) => m.id === 12)
const lonelyRocks = finalPeak
  ? W.finalAnchors.map((v) =>
      rot(finalPeak.s, finalPeak.c, finalPeak.offset(v / finalPeak.duration) + 5, W.routeRadius + v)
    )
  : []
const deco = new Map()
/** One cell owns all procedural vegetation and boulders inside its bounds. */
export function features(i, j) {
  const code = i * 65536 + j
  if (deco.has(code)) return deco.get(code)
  if (deco.size > 900) deco.delete(deco.keys().next().value)
  const a = [],
    n = W.cell
  const within = (p) => floor(p.x / n) === i && floor(p.z / n) === j
  const place = (x, z, k, rock = false) => {
    const scale = 0.75 + 0.66 * k
    a.push({
      x,
      z,
      kind: rock ? 'rock' : 'tree',
      scale,
      r: (rock ? 1.12 : 0.3) * scale,
      y: height(x, z) + (rock ? 0.74 : 1.04) * scale,
    })
  }
  for (const p of townTrees) if (within(p)) place(p.x, p.z, 0.5)
  for (const p of lonelyRocks) if (within(p)) place(p.x, p.z, 0.81, true)
  for (let k = 0; k < W.scatter; k++) {
    const x = (i + noise(i, j, k * 3 + 1)) * n,
      z = (j + noise(i, j, k * 3 + 2)) * n,
      r = hypot(x, z)
    if (max(abs(x), abs(z)) < 139) continue
    const m = nearest(x, z)
    if (roadDist(x, z, r, m) < 2.5) continue
    if (m && r > W.routeRadius - 52) {
      const { d, v } = approach(m, x, z)
      if (m.id === 12 || (spanAt(m, v) && d < 22)) continue
      if (
        (d < m.width / 2 + 2.6 && v < m.duration + 15) ||
        hypot(x - huts[m.id - 1].x, z - huts[m.id - 1].z) < 8
      )
        continue
    }
    const p = noise(i, j, k * 3 + 3)
    const alpine = r > W.routeRadius + 95 && m.id > 3
    if (alpine && m.id >= 7 && p < 0.41) continue
    place(x, z, p, p < 0.2 || (m.id === 3 && p < 0.52) || (alpine && (m.id >= 9 || p < 0.73)))
  }
  deco.set(code, a)
  return a
}
function near(x, z, r, all) {
  const result = [],
    n = W.cell
  const matches = (b) => (x - b.x) ** 2 + (z - b.z) ** 2 <= r * r
  for (let i = floor((x - r) / n); i <= floor((x + r) / n); i++)
    for (let j = floor((z - r) / n); j <= floor((z + r) / n); j++) {
      for (const a of features(i, j)) if (matches(a)) result.push(a)
    }
  if (all && abs(x) < r + 130 && abs(z) < r + 130) {
    for (const b of barriers) if ((x - b.x) ** 2 + (z - b.z) ** 2 <= (r + b.r) ** 2) result.push(b)
  }
  if (all && hypot(x, z) > W.routeRadius - r - 42) {
    const m = nearest(x, z)
    if (m) for (const b of walls[m.id - 1]) if (matches(b)) result.push(b)
  }
  return result
}
export const obstacles = (x, z, r) => near(x, z, r, true)
export const anchors = (x, z, r) => near(x, z, r, false)
