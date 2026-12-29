// The server and renderer address the same continuous metre grid. +X east, -Z north.
import { WORLD as W } from './config.js'
import { biome, noise, smooth, bog, meadow, trackAt, waterAt } from './wilderness.js'
export { noise }
const { abs, sin, cos, floor, PI, hypot, max, min } = Math
import { orchard, laneDistance, villageObstacles } from './village.js'
export {lots,pumps,buildings} from './village.js'
export function point(m, v, off = 0) {
  const u = m.offset(max(0, min(1, v / m.duration))) + off
  return { x: m.x + m.s * v + m.c * u, z: m.z - m.c * v + m.s * u }
}
const clamp = (v) => max(0, min(1, v))
function interpolate(values, at) {
  const v = max(0, min(at, values.length - 1)),
    i = floor(v)
  return i === values.length - 1 ? values[i] : values[i] + (values[i + 1] - values[i]) * (v - i)
}
// Cache the surveyed road at one metre intervals. Collision queries and rendering
// interpolate the same tables, including the straight and gently rising decks.
function survey(id, length, rise, bend, turns, spans) {
  const u = new Float64Array(length + 1),
    y = new Float64Array(length + 1)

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
// A pass received from the server only contains the current section of survey.
export function createPass(id, head, profile, spans = [], slice = null) {
  const [name, width, rise, duration, bend, turns] = profile
  const { lo = 0, hi = duration } = slice || {}
  const { offset, elevation } = slice
    ? {
        offset: (t) => interpolate(slice.offset, t * duration - lo) / 1000,
        elevation: (t) => interpolate(slice.height, t * duration - lo) / 1000,
      }
    : survey(id, duration, rise, bend, turns, spans)
  const m = {
    id,
    name,
    width,
    rise,
    duration,
    offset,
    elevation,
    x: head[0],
    z: head[1],
    s: 0,
    c: 1,
    lo,
    hi,
  }
  const steps = Math.ceil((hi - lo) / (id <= 3 ? 12 : W.surveyStep))
  m.path = Array.from({ length: steps + 1 }, (_, i) => point(m, lo + ((hi - lo) * i) / steps))
  m.bridges = spans.map(([start, end, width, depth, number], index) => {
    const u = offset(start / duration)
    const planks = Array.from({ length: end - start }, (_, i) => ({
      id: id + ':' + (number ?? index) + ':' + i,
      fragile: id === 12 && i > 4 && i < end - start - 4 && i % W.fragileEvery < W.fragileCount,
    }))
    return { start, end, width, depth, u, planks }
  })
  return m
}
export const mountains = W.peaks.map((profile, i) =>
  createPass(i + 1, W.heads[i], profile, W.spans[i + 1])
)
const zoneFor = (m) => ({ ...m.path[floor(m.path.length * 0.69)], r: W.noHook })
export const forbiddenZones = mountains.map(zoneFor)
export const huts = mountains.map((m) => ({ x: m.x + (m.id === 4 ? -18 : 15), z: m.z + 28 }))
export const forbidden = (x, z) =>
  forbiddenZones.some((a) => (a.x - x) ** 2 + (a.z - z) ** 2 < a.r * a.r)
let lonelyRocks = []
export let sectorRevision = 0
export function registerPass(m, rocks = [], zone = null) {
  mountains.length = forbiddenZones.length = huts.length = 11
  if (m) {
    mountains.push(m)
    huts.push({ x: m.x + (m.id === 4 ? -18 : 15), z: m.z + 28 })
    forbiddenZones.push(zone ?? zoneFor(m))
  }
  walls.length = 11
  if (m) walls.push(hutWalls(huts[11]))
  lonelyRocks = rocks
  deco.clear()
  sectorRevision++
}
export function localSurvey(data) {
  if (!data) return registerPass(null)
  const m = createPass(12, data.head, data.profile, data.spans, data)
  registerPass(m, data.rocks, data.zone || { x: Infinity, z: Infinity, r: 0 })
}
export function passAt(x, z, margin = 0) {
  let nearest = null,
    best = Infinity
  for (let i = 0; i < mountains.length; i++) {
    const m = mountains[i],
      u = abs(x - m.x),
      v = m.z - z
    if (u > 610 + margin || v < m.lo - 315 - margin || v > m.hi + 620 + margin) continue
    const dist = u + max(m.lo - v, v - m.hi, 0)
    if (dist < best) {
      best = dist
      nearest = m
    }
  }
  return nearest
}
export function approach(m, x, z) {
  const u = (x - m.x) * m.c + (z - m.z) * m.s,
    v = (x - m.x) * m.s - (z - m.z) * m.c
  const t = clamp(v / m.duration),
    dx = u - m.offset(t)
  const slope = (m.offset(min(1, t + 1 / m.duration)) - m.offset(max(0, t - 1 / m.duration))) * 0.5
  const cross = dx / Math.sqrt(1 + slope * slope)
  return { u, v, t, dx, cross, d: abs(cross) }
}
export function beyondBelay(x, z) {
  const m = mountains[11]
  if (!m?.bridges.length) return false
  const { v, u } = approach(m, x, z)
  return v >= m.bridges[0].start && v <= m.duration + W.belayMargin && abs(u) < 340
}
function spanAt(m, v) {
  for (const span of m.bridges) if (v >= span.start && v < span.end) return span
}
export function bridgeAt(x, z) {
  const m = passAt(x, z)
  if (!m?.bridges.length) return null
  const { u, v } = approach(m, x, z),
    span = spanAt(m, v)
  if (!span || abs(u - span.u) > span.width * 0.5) return null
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
function lowlands(x, z, r, region, track, water) {
  const rough = track ? smooth(track.width, track.width + 11, track.d) : 1
  const rolling =
    5.8 * sin(x * 0.013) * cos(z * 0.009) +
    5.7 * sin(x * 0.005 + z * 0.008) +
    3 * cos(z * 0.016 + x * 0.004)
  const details = 1.1 * sin(x * 0.049 + z * 0.024) + 0.34 * cos(x * 0.18) * cos(z * 0.108)
  const desert = smooth(1940, 2450, x) * smooth(-1050, -1430, z) * smooth(-6850, -6320, z)
  const dunes =
    desert *
    (6 + 7 * sin(x * 0.023 + z * 0.011 + cos(z * 0.007)) + 2.7 * sin(z * 0.049 + x * 0.023)) *
    (0.21 + 0.79 * rough)
  const massif =
    smooth(-6820, -7930, z) * (21 + 13 * cos(x * 0.008 + z * 0.004) + 7 * sin(z * 0.015 - x * 0.019))
  const rock =
    smooth(-3090, -3700, z) *
    smooth(-7980, -7100, z) *
    smooth(2300, 1600, abs(x)) *
    11 *
    rough *
    (0.5 + 0.5 * sin(x * 0.013 + z * 0.008)) ** 0.7
  const land = (rolling + dunes + massif + rock + rough * details) * smooth(293, 465, r)
  if (!water) return land
  const bank = smooth(0, water.lake ? 84 : 188, water.d)
  const bed = water.y - 0.18 - min(1.05, max(0, -water.d) * 0.047)
  const ford = track ? 1 - smooth(track.width, track.width + 5, track.d) : 0
  return land * bank + (bed + ford * (water.y - 0.16 - bed)) * (1 - bank)
}
function relief(x, z, base, m, a, onDeck) {
  const { v, t, d, u, cross } = a
  const side = smooth(m.width * 0.44, m.width * 0.6 + 10, d)
  const crown = smooth(0.82, 1, t)
  const mountain =
    smooth(-125, 0, v) *
    (1 - smooth(175, 600, abs(u))) *
    (1 - smooth(m.duration + 12, m.duration + 402, v))
  const rise = m.elevation(t)
  const span = spanAt(m, v)
  if (span && d <= 3) return rise - ravine(span, v, d, onDeck)
  const detail = 16 * sin(x * 0.031 + z * 0.013) + 9 * cos(z * 0.043) + 2 * cos(x * 0.18 + z * 0.06)
  const ridge =
    (m.id > 9 ? 138 : m.id > 5 ? 70 : 31) *
    (0.6 + 0.4 * sin(x * 0.024 + cos(z * 0.019) * 1.6)) *
    smooth(11, 134, d)
  const rocks = smooth(8, 160, v) * side * (detail + ridge) * (1 - smooth(0.71, 1, t) * 0.98)
  let bumps = 0.06 * sin(135 * t)
  if (m.id === 2) bumps += 0.16 * sin(t * 330) * smooth(0.25, 0.34, t) * (1 - smooth(0.71, 0.81, t))
  if (m.id === 3) bumps -= 0.85 * (1 - smooth(0.004, 0.023, abs(((t * 3) % 1) - 0.48) / 3))
  if (m.id >= 4) {
    const fade = smooth(0, 30, v) * (1 - smooth(m.duration - 22, m.duration, v))
    bumps = fade * W.scree[m.id] * (sin(v * 0.74 + 0.4 * cross) + 0.51 * sin(v * 1.28 - 0.9 * cross))
    for (const b of m.bridges) bumps *= smooth(0, 8, min(abs(v - b.start), abs(v - b.end)))
    bumps += erosion(m, v, d, cross, t)
  }
  // Round off the shoulders beyond the last bend, keeping the driving line level.
  const shoulder = smooth(7, 164, d) * crown
  const terrain =
    base * (1 - mountain * (1 - side * smooth(0, 125, d) * (1 - crown))) +
    (rise * (1 - 0.18 * shoulder) + rocks + bumps) * mountain
  if (!span) return terrain
  const gap = rise - ravine(span, v, d, onDeck)
  return gap + (terrain - gap) * smooth(8, 48, d)
}
// One field evaluation for physics, streamed meshes and vegetation clearance.
export function terrainAt(x, z, onDeck = true) {
  const r = Math.sqrt(x * x + z * z)
  if (r < 292) {
    const clear=laneDistance(x,z)
    const fringe=smooth(0,40,max(abs(x)-122,abs(z+5)-60))
    const y=fringe===0||clear<=1?0:fringe*smooth(1,22,clear)*(1-smooth(213,292,r))*
      (3.45+2.55*sin(x*.057+z*.035)+1.85*cos(z*.062-x*.023))
    return { y, type:clear<=0?'road':'grass',region:'village',clear }
  }
  const region = biome(x, z),
    track = trackAt(x, z),
    water = waterAt(x, z)
  const m = passAt(x, z),
    a = m && approach(m, x, z)
  let base = lowlands(x, z, r, region, track, water)
  if (m) base *= smooth(45, 305, hypot(x - m.x, z - m.z))
  const y = m ? relief(x, z, base, m, a, onDeck) : base
  let type,
    clear = track ? track.d - track.width : Infinity,
    trail = false,
    hidden = false,
    deep = false
  if (m && a.v >= -2 && a.v < m.duration + 12 && a.d < m.width / 2) {
    trail = true
    const { t, d, v } = a
    const span = spanAt(m, v)
    if (span && d <= span.width * 0.5) type = 'bridge'
    else if (m.id === 12 && t > 0.08 && t < 0.14) type = 'mud'
    else if (m.id >= 10 && t > (m.id === 10 ? 0.35 : 0.16))
      type = t > 0.28 && t % 0.22 < 0.035 ? 'ice' : 'snow'
    else if ((m.id === 2 && t > 0.15 && t < 0.84) || (m.id === 3 && abs(((t * 3) % 1) - 0.48) < 0.15))
      type = 'mud'
    else if ((m.id === 5 || m.id === 6) && t % 0.23 < 0.095) type = 'sand'
    else if (m.id >= 4 && ((t * 6 + 0.14 * m.id) % 1 < 0.58 || m.id === 9)) type = 'rock'
    else type = 'trail'
  } else if (laneDistance(x, z) <= 0) type = 'road'
  else if (water && y < water.y && water.d < 0) {
    type = 'water'
    deep = water.y - y > 0.75
  } else if (clear < 0) {
    trail = true
    hidden = track.hidden
    type =
      region === 'alpine' ? 'snow' : region === 'desert' ? 'sand' : hidden && bog(x, z) ? 'mud' : 'trail'
  } else if (region === 'alpine' || (m && m.id >= 10 && a.v > 75))
    type = y > 380 && sin(x * 0.018 + z * 0.024) > 0.58 ? 'ice' : 'snow'
  else if (region === 'desert') type = 'sand'
  else if (m && a.v > 40 && a.v < m.duration + 170 && abs(a.u) < 290 && m.id >= 4) type = 'rock'
  else if ((water && water.d < 6 && abs(y - water.y) < 2) || (r > 385 && bog(x, z))) {
    type = 'mud'
    deep = clear > 3
  } else type = 'grass'
  if (m && a.v >= -15 && a.v < m.duration + 24) clear = min(clear, a.d - m.width * 0.5)
  return { y, type, region, clear, trail, hidden, deep, water, m, a }
}
export const height = (x, z, onDeck = true) => terrainAt(x, z, onDeck).y
export const surface = (x, z) => terrainAt(x, z).type

// Leave a pedestrian opening at the centre of each cabin's south wall.
function hutWalls({ x, z }) {
  const result = []
  for (let i = -4; i <= 4; i++) {
    result.push({ x: x + i, z: z - 3, r: 0.54 })
    if (abs(i) > 1) result.push({ x: x + i, z: z + 3, r: 0.54 })
    if (abs(i) < 3) for (const d of [-1, 1]) result.push({ x: x + 3.86 * d, z: z + i, r: 0.54 })
  }
  return result
}
const walls = huts.map(hutWalls)
// Sandstone landmarks east of Temple Rock. The buried foundations share the
// same footprint with the walking, driving and camera collision checks.
export const temples = [
  { x: 3280, z: -4880, r: 36, y: 6 },
  { x: 3371, z: -4920, r: 26, y: 8 },
  { x: 3359, z: -4820, r: 22, y: 0 },
]
const templeWalls = temples.map(({ x, z, r }) => {
  const row = []
  for (let offset = 1 - r; offset < r; offset += 2)
    for (const d of [-1, 1]) {
      row.push({ x: x + offset, z: z + d * (r - 1), r: 1.13 })
      if (abs(offset) < r - 1) row.push({ x: x + d * (r - 1), z: z + offset, r: 1.13 })
    }
  return row
})
function feature(x, z, k, rock = false, ground = height(x, z)) {
  const scale = 0.75 + 0.66 * k
  return {
    x,
    z,
    kind: rock ? 'rock' : 'tree',
    scale,
    r: (rock ? 1.12 : 0.3) * scale,
    y: ground + (rock ? 0.74 : 1.04) * scale,
  }
}
// The renderer groups the town's trees across cell boundaries. Collision
// and winch queries still find exactly the same trees through features().
export const townTrees = orchard.map(({x,z})=>feature(x,z,.1+.61*noise(x,z,54)))
const deco = new Map()
/** One cell owns all procedural vegetation and boulders inside its bounds. */
export function features(i, j) {
  const code = i * 65536 + j
  if (deco.has(code)) return deco.get(code)
  if (deco.size > 900) deco.delete(deco.keys().next().value)
  const a = [],
    n = W.cell
  const within = (p) => floor(p.x / n) === i && floor(p.z / n) === j
  for (const p of townTrees) if (within(p)) a.push(p)
  for (const p of lonelyRocks) if (within(p)) a.push(feature(p.x, p.z, 0.81, true))
  for (let k = 0; k < W.scatter; k++) {
    const x = (i + noise(i, j, k * 3 + 1)) * n,
      z = (j + noise(i, j, k * 3 + 2)) * n
    const r = hypot(x, z)
    if (abs(x)<121&&abs(z+5)<57 || laneDistance(x,z)<2.8)continue
    const field = terrainAt(x, z),
      { m, type, region, clear } = field
    if (clear < 2.35 || type === 'water' || type === 'road' || field.water?.d < 5) continue
    if (m) {
      const { d, v } = field.a
      if (m.id === 6 && temples.some((p) => max(abs(x - p.x), abs(z - p.z)) < p.r + 2)) continue
      if (
        m.id === 12 ||
        (spanAt(m, v) && d < 22) ||
        hypot(x - huts[m.id - 1].x, z - huts[m.id - 1].z) < 8 ||
        hypot(x - m.x, v - m.duration) < 17
      )
        continue
    }
    const p = noise(i, j, k * 3 + 3),
      open = meadow(x, z)
    const high = type === 'snow' || type === 'ice',
      dry = type === 'sand'
    const timberline = high && field.y > 245
    const density =
      r < 335
        ? (open?.08:.36)
        : dry
          ? 0.031
          : timberline
            ? 0.084
            : type === 'rock'
              ? 0.27
              : type === 'mud'
                ? 0.18
                : open
                  ? 0.095
                  : region === 'blossom'
                    ? 0.73
                    : 0.97
    if (noise(i, j, k + 910) > density) continue
    const rock = dry || timberline || p < (type === 'rock' ? 0.7 : high ? 0.32 : 0.072)
    const f = feature(x, z, p, rock, field.y)
    f.region = region
    f.snow = high
    a.push(f)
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
  if (all&&abs(x)<r+130&&abs(z)<r+63)villageObstacles(x,z,r,result)
  if (all)
    for (let i = 0; i < huts.length; i++) {
      const h = huts[i]
      if (abs(h.x - x) <= r + 6 && abs(h.z - z) <= r + 6)
        for (const b of walls[i] || []) if (matches(b)) result.push(b)
    }
  if (all && abs(x - 3320) < r + 100 && abs(z + 4880) < r + 100)
    for (const row of templeWalls) for (const wall of row) if (matches(wall)) result.push(wall)
  return result
}
export const obstacles = (x, z, r) => near(x, z, r, true)
export const anchors = (x, z, r) => near(x, z, r, false)
