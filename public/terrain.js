import { random, abs, clamp, smooth, cos, sin, max, min } from './sim.js'
export function terrain(route) {
  const { map, profile, center, offset, base, height, width, end } = route
  const rng = random(885 + map),
    trees = [],
    rocks = [],
    anchors = [],
    obstacles = [],
    logs = [],
    ruts = new Map(),
    pending = new Set()
  const bins = new Map()
  function add(o) {
    obstacles.push(o)
    for (let i = Math.floor((o.s - o.r - 3) / 12); i <= Math.floor((o.s + o.r + 3) / 12); i++) {
      if (!bins.has(i)) bins.set(i, [])
      bins.get(i).push(o)
    }
  }
  for (let s = -34; s < end + 38; s += [0.85, 1.35, 0.61, 0.86, 0.75, 0.66][map]) {
    for (const sign of [-1, 1]) {
      const d = width(s) + 2.35 + rng() ** 1.5 * 34 + (sign > 0 ? route.fork(s) * 6.5 : 0),
        x = center(s) + sign * d,
        y = height(x, s)
      if (y < route.altitude(s) - 15 || (route.caution(s) && d < 15) || (s < 34 && d < 12)) continue
      const tree = rng() < [0.76, 0.18, 0.89, 0.12, 0.76, 0.83][map],
        size = tree ? 3 + rng() * (s < 45 ? 5 : 9) : 0.41 + rng() * (map === 3 ? 3.2 : 1.75)
      ;(tree ? trees : rocks).push([x, y, -s, size, rng() * 6])
      if (d < 18) {
        const o = { x, s, r: tree ? 0.23 : size * 0.75 }
        if (!route.caution(s) && map !== 1) anchors.push(o)
        add(o)
      }
    }
  }
  for (const s of [85, 184, 302, 391, 432, 647, 762, 830]) {
    const r = map === 3 ? 0.89 : 0.52,
      sign = rng() < 0.5 ? 1 : -1
    let x = center(s) + sign * (width(s) - 0.72)
    const gap = 2.62 + r
    for (let dz = -gap; dz <= gap; dz += 0.1) {
      const edge = center(s + dz) + sign * Math.sqrt(max(0, gap * gap - dz * dz))
      if (sign * (edge - x) > 0) x = edge
    }
    if (route.bypass(x, s)) continue
    rocks.push([x, height(x, s), -s, r, 1])
    add({ x, s, r: r * 0.84 })
  }
  if (map !== 1 && map !== 3)
    for (const s of [227, 380, 660]) {
      const o = { x: center(s) - 1.48, s, r: 1.7, low: map === 0 ? 0.12 : 0.21 }
      logs.push(o)
      add(o)
    }
  for (const [x, s, r] of [
    [-8.7, 5.7, 3.55],
    [5.65, 5.65, 1.63],
    [-5.3, 9, 0.12],
    [-6.2, 24, 0.12],
    [4.3, 40, 0.12],
  ])
    add({ x, s, r })
  const rivers = map === 4 ? [139, 331, 486, 608, 660] : map === 2 ? [331, 608] : map === 0 ? [608] : []
  let time = 0,
    air = { rain: 0, snow: 0, wind: 0 },
    wet = 0,
    cover = 0
  const broken = new Set(),
    hazards = []
  for (const s of route.hazards.slice(1)) {
    const kind = ['drift', 'dune', 'trap', 'slide', 'flood', 'tree'][map]
    if (kind === 'flood' && !rivers.includes(s)) continue
    hazards.push({
      s,
      kind,
      delay: rng() * 28,
      period: (map === 3 ? 96 : 52) + rng() * 54,
      active: false,
      x: center(s),
      r: 0.92,
    })
  }
  function climate(t, w, dt, state) {
    if (state) {
      cover = state.cover
      wet = state.wet
    }
    time = t
    air = w
    wet = clamp(wet + dt * (air.rain * 0.055 - 0.008))
    cover = clamp(cover + dt * (air.snow * 0.012 - air.rain * 0.02 - max(air.temp, 0) * 0.003), 0, 0.87)
    for (const h of hazards) {
      const cycle = (time + h.delay) % h.period
      const possible =
        h.kind === 'slide'
          ? air.rain > 0.35
          : h.kind === 'tree'
            ? air.wind > 0.25
            : h.kind === 'flood'
              ? air.rain > 0.48
              : true
      h.warning = possible && cycle < 7
      h.active = possible && cycle >= 7 && cycle < (map === 3 ? 24 : 31)
      h.age = cycle - 7
      h.x = center(h.s) + clamp((cycle - 7) * 2.1 - 7, -7, 0)
    }
  }
  function river(x, s) {
    const d = offset(x, s)
    for (const z of rivers) {
      const dist = abs(s - z - 0.18 * d),
        span = map === 0 ? 13 : map === 4 ? 8 : 4
      if (dist > span + 1 || abs(d) > 13) continue
      const flood = hazards.some((h) => h.s === z && h.active && h.kind === 'flood')
      const h =
        (map === 0 ? 0.89 : map === 4 ? profile.ford : 0.16) +
        air.rain * 0.14 +
        wet * 0.09 +
        (flood ? 0.32 : 0)
      return max(
        0,
        h * (1 - smooth(span * 0.52, span, dist)) * (1 - smooth(8, 13, abs(d))) -
          smooth(1.8, 5, d) * 0.78
      )
    }
    return 0
  }
  const cell = (x, s) => Math.round(s / 3) * 100 + Math.round(x / 3)
  function crack(p, build) {
    if (
      map === 0 &&
      abs(p.s - 608) < 12 &&
      river(p.x, p.s) > 0.36 &&
      (build.suv || abs(p.speed) > 9) &&
      abs(offset(p.x, p.s)) > 1.65
    )
      broken.add(cell(p.x, p.s))
  }
  function sample(x, s, out = {}) {
    const z = Math.round(s * 4) / 4,
      i = Math.round(offset(x, z) * 4) + 38,
      rut = ruts.get(z * 1000 + i) || 0
    let type = base(x, s),
      h = height(x, s)
    const safe = route.bypass(x, s)
    if (cover > 0.56 && s > 410 && type !== 'ice' && !safe) type = 'snow'
    if (wet > 0.44 && type === 'road' && air.temp < 0) type = 'frozen'
    let depth =
      type === 'mud'
        ? profile.mud
        : type === 'snow'
          ? profile.snow + cover * 0.18
          : type === 'sand'
            ? 0.12 + 0.25 * (0.5 + 0.5 * sin(x * 0.53 + s * 0.2 + time * 0.09))
            : 0
    for (const o of logs)
      if (abs(s - o.s) < 1 && abs(x - o.x) < o.r) h += o.low * smooth(0.52, 0, abs(s - o.s))
    for (const o of hazards)
      if (o.active && !safe && abs(s - o.s) < 4 && abs(offset(x, s)) < 2.8) {
        const amount = smooth(4, 1, abs(s - o.s)) * smooth(0, 3, o.age)
        if (o.kind === 'trap') {
          depth += amount * (profile.deep ? 0.31 : 0.1)
          h -= amount * 0.14
        }
        if (o.kind === 'drift' || o.kind === 'dune') {
          h += amount * (profile.rough && profile.capable ? 0.44 : 0.21)
          depth += amount * 0.2
        }
        if (o.kind === 'slide') h += amount * 0.12
      }
    const water = map === 0 && !broken.has(cell(x, s)) ? 0 : river(x, s)
    if (water > 0.025) {
      type = 'water'
      if (map === 0) h -= min(0.52, water * 0.6)
    }
    out.type = type
    out.h = h - rut + cover * 0.1 - depth * 0.07
    out.depth = depth
    out.water = water
    out.current = water * (map === 4 ? 2.45 : 0.86) * (1 + 0.56 * air.rain)
    return out
  }
  function stamp(q) {
    const s = Math.round(q.s * 4) / 4,
      i = Math.round(offset(q.x, s) * 4) + 38
    if (i < 18 || i > 58) return
    const key = s * 1000 + i,
      old = ruts.get(key) || 0,
      soft = ['mud', 'snow', 'sand'].includes(q.type)
    const depth = max(old, min(soft ? 0.03 + q.depth * 0.105 : 0.012, old + (soft ? 0.022 : 0.005)))
    if (old === depth) return
    ruts.set(key, depth)
    pending.add(key)
    return { i, s, depth, old, soft }
  }
  // Each pair gives an absolute grid cell and depth in millimetres. Replays are idempotent.
  function tracks(full = false) {
    const changes = []
    for (const key of full ? ruts.keys() : pending) changes.push(key, Math.round(ruts.get(key) * 1000))
    if (!full) pending.clear()
    return changes
  }
  function applyTracks(changes, patch) {
    for (let n = 0; n < changes.length; n += 2) {
      const key = changes[n],
        s = (key - (((key % 250) + 250) % 250)) / 1000,
        i = key - s * 1000
      const old = ruts.get(key) || 0,
        depth = changes[n + 1] * 0.001
      if (depth <= old) continue
      ruts.set(key, depth)
      patch(s, i, depth, old)
    }
  }
  return {
    tracks,
    applyTracks,
    rut: (s, i) => ruts.get(s * 1000 + i) || 0,
    trees,
    rocks,
    anchors,
    obstacles,
    logs,
    near: (s) => bins.get(Math.floor(s / 12)) || [],
    hazards,
    rivers,
    river,
    climate,
    crack,
    broken,
    cell,
    sample,
    stamp,
    get wet() {
      return wet
    },
    get cover() {
      return cover
    },
  }
}
