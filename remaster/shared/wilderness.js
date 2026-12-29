import { WORLD as W } from './config.js'

const { sin, cos, hypot, min, max, floor, abs } = Math
export function smooth(a, b, x) {
  const f = max(0, min(1, (x - a) / (b - a)))
  return f * f * (3 - 2 * f)
}
export function noise(i, j, k = 0) {
  let n = Math.imul(i, 1234567) ^ Math.imul(j, 876831) ^ Math.imul(k, 100183)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// Locally indexed cubic paths. Road clearing, tyres and cartography use the
// very same samples. Each query only visits segments touching its 64 m cell.
function curve(controls, spacing) {
  const result = []
  for (let i = 1; i < controls.length; i++) {
    const a = controls[i - 2] || controls[0],
      b = controls[i - 1],
      c = controls[i],
      d = controls[i + 1] || c
    const steps = Math.ceil(hypot(c[0] - b[0], c[1] - b[1]) / spacing)
    for (let n = 0; n < steps; n++) {
      const t = n / steps
      const axis = (k) =>
        b[k] +
        0.5 *
          t *
          (c[k] -
            a[k] +
            t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (-a[k] + 3 * b[k] - 3 * c[k] + d[k])))
      result.push({ x: axis(0), z: axis(1), y: (b[2] || 0) * (1 - t) + (c[2] || 0) * t })
    }
  }
  const [x, z, y = 0] = controls.at(-1)
  result.push({ x, z, y })
  return result
}
const key = (x, z) => floor(x / W.cell) * 65536 + floor(z / W.cell)
function indexLine(grid, points, width, extra, secret = false) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      x = b.x - a.x,
      z = b.z - a.z
    const edge = { a, b, x, z, width, secret, inv: 1 / (x * x + z * z || 1) },
      r = width + extra
    for (let u = floor((min(a.x, b.x) - r) / 64); u <= floor((max(a.x, b.x) + r) / 64); u++)
      for (let v = floor((min(a.z, b.z) - r) / 64); v <= floor((max(a.z, b.z) + r) / 64); v++) {
        const id = u * 65536 + v
        if (!grid.has(id)) grid.set(id, [])
        grid.get(id).push(edge)
      }
  }
}
function nearest(grid, x, z) {
  const edges = grid.get(key(x, z))
  if (!edges) return null
  let best = Infinity,
    match,
    fraction
  for (const edge of edges) {
    const dx = x - edge.a.x,
      dz = z - edge.a.z
    const t = max(0, min(1, (dx * edge.x + dz * edge.z) * edge.inv))
    const d = (dx - t * edge.x) ** 2 + (dz - t * edge.z) ** 2
    if (d < best) {
      best = d
      match = edge
      fraction = t
    }
  }
  return {
    d: Math.sqrt(best),
    width: match.width,
    hidden: match.secret,
    y: match.a.y + (match.b.y - match.a.y) * fraction,
  }
}
const lanes = new Map(),
  channels = new Map()
export const roads = []
const P = (id) => W.heads[id - 1]
function road(nodes, secret = false) {
  const line = curve(nodes, 12)
  indexLine(lanes, line, secret ? 1.86 : 3.18, 13, secret)
  if (!secret) roads.push(line)
}
// Village loop into three main valleys, with multiple ways around the lakes.
road([
  [0, -280],
  [0, -391],
  [-178, -556],
  [-380, -540],
  [-551, -819],
  [-780, -842],
  [-858, -1081],
  [-1147, -1151],
  P(1),
])
road([
  [280, 0],
  [460, -65],
  [568, -341],
  [473, -500],
  [794, -845],
  [643, -1020],
  [864, -1220],
  [940, -1390],
  P(2),
])
road([
  [-280, 0],
  [-515, -104],
  [-873, -459],
  [-1371, -310],
  [-1628, -694],
  [-2155, -734],
  [-2313, -1124],
  [-2812, -1230],
  [-3035, -1613],
  [-3515, -1658],
  P(3),
])
road([P(1), [-1470, -1145], [-1600, -1208], [-1891, -1058], [-2313, -1124]])
road([
  P(2),
  [1243, -1286],
  [1663, -1506],
  [2081, -1280],
  [2516, -1693],
  [2903, -1661],
  [3348, -2136],
  [3278, -2350],
  [3522, -2485],
  P(5),
])
road([
  P(5),
  [3100, -2560],
  [2960, -2940],
  [2490, -3103],
  [2630, -3464],
  [2430, -3950],
  [2735, -4318],
  [2657, -4610],
  [3092, -4785],
  P(6),
])
road([[2430, -3950], [2104, -3696], [1732, -3926], [1302, -3810], [1077, -4115], P(8)])
road([
  P(8),
  [774, -4096],
  [328, -4297],
  [105, -3907],
  [-271, -3590],
  [-767, -3683],
  [-1119, -3488],
  [-1278, -3584],
  P(7),
])
road([P(7), [-1622, -3595], [-1866, -3753], [-2428, -3663], [-2570, -3944], [-2996, -3916], P(4)])
road([
  [-3035, -1613],
  [-2819, -1991],
  [-3035, -2399],
  [-2671, -2767],
  [-2821, -3239],
  [-2428, -3663],
])
road([
  [-178, -556],
  [-66, -919],
  [-383, -1338],
  [-164, -1736],
  [-496, -1940],
  [-358, -2572],
  [-730, -2955],
  [-767, -3683],
])
road([
  [1663, -1506],
  [1886, -2028],
  [1670, -2404],
  [1956, -2876],
  [1726, -3218],
  [1732, -3926],
])
road([
  [-1866, -3753],
  [-2159, -4099],
  [-1948, -4710],
  [-2156, -5052],
  [-1744, -5475],
  [-1835, -5790],
  [-1167, -5945],
  [-952, -6288],
  P(9),
])
road([
  [-1744, -5475],
  [-2330, -5812],
  [-2699, -6276],
  [-3194, -6355],
  [-2871, -6775],
  [-3478, -7214],
  P(10),
])
road([[328, -4297], [184, -4700], [314, -5069], [-207, -5417], [-190, -5860], [-505, -6154], P(9)])
road([
  [-190, -5860],
  [262, -6127],
  [463, -6427],
  [793, -6504],
  [1056, -6580],
  [1390, -6690],
  [1570, -6823],
  [1739, -6918],
  [2187, -7101],
  P(11),
])
road([P(6), [2360, -4980], [2005, -5412], [2241, -5812], [1884, -6218], [1843, -6489], [1390, -6690]])
// Unsigned, grass-covered single tracks are deliberately absent from the atlas.
road(
  [
    [-873, -459],
    [-840, -578],
    [-1107, -793],
    [-1147, -1151],
  ],
  true
)
road(
  [
    [-2313, -1124],
    [-2422, -1819],
    [-2251, -2266],
    [-2671, -2767],
  ],
  true
)
road(
  [
    [643, -1020],
    [218, -1504],
    [368, -1983],
    [124, -2487],
    [381, -2853],
    [105, -3907],
  ],
  true
)
road(
  [
    [2903, -1661],
    [2839, -2182],
    [3100, -2560],
  ],
  true
)
road(
  [
    [-2570, -3944],
    [-2510, -4557],
    [-2187, -4812],
    [-2156, -5052],
  ],
  true
)
road(
  [
    [1732, -3926],
    [1941, -4207],
    [1790, -4894],
    [2005, -5412],
  ],
  true
)
road(
  [
    [-1167, -5945],
    [-1947, -6369],
    [-2358, -6983],
    [-2871, -6775],
  ],
  true
)
road(
  [
    [262, -6127],
    [382, -6798],
    [80, -7080],
    [292, -7462],
    [50, -7900],
  ],
  true
)
export const trackAt = (x, z) => nearest(lanes, x, z)

export const lakes = [
  { x: -4100, z: -6130, rx: 557, rz: 386, y: 48 },
  { x: -4010, z: -4510, rx: 542, rz: 407, y: 6 },
  { x: -1870, z: -2750, rx: 462, rz: 305, y: -14 },
  { x: 4250, z: -3710, rx: 234, rz: 145, y: 3 },
  { x: -4230, z: -8230, rx: 320, rz: 270, y: 91 },
]
export const rivers = [],
  falls = []
function river(nodes, width) {
  const line = curve(nodes, 9)
  rivers.push({ line, width })
  indexLine(channels, line, width, 189)
  for (let i = 1; i < nodes.length; i++) {
    const [x, z, y] = nodes[i - 1],
      [u, v, h] = nodes[i]
    if (y - h > 10 && hypot(u - x, v - z) < 50) falls.push({ x, z, y, u, v, h, width })
  }
}
river(
  [
    [-4100, -6130, 48],
    [-3990, -5650, 46],
    [-3797, -5354, 43],
    [-3814, -5257, 43],
    [-3821, -5237, 11],
    [-3918, -5055, 9],
    [-4010, -4510, 6],
  ],
  13
)
river(
  [
    [-4010, -4510, 6],
    [-3727, -4038, 5],
    [-3431, -3771, 4],
    [-3099, -3737, 1],
    [-2947, -3486, 0],
    [-2496, -3390, -4],
    [-2265, -3116, -10],
    [-1870, -2750, -14],
  ],
  12
)
river(
  [
    [-1870, -2750, -14],
    [-2050, -2276, -17],
    [-1801, -1805, -20],
    [-2000, -1262, -24],
    [-1831, -849, -27],
    [-2076, -319, -30],
    [-1944, 700, -34],
  ],
  9
)
river(
  [
    [621, -7090, 58],
    [769, -6942, 47],
    [774, -6921, 10],
    [937, -6580, 9],
    [622, -6098, 8],
    [389, -5774, 6],
    [399, -5754, 6],
    [577, -5402, 4],
    [418, -5015, 2],
    [535, -4400, 0],
    [246, -4030, -3],
    [-113, -3110, -7],
    [-862, -2683, -12],
    [-1870, -2750, -14],
  ],
  10
)
export function waterAt(x, z) {
  for (const l of lakes) {
    const u = (x - l.x) / l.rx,
      v = (z - l.z) / l.rz
    if (abs(u) > 1.65 || abs(v) > 1.65) continue
    const d =
      (hypot(u, v) - 1 + 0.048 * sin(8 * u + 4 * v) * cos(v * 9) + 0.026 * sin(x * 0.072 + z * 0.048)) *
      min(l.rx, l.rz)
    if (d < 0) return { d, y: l.y, lake: true }
    if (d < 84) {
      const flow = nearest(channels, x, z)
      if (!flow || flow.d - flow.width > d) return { d, y: l.y, lake: true }
    }
  }
  const r = nearest(channels, x, z)
  return r && r.d < r.width + 188 ? { d: r.d - r.width, y: r.y, lake: false } : null
}
export function biome(x, z) {
  // Warp both axes at the scale of a valley and again at the forest edge.
  const u =
    x +
    sin(x * 0.004 + z * 0.003) * 118 +
    cos(z * 0.008 - x * 0.001) * 87 +
    sin(z * 0.018 + x * 0.012) * 32
  const v =
    z +
    sin(x * 0.0037 - z * 0.001) * 183 +
    cos(x * 0.014 + z * 0.005) * 66 +
    sin(z * 0.031 - x * 0.026) * 24
  if (v < -7870 + 910 * smooth(720, 2360, abs(u))) return 'alpine'
  if (u > 2100 && v < -1160 && v > -6740 && (u - 2100) * 2 > max(-5400 - v, v + 2100)) return 'desert'
  if (((u + 3790) / 2010) ** 2 + ((v + 2130) / 1570) ** 2 < 1) return 'blossom'
  if (v < -3380 && abs(u - 170) < 1830 + 310 * sin(v * 0.0021)) return 'canyon'
  return 'forest'
}
export function meadow(x, z) {
  return sin(x * 0.017 + z * 0.006) + cos(z * 0.019) + sin(x * 0.0043 - z * 0.003) > 1.26
}
export function bog(x, z) {
  return (
    (x + 525) ** 2 + ((z + 570) * 1.6) ** 2 < 72 ** 2 ||
    (x - 35) ** 2 + ((z + 802) * 1.6) ** 2 < 58 ** 2 ||
    sin(x * 0.011 + cos(z * 0.006)) + sin(z * 0.023 - x * 0.009) + cos(z * 0.003 + x * 0.005) > 2.38
  )
}
