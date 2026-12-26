import { driving as tune } from './tuning.js'
export const { sin, cos, abs, min, max, hypot, exp } = Math
export const clamp = (n, l = 0, h = 1) => max(l, min(n, h))
export const mix = (a, b, t) => a + (b - a) * t
export function smooth(a, b, n) {
  const t = clamp((n - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export function random(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export const routes = [
  'Wolf Pass',
  'Dune Sea',
  'Black Fir Forest',
  'Granite Ridge',
  'Flooded Valley',
  'Amber Woods',
]
export const tireNames = ['Road', 'All-terrain', 'Mud terrain', 'Studded winter']
export const tireTypes = [
  { mud: 0.86, snow: 0.85, ice: 0.78, frozen: 0.79, clean: 0.004 },
  {
    gravel: 1.16,
    rock: 1.19,
    mud: 1.15,
    sand: 1.14,
    grass: 1.13,
    snow: 1.02,
    leaves: 1.1,
    clean: 0.014,
  },
  { mud: 1.62, grass: 1.19, water: 1.16, rock: 1.06, ice: 0.76, sand: 0.92, road: 0.91, clean: 0.065 },
  { snow: 1.48, ice: 1.84, frozen: 1.62, leaves: 1.15, rock: 0.95, mud: 0.9, sand: 0.91, clean: 0.009 },
]
export function capabilities(crew, level) {
  const all = (fn) => crew.length > 0 && crew.every(fn)
  const start = level === 0
  const healthy = (b) => (b.engine ?? 100) > 45 && (b.drive ?? 100) > 40 && (b.minTire ?? 100) > 25
  const deep =
    !start && all((b) => b.rubber === 2 && (b.suv || (b.diff && (b.power || b.auto))) && healthy(b))
  const rough = all((b) => b.susp || b.suv || b.rubber === 1)
  const rescue = crew.some((b) => b.winch || b.strap) && crew.length > 1
  const capable = all((b) => (b.suv || b.auto || b.power || b.diff) && b.rubber > 0 && healthy(b))
  return {
    deep,
    rough,
    rescue,
    capable,
    mud: start ? 0.12 : deep ? 0.95 : all((b) => b.rubber === 1 || b.rubber === 2) ? 0.47 : 0.24,
    snow: !start && all((b) => b.rubber === 3 && healthy(b)) ? 0.78 : 0.22,
    ford: all((b) => b.suv) ? 0.65 : rescue ? 0.44 : 0.31,
  }
}
export function mountain(level = 0, crew = [{}]) {
  const map = level % 6,
    end = [880, 910, 940, 990, 960, 925][map],
    profile = capabilities(crew, level)
  function center(s) {
    const t = max(s - 9, 0)
    return (
      smooth(0, 33, t) *
      (14 * sin(t / (26 - map)) +
        10 * sin(t / (41 + map * 4)) +
        smooth(100, 185, s) * (map === 3 ? 8 : 5) * sin(t / (14 - map * 0.7)))
    )
  }
  const grade = [0.088, 0.065, 0.066, 0.132, 0.044, 0.081][map]
  const altitude = (s) =>
    grade * max(0, s - 11) +
    smooth(10, 65, s) * [2, 3.8, 2, 3.5, 1.3, 2.4][map] * sin(s / (map === 1 ? 24 : 31)) +
    (map === 3 ? 7 : 3) * smooth(190, 221, s) +
    (map === 3 ? 9 : 3) * smooth(453, 495, s) +
    (map === 3 ? 7 : 3) * smooth(665, 702, s) -
    grade * max(0, s - end + 12)
  const caution = (s) => (s > 445 && s < 555) || (s > end - 132 && s < end - 54)
  const ridge = (s) =>
    (smooth(415, 465, s) * (1 - smooth(541, 591, s)) +
      smooth(end - 158, end - 117, s) * (1 - smooth(end - 63, end - 20, s))) *
    (map === 3 ? 1 : map === 0 ? 0.73 : 0.28)
  const hazards = [139, 227, 331, 380, 486, 608, 660, end - 96]
  // Right-hand service tracks split and rejoin over a raised, firmer shoulder.
  const fork = (s) => {
    let v = 0
    for (const z of hazards) if (abs(s - z) < 39) v = max(v, 1 - smooth(13, 39, abs(s - z)))
    return v
  }
  const width = (s) => 3.86 + 8 * (1 - smooth(6, 23, s)) - 1.55 * ridge(s) + 4 * smooth(end - 25, end, s)
  const offset = (x, s) => x - center(s)
  const bypass = (x, s) => fork(s) > 0.08 && abs(offset(x, s) - 6.3 * fork(s)) < 2.1
  function height(x, s) {
    const d = offset(x, s),
      a = abs(d),
      r = ridge(s),
      f = fork(s),
      edge = max(0, a - width(s) - (d > 0 ? 6.1 * f : 0))
    const bumpy =
      smooth(8, 40, s) *
      (0.028 * sin(2 * x + s * 1.6) + 0.036 * cos(x * 2 - s * 0.72) + 0.012 * sin(s * 4.3)) *
      (map === 3 ? 1.38 : 0.75)
    const dunes =
      map === 1
        ? (0.48 * sin(x * 0.32 + s * 0.13) + 0.29 * sin(s * 0.27)) * smooth(30, 75, s) +
          smooth(1, 18, edge) * (4 + 3 * sin(x * 0.14 + s * 0.07) + 2 * cos(x * 0.21 - s * 0.19))
        : 0
    const hills =
      map === 1
        ? 0.06
        : (0.35 + 0.24 * sin(0.14 * s + x * 0.074) + 0.14 * sin(s * 0.41 + x * 0.21)) * (1 - r) +
          r * (d > 0 ? -1.65 : 0.83)
    return (
      altitude(s) +
      bumpy +
      dunes +
      edge * hills * (0.24 + 0.76 * smooth(22, 76, s)) +
      smooth(0, 5, edge) * (0.34 * sin(x * 1.3 + s * 0.38) + 0.22 * cos(s * 0.88 - x * 1.5)) -
      max(0, edge - 15) * 1.1 -
      0.12 * smooth(1.7, 3.8, a) -
      max(0, -s - 12) * 0.68 +
      smooth(1.9, 5.3, d) * f * 0.63 +
      smooth(0, 1, f) * 0.32 * max(0, 1 - abs(d - 3.54)) ** 2
    )
  }
  function base(x, s) {
    const d = offset(x, s)
    if (bypass(x, s)) return 'gravel'
    if (abs(d) > width(s) + 0.35) return ['snow', 'sand', 'grass', 'rock', 'grass', 'leaves'][map]
    if (s < 28) return 'road'
    if (map === 1) return s > 70 ? 'sand' : 'gravel'
    if (map === 3) return s > 140 && sin(s * 0.046) < 0.53 ? 'rock' : 'gravel'
    const patch = abs(s - 139) < 7 || abs(s - 331) < 5
    if (map === 0) {
      if (patch) return 'mud'
      if (abs(s - 608) < 13 || abs(s - (end - 96)) < 8) return 'ice'
      return s > 535 ? 'snow' : s > 387 ? 'rock' : 'gravel'
    }
    if (patch || abs(s - 486) < 12 || abs(s - 608) < 11 || (map === 2 && abs(s - 227) < 14)) return 'mud'
    if (map === 5) return s > 60 && sin(s * 0.056) < 0.6 ? 'leaves' : 'gravel'
    return sin(s * 0.055) > 0.66 ? 'grass' : 'gravel'
  }
  return {
    level,
    center,
    altitude,
    height,
    caution,
    ridge,
    base,
    offset,
    width,
    end,
    map,
    profile,
    hazards,
    bypass,
    fork,
  }
}
export const surfaces = {
  water: ['Ford', 0.68, 0.041],
  leaves: ['Leaves', 0.64, 0.044],
  road: ['Asphalt', 1, 0.016],
  gravel: ['Gravel', 0.84, 0.038],
  mud: ['Mud', 0.84, 0.023],
  sand: ['Sand', 0.69, 0.068],
  rock: ['Rock', 0.91, 0.042],
  grass: ['Grass', 0.61, 0.056],
  snow: ['Snow', 0.78, 0.04],
  ice: ['Ice', 0.4, 0.012],
  frozen: ['Frost', 0.46, 0.025],
}
const mapTemperatures = [0, 0, 14, 7, 18, 9]
const phases = [
  [0, 0, 0.24, 0.14],
  [0.92, 0, 0.46, 0.54],
  [0.1, 0, 0.92, 0.3],
  [0, 0.57, 0.45, 0.52],
  [0, 1, 1, 1],
  [0, 0.12, 0.17, 0.22],
]
export function weather(t, s, map = 0, out = {}) {
  const i = Math.floor(t / 65) % 6,
    f = smooth(0.56, 1, (t / 65) % 1)
  const a = phases[i],
    b = phases[(i + 1) % 6]
  let rain = mix(a[0], b[0], f),
    snow = mix(a[1], b[1], f)
  const fog = mix(a[2], b[2], f),
    wind = mix(a[3], b[3], f)
  out.dust = 0
  if (map === 1) {
    const dust = smooth(0.55, 1, fog)
    out.temp = 35 + 8 * sin(t * 0.022)
    out.snow = out.rain = 0
    out.dust = dust
    out.wind = 0.34 + wind * 0.93
    out.fog = 0.12 + dust * 0.85
    out.name = dust > 0.4 ? 'Sandstorm' : 'Heatwave'
    return out
  }
  if (map > 1) {
    rain = clamp(rain + snow * 0.9 + (map === 4 ? 0.36 : map === 2 ? 0.2 : 0.04))
    out.temp = mapTemperatures[map] - rain * 4
    out.snow = 0
    out.rain = rain
    out.fog = fog
    out.wind = wind
    out.name = rain > 0.6 ? 'Downpour' : fog > 0.65 ? 'Fog' : rain > 0.22 ? 'Rain' : 'Cloudy'
    return out
  }
  const cold = smooth(320, 600, s)
  snow += rain * cold
  rain *= 1 - cold
  const temp = 2 - 10 * cold - 6 * snow - 2 * fog
  out.rain = rain
  out.snow = max(snow, cold * 0.22)
  out.fog = fog
  out.wind = wind * (0.78 + 0.22 * sin(t * 1.3))
  out.temp = temp
  out.name =
    snow > 0.76
      ? 'Blizzard'
      : snow > 0.24 || cold > 0.7
        ? 'Snowfall'
        : rain > 0.3
          ? 'Rain'
          : fog > 0.65
            ? 'Fog'
            : 'Partly cloudy'
  return out
}
// Weather changes with altitude on the winter pass. Other regions share one storm front.
export const localWeather = (time, s, map, out) =>
  weather(time + (map === 0 ? max(0, s - 20) * 0.163 : 0), s, map, out)
export const wheels = [
  [-0.893, 1.18],
  [0.893, 1.18],
  [-0.893, -1.18],
  [0.893, -1.18],
]
export function vehicle() {
  return {
    x: 0,
    s: 0,
    y: 0.36,
    vx: 0,
    vs: 0,
    vy: 0,
    yaw: 0,
    spin: 0,
    pitch: 0,
    roll: 0,
    steer: 0,
    gear: 1,
    rpm: 900,
    clutch: 0,
    lug: 0,
    hold: 0,
    acc: 0,
    shift: 0,
    temp: 68,
    engine: 100,
    tank: 100,
    frame: 100,
    fuel: 100,
    tires: [100, 100, 100, 100],
    kit: false,
    spare: false,
    can: false,
    mud: 0,
    snow: 0,
    slip: 0,
    impact: 0,
    stalled: false,
    ground: true,
    contacts: [],
    speed: 0,
    travel: 0,
    fall: 0,
    tilt: 0,
    gearbox: 100,
    suspension: 100,
    steering: 100,
    radiator: 100,
    battery: 100,
    drive: 100,
    lamps: 100,
    strap: false,
    jack: false,
    aid: false,
    water: 0,
    skid: 0,
    shock: 0,
    dent: [0, 0, 0, 0],
    wheelSlip: [0, 0, 0, 0],
  }
}
export const gears = ['R', 'N', '1', '2', '3', '4', '5']
export function shift(p, g, build) {
  if (!Number.isInteger(g) || g === p.gear || g < -1 || g > (build.auto ? 2 : 5)) return
  if (Math.sign(g) * p.speed < -1.6) return
  p.lug = 0
  p.gear = g
  p.shift = 0.32 + (100 - p.gearbox) * 0.009
  p.clutch = 1
}
export function hit(p, force, index, build) {
  if (p.impact > 0.1 || force < 1.6) return
  p.impact = 0.65
  const damage = (force * 2.7) / (1 + 0.38 * (build.susp || 0))
  p.frame = max(0, p.frame - damage)
  p.tires[index] = max(0, p.tires[index] - damage * 1.8)
  p.shock = clamp(force / 12)
  p.dent[index] = clamp(p.dent[index] + damage / 90)
  const harm = (key, n) => (p[key] = max(0, p[key] - max(0, damage - 4) * n))
  harm('suspension', 0.77)
  harm('drive', 0.32)
  if (index < 2) {
    harm('radiator', 1.22)
    harm('steering', 0.8)
    harm('lamps', 1.7)
    harm('battery', 0.45)
  } else harm('gearbox', 0.62)
  if (index < 2) p.engine = max(0, p.engine - damage * 0.66)
  else p.tank = max(0, p.tank - damage * 1.4)
}
// Impulse at an oriented contact. Dimensions match the sill and bumper envelopes in models.js.
export const mass = (b) => (b.suv ? 1860 : 1120)
export const halfWidth = 1.025,
  halfLength = 2.04
function axes(p) {
  const x = sin(p.yaw),
    s = cos(p.yaw)
  return [
    [s, -x],
    [x, s],
  ]
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
function impulse(p, b, n, depth, point, q, c) {
  const lever = (o) => (point[1] - o.s) * n[0] - (point[0] - o.x) * n[1]
  const u = lever(p),
    v = q ? lever(q) : 0,
    im = 1 / mass(b),
    jm = q ? 1 / mass(c) : 0
  const velocity = (o, l) => o.vx * n[0] + o.vs * n[1] + o.spin * l
  const closing = velocity(p, u) - (q ? velocity(q, v) : 0)
  const j =
    (max(0, -closing) * (1 + (closing < -3 ? 0.075 : 0))) / (im + jm + (u * u * im + v * v * jm) / 1.74)
  function apply(o, build, w, l, sign) {
    const move = (sign * w * max(0, depth - 0.001)) / (im + jm)
    o.x += move * n[0]
    o.s += move * n[1]
    o.vx += sign * j * w * n[0]
    o.vs += sign * j * w * n[1]
    o.spin = clamp(o.spin + (sign * l * j * w) / 1.74, -2.5, 2.5)
    const delta = [point[0] - o.x, point[1] - o.s],
      [side, forward] = axes(o)
    const corner = (dot(delta, forward) < 0 ? 2 : 0) + (dot(delta, side) > 0 ? 1 : 0)
    hit(o, j * w, corner, build)
  }
  apply(p, b, im, u, 1)
  if (q) apply(q, c, jm, v, -1)
}
export function collideCars(p, b, q, c) {
  if (abs(p.x - q.x) > 4.7 || abs(p.s - q.s) > 4.7 || abs(p.y - q.y) > 1.65) return false
  const a = axes(p),
    d = axes(q),
    delta = [p.x - q.x, p.s - q.s]
  const radius = (basis, n) => abs(dot(basis[0], n)) * halfWidth + abs(dot(basis[1], n)) * halfLength
  let depth = Infinity,
    n
  for (const axis of [...a, ...d]) {
    const sep = dot(delta, axis),
      overlap = radius(a, axis) + radius(d, axis) - abs(sep)
    if (overlap <= 0) return false
    if (overlap < depth) {
      depth = overlap
      n = sep < 0 ? [-axis[0], -axis[1]] : axis
    }
  }
  const tangent = [-n[1], n[0]],
    ra = radius(a, tangent),
    rd = radius(d, tangent),
    t = dot(delta, tangent)
  const slide = (max(-ra, -t - rd) + min(ra, -t + rd)) * 0.5,
    along = depth * 0.5 - radius(a, n)
  impulse(
    p,
    b,
    n,
    depth,
    [p.x + n[0] * along + tangent[0] * slide, p.s + n[1] * along + tangent[1] * slide],
    q,
    c
  )
  return true
}
export function collision(p, o, b) {
  if (abs(p.s - o.s) > o.r + 2.4 || abs(p.x - o.x) > o.r + 2.4) return
  if (o.low) {
    if (abs(p.x - o.x) < o.r && abs(p.s - o.s) < 0.38 && abs(p.speed) > 7)
      hit(p, abs(p.speed) * 0.38, 2, b)
    return
  }
  const [a, d] = axes(p),
    delta = [o.x - p.x, o.s - p.s]
  const x = dot(delta, a),
    z = dot(delta, d)
  let dx = clamp(x, -halfWidth, halfWidth) - x,
    dz = clamp(z, -halfLength, halfLength) - z
  let len = hypot(dx, dz),
    depth = o.r - len
  if (depth <= 0) return
  if (!len) {
    if (halfWidth - abs(x) < halfLength - abs(z)) {
      dx = x > 0 ? -1 : 1
      depth += halfWidth - abs(x)
    } else {
      dz = z > 0 ? -1 : 1
      depth += halfLength - abs(z)
    }
    len = 1
  }
  const n = [(dx * a[0] + dz * d[0]) / len, (dx * a[1] + dz * d[1]) / len]
  impulse(p, b, n, depth, [o.x + n[0] * o.r, o.s + n[1] * o.r])
}
export const defaults = {
  susp: 0,
  power: 0,
  rubber: 0,
  diff: 0,
  auto: 0,
  winch: 0,
  suv: 0,
  credits: 0,
  level: 0,
}
const manualRatios = [3.6, 0, 3.9, 2.38, 1.58, 1.11, 0.85],
  autoRatios = [4.2, 0, 5.6]
const wheelForces = new Float64Array(4)
export function step(p, k, dt, world, build, air, ground, pull = { x: 0, s: 0 }) {
  const sn = sin(p.yaw),
    cs = cos(p.yaw),
    v = p.vx * sn + p.vs * cs,
    side = p.vx * cs - p.vs * sn
  p.speed = v
  p.travel += abs(v) * dt
  p.impact = max(0, p.impact - dt)
  p.shock *= exp(-dt * 7)
  const tire = tireTypes[build.rubber] ?? tireTypes[0]
  const target =
    (((+!!k.KeyD - !!k.KeyA) * 0.61) / (1 + abs(v) * 0.072)) * (0.58 + p.steering * 0.0042) +
    0.052 * (1 - p.steering / 100)
  p.steer = mix(p.steer, target, 1 - exp(-6 * dt))
  const contacts = p.contacts
  for (let i = 0; i < 4; i++) {
    const x = wheels[i][0],
      s = wheels[i][1],
      q = (contacts[i] ??= {})
    const a = p.x + x * cs + s * sn,
      b = p.s + s * cs - x * sn
    const { h, type, depth, water = 0, current = 0 } = ground(a, b, q)
    const flat = p.tires[i] <= 0
    const load = clamp(
      1 +
        (i % 2 ? -1 : 1) * p.spin * v * 0.042 +
        (i < 2 ? 1 : -1) * (0.17 - p.pitch * 0.56 - (p.acc || 0) * 0.043),
      0.25,
      1.8
    )
    const grip =
      surfaces[type][1] *
      (tire[type] || 1) *
      (type === 'mud' ? 1 - 0.44 * depth : 1) *
      (0.67 + 0.33 * min(1, p.tires[i] / 42)) *
      (flat ? 0.26 : 1) *
      (1 - p.mud * 0.09) *
      (1 - air.rain * (type === 'rock' ? 0.38 : type === 'ice' ? tune.wetIce : 0.16)) *
      (1 - 0.18 * depth)
    q.x = a
    q.s = b
    q.h = h - (flat ? 0.18 : 0)
    q.grip = grip
    q.load = load
    q.type = type
    q.depth = depth
    q.water = water
    q.current = current
  }
  p.water = contacts.reduce((sum, q) => sum + q.water, 0) / 4
  const flow = contacts.reduce((sum, q) => sum + q.current, 0) / 4
  if (p.water > (build.suv ? 0.79 : 0.55)) {
    p.engine = max(0, p.engine - dt * (p.water - 0.45) * 12)
    p.battery = max(0, p.battery - dt * 7)
    if (p.water > (build.suv ? 0.96 : 0.74)) p.stalled = true
  }
  const a = contacts[0].h,
    b = contacts[1].h,
    c = contacts[2].h,
    d = contacts[3].h,
    floor = (a + b + c + d) / 4 + 0.36 + (build.suv ? 0.08 : 0)
  // Cross-axle articulation unloads opposite wheels as the suspension runs out of travel.
  const twist = (a + d - b - c) / 4
  contacts.forEach((q, i) => {
    const compression = twist * (i === 0 || i === 3 ? 1 : -1)
    q.load *= clamp(1 + compression / (0.24 + 0.03 * build.susp), 0, 1.9)
  })
  const pitch = Math.atan((a + b - c - d) / 4.72),
    roll = Math.atan((a + c - b - d) / 3.572)
  p.ground = p.y - floor < 0.19
  if (p.ground) {
    if (p.vy < -3.2) hit(p, -p.vy, 2, build)
    const spring = (145 + build.susp * 27) * (0.55 + 0.0045 * p.suspension)
    p.vy += ((floor - p.y) * spring - p.vy * (2 * Math.sqrt(spring) * tune.springDamping)) * dt
    if (p.y < floor - 0.09) {
      p.y = floor - 0.09
      p.vy = max(0, p.vy)
    }
    p.pitch = mix(p.pitch, pitch + (p.acc || 0) * 0.006 + p.shock * 0.09, 1 - exp(-8 * dt))
    p.roll = mix(
      p.roll,
      roll +
        clamp(
          (p.spin * v * (0.024 - p.suspension * 0.00008)) /
            (1 + 0.14 * build.susp + (build.rubber === 1 ? 0.18 : 0)),
          -0.21,
          0.21
        ),
      1 - exp(-7 * dt)
    )
  } else {
    p.vy -= 9.81 * dt
    p.pitch -= 0.42 * dt
  }
  p.y += p.vy * dt
  p.tilt = max(0, p.tilt + dt * (p.ground && abs(p.roll) > tune.rollLimit ? 1 : -2))
  const throttle = k.KeyW && p.engine > 0 && p.fuel > 0 && !p.stalled ? (k.KeyF ? 0.48 : 1) : 0
  p.gas = mix(p.gas || 0, throttle, 1 - exp(-4.3 * dt))
  p.shift = max(0, p.shift - dt)
  const assisted = build.auto || k.assist
  // Pedal release is rate limited. Torque follows a smooth bite through the middle of travel.
  const assistPedal = assisted && p.gear ? (1 - smooth(0.1, 1.9, abs(v))) * (1 - p.gas * 0.94) : 0
  p.clutch =
    k.KeyQ || p.leverHeld || p.stalled
      ? 1
      : max(assistPedal, clamp(p.shift / 0.32), p.clutch - dt / tune.clutchRelease)
  const bite = 1 - smooth(tune.biteStart, tune.biteEnd, p.clutch)
  const ratio = build.auto
    ? p.gear === 2
      ? clamp(35 / (abs(v) + 3), 1.25, 3.7)
      : autoRatios[p.gear + 1]
    : manualRatios[p.gear + 1]
  const coupled = abs(v) * ratio * 106
  const free = tune.idle + p.gas * 5600
  const loaded =
    p.ground &&
    p.gear !== 0 &&
    bite > 0.94 &&
    !assisted &&
    (p.gear >= 3 ||
      (p.gear === 2 && p.gas > 0.4) ||
      ((k.Space || k.KeyS) && p.gas > 0.45) ||
      sin(pitch) * Math.sign(p.gear) > 0.26)
  const wheelRPM = max(0, v * Math.sign(p.gear)) * ratio * 106 + p.slip * 2150
  const governed = loaded ? wheelRPM : max(tune.idle + p.gas * 850, wheelRPM)
  const rpm = mix(free, governed, p.gear ? bite : 0)
  p.rpm = mix(
    p.rpm,
    p.stalled || p.engine <= 0 || !p.fuel ? 0 : min(build.auto ? 4950 : 6900, rpm),
    1 - exp(-8 * dt)
  )
  const heat = p.rpm > 5000 && p.gas > 0.45 && !build.auto
  p.temp = clamp(
    p.temp +
      dt *
        (heat ? (p.gear === 1 ? 3.9 : 1.55) : 0.06 * (78 + air.temp * 0.54 - p.temp) - 0.025 * abs(v)),
    25,
    148
  )
  p.temp += dt * p.gas * ((100 - p.radiator) * 0.036 + max(0, air.temp - 30) * 0.058)
  if (p.temp > 112) p.engine = max(0, p.engine - dt * (p.temp - 112) * 0.17)
  p.fuel = max(0, p.fuel - dt * (0.018 + p.gas * 0.19 + max(0, 65 - p.tank) * 0.045))
  p.lug = loaded && p.rpm < tune.stall ? p.lug + dt : 0
  if (p.lug > tune.lugTime) p.stalled = true
  if (coupled > 7400 && p.clutch < 0.1) p.gearbox = max(0, p.gearbox - 11 * dt)
  const torque =
    (0.35 + 0.0065 * p.drive) *
    (0.56 + 0.0044 * p.gearbox) *
    (1 - 0.48 * smooth(105, 138, p.temp)) *
    (0.75 + (0.25 * p.engine) / 100) *
    (0.66 + 0.39 * sin(clamp(p.rpm / 6800) * Math.PI)) *
    (build.suv ? 1.32 : 1) *
    (1 + 0.16 * build.power)
  const force =
    p.stalled || !p.engine || !p.frame || !p.fuel
      ? 0
      : Math.sign(p.gear) * ratio * 1.72 * torque * p.gas * bite * (1 - smooth(6100, 6800, coupled))
  const traction = wheelForces
  for (let i = 0; i < 4; i++) traction[i] = contacts[i].grip * contacts[i].load * 2.45
  // The open differential is limited by the tire with less grip.
  const axle = (l, r) => mix(2 * min(l, r), l + r, build.diff ? 0.94 : 0.18)
  const cap = build.suv
    ? axle(traction[0], traction[1]) + axle(traction[2], traction[3])
    : axle(traction[0], traction[1])
  const drive = clamp(force, -cap, cap)
  p.slip = mix(p.slip, clamp((abs(force) - cap) / 5), dt * 6)
  const grip = traction.reduce((m, v) => m + v, 0) / 4 / 2.45
  let drag = 0,
    mud = 0
  contacts.forEach((q, i) => {
    const clog = q.type === 'mud' ? (build.rubber === 2 ? 0.35 : 1) * q.depth * q.depth * 0.42 : 0
    drag += surfaces[q.type][2] * 2.45 + q.depth * (build.rubber === 2 ? 0.09 : 0.18) + clog
    p.wheelSlip[i] = mix(
      p.wheelSlip[i],
      build.suv || i < 2 ? p.slip * clamp(1.05 - q.grip * 0.36, 0, 1) : 0,
      dt * 12
    )
    if (q.type === 'mud') mud += 0.25
    p.tires[i] = max(
      0,
      p.tires[i] - dt * (abs(v) * 0.003 + (i < 2 ? p.slip * 0.19 : 0) + (k.Space ? abs(v) * 0.02 : 0))
    )
  })
  p.mud = clamp(
    p.mud +
      dt *
        (mud * (abs(v) + p.slip) * 0.033 * (build.rubber === 2 ? 0.36 : 1) -
          tire.clean * min(1, abs(v) * 0.3) -
          air.rain * 0.043 -
          p.water * 0.09)
  )
  p.snow = clamp(p.snow + dt * (air.snow * 0.018 - air.rain * 0.03 - max(0, air.temp) * 0.003))
  p.skid = clamp(
    abs(side) * 0.35 + (k.Space ? abs(v) * 0.08 : 0) + (k.KeyS ? max(0, 0.63 - grip) * abs(v) * 0.25 : 0)
  )
  let forward = v,
    lateral = side
  if (p.ground) {
    if (assisted && abs(v) < 0.12 && (k.KeyS || k.Space)) p.hold = tune.hillHold
    else p.hold = max(0, p.hold - dt)
    const brake = k.KeyS ? tune.serviceBrake : k.Space ? tune.rearBrake : 0
    const acc = drive - p.water * (0.46 * v + 0.04 * v * abs(v)) - 9.81 * sin(pitch) - 0.005 * v * abs(v)
    if (assisted && p.hold > 0 && acc * Math.sign(p.gear) < 0 && abs(v) < 0.12) forward = 0
    else forward += acc * dt
    const resistance = drag + grip * brake + (p.gear ? bite * (1 - p.gas) * ratio * 0.21 : 0)
    forward -= clamp(forward, -resistance * dt, resistance * dt)
    lateral += 9.81 * sin(roll) * dt
    const limit = grip * 10 * (k.Space ? 0.45 : 1) * (1 - 0.25 * p.slip) * dt
    lateral -= clamp(lateral, -limit, limit)
    p.acc = mix(p.acc, clamp((forward - v) / dt, -12, 12), 1 - exp(-tune.transferRate * dt))
    const desired =
      (v * Math.tan(p.steer)) / 2.36 + (p.tires[0] <= 0 ? -0.15 : p.tires[1] <= 0 ? 0.15 : 0)
    p.spin = mix(p.spin, desired * (k.Space ? 1.32 : 1), 1 - exp(-dt * grip * 8))
  }
  p.vx = sn * forward + cs * lateral + dt * (pull.x + flow + air.wind ** 2 * 0.035 * abs(v))
  p.vs = cs * forward - sn * lateral + dt * (pull.s - p.water * 0.97)
  p.yaw += p.spin * dt
  p.x += p.vx * dt
  p.s += p.vs * dt
  const off = abs(world.offset(p.x, p.s)) - world.width(p.s)
  if (
    off > 14 ||
    p.s < -20 ||
    p.s > world.end + 17 ||
    p.tilt > tune.rollTime ||
    p.y < world.altitude(p.s) - 6
  )
    p.fall = dt
}
