import {
  localWeather,
  mass,
  vehicle,
  shift,
  defaults,
  mountain,
  weather,
  capabilities,
  step,
  collision,
  collideCars,
  clamp,
  sin,
  cos,
  hypot,
  abs,
  min,
  max,
} from './sim.js'
import { driving, styleFor } from './tuning.js'
import { terrain } from './terrain.js'
export const inventory = ['spare', 'can', 'kit', 'strap', 'jack', 'aid']
export const itemNames = {
  spare: 'Spare tire',
  can: 'Fuel can',
  kit: 'Tools',
  strap: 'Tow strap',
  jack: 'Jack',
  aid: 'Emergency kit',
}
export const parts = {
  engine: 'Engine',
  frame: 'Chassis',
  tank: 'Tank',
  gearbox: 'Transmission',
  suspension: 'Suspension',
  steering: 'Steering',
  radiator: 'Radiator',
  battery: 'Battery',
  drive: 'Drivetrain',
  lamps: 'Lights',
}
export const dist = (a, b) => hypot(a.x - b.x, a.s - b.s)
export function closestDrop(u, drops) {
  let closest,
    limit = 1.65
  for (const item of drops) {
    const d = dist(u, item)
    if (d < limit) {
      closest = item
      limit = d
    }
  }
  return closest
}
export function supply(i) {
  const dx = ((i % 3) - 1) * 1.13,
    dz = i < 3 ? 0 : 1.55
  return { x: 5.65 + dx * cos(0.32) - dz * sin(0.32), s: 5.65 - dx * sin(0.32) - dz * cos(0.32) }
}
export function normalize(build = {}) {
  const b = { ...defaults }
  for (const key of ['power', 'susp', 'auto', 'winch', 'suv', 'diff', 'rubber'])
    b[key] = clamp(
      Number.isFinite(build[key]) ? Math.trunc(build[key]) : Number(build[key] === true),
      0,
      ['power', 'susp'].includes(key) ? 4 : key === 'rubber' ? 3 : 1
    )
  b.level = Number.isSafeInteger(build.level) && build.level >= 0 ? build.level : 0
  b.style = styleFor(build.style, b.suv)
  return b
}
export function createRoom(level = 0, seed = 0) {
  const route = mountain(level),
    world = terrain(route),
    players = new Map(),
    cars = new Map()
  const drops = [],
    list = [],
    climate = {},
    conditions = {},
    parked = { Space: true, KeyQ: true }
  let time = 0,
    tick = 0,
    nextDrop = 1
  function profile() {
    const crew = [...cars.values()].map((p) => ({
      ...p.build,
      engine: p.engine,
      drive: p.drive,
      minTire: min(...p.tires),
      strap: p.strap,
    }))
    // A repeat winter expedition can use deeper snow until a first-time driver joins.
    const expedition = level === 0 && crew.every((b) => b.level >= 6) ? 6 : level
    Object.assign(route.profile, capabilities(crew, expedition))
  }
  function join(id, build) {
    if (players.size >= 8) return
    const player = {
      id,
      seat: id,
      keys: {},
      yaw: 0,
      carry: null,
      used: [],
      help: false,
      paused: false,
      selected: 0,
    }
    const p = { ...vehicle(), id, driver: id, build: normalize(build), lights: true }
    for (const key of Object.keys(parts))
      if (Number.isFinite(build.damage?.[key])) p[key] = clamp(build.damage[key], 0, 100)
    p.tires = p.tires.map((v, i) =>
      Number.isFinite(build.damage?.tires?.[i]) ? clamp(build.damage.tires[i], 0, 100) : v
    )
    for (let j = 0; j < 20; j++) {
      p.x = [0, -3.65, 3.65, -7.3, 7.3][j % 5]
      p.s = -Math.floor(j / 5) * 5.5
      if ([...cars.values()].every((o) => abs(o.x - p.x) > 3 || abs(o.s - p.s) > 5)) break
    }
    players.set(id, player)
    cars.set(id, p)
    list.push(p)
    profile()
    return player
  }
  function leave(id) {
    const u = players.get(id),
      own = cars.get(id)
    if (!u) return
    const driving = cars.get(u.seat)
    if (driving) driving.driver = null
    if (own.driver) {
      const guest = players.get(own.driver)
      if (guest && !exit(guest, own))
        Object.assign(guest, {
          seat: null,
          x: own.x,
          s: own.s,
          yaw: own.yaw,
          keys: {},
          transition: time,
        })
    }
    players.delete(id)
    cars.delete(id)
    list.splice(list.indexOf(own), 1)
    profile()
  }
  function nearest(u, limit = 3.25) {
    let best
    for (const p of cars.values())
      if (dist(u, p) < limit) {
        best = p
        limit = dist(u, p)
      }
    return best
  }
  function exit(u, p) {
    for (const [side, forward] of [
      [-1.6, 0],
      [1.6, 0],
      [0, -2.62],
      [0, 2.62],
    ]) {
      const x = p.x + cos(p.yaw) * side + sin(p.yaw) * forward,
        s = p.s - sin(p.yaw) * side + cos(p.yaw) * forward
      if (
        [...cars.values()].some((q) => q !== p && dist(q, { x, s }) < 1.46) ||
        world.near(s).some((o) => dist(o, { x, s }) < o.r + 0.24)
      )
        continue
      Object.assign(u, { seat: null, x, s, yaw: p.yaw, keys: {}, transition: time })
      p.driver = null
      p.leverHeld = false
      return true
    }
    return false
  }
  function action(u, msg) {
    const p = cars.get(u.seat),
      other = p || nearest(u),
      own = cars.get(u.id)
    if (!own || (u.paused && msg.type !== 'input')) return
    if (msg.type === 'input') {
      u.keys = Object.fromEntries(
        ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyF', 'Space', 'run', 'assist'].map((k) => [
          k,
          !!msg.keys?.[k],
        ])
      )
      u.paused = !!msg.paused
      if (Number.isFinite(msg.yaw)) u.yaw = clamp(msg.yaw, -1e5, 1e5)
      if (p) p.leverHeld = !!msg.lever
      return
    }
    if (msg.type === 'seat') {
      if (p) {
        if (hypot(p.vx, p.vs) > 0.65) return 'Stop first'
        if (!exit(u, p)) return 'Doors blocked'
      } else {
        if (!other) return 'Move closer to a vehicle'
        if (other.result || other.fall) return 'Vehicle unavailable'
        if (other.driver) return 'Seat occupied'
        if (u.carry) return 'Stow your equipment first'
        if (hypot(other.vx, other.vs) > 0.7) return 'Vehicle in motion'
        u.seat = other.id
        u.keys = {}
        other.driver = u.id
        u.transition = time
      }
      return
    }
    if (msg.type === 'help') {
      own.help = !own.help
      return own.help ? 'SOS sent' : 'SOS canceled'
    }
    if (msg.type === 'light' && p) {
      p.lights = !p.lights
      return
    }
    if (msg.type === 'shift' && p) {
      const g = Number.isInteger(msg.gear) ? msg.gear : p.gear + Math.sign(msg.delta || 0)
      shift(p, g, p.build)
      return
    }
    if (msg.type === 'rope' && other) {
      if (other.hook) {
        other.hook = null
        return 'Tow line detached'
      }
      if (route.caution(other.s)) return 'No anchors here'
      const buddy = [...cars.values()].find(
        (c) => c !== other && c.help && !c.hook && dist(c, other) < 21 && !route.caution(c.s)
      )
      if (buddy && (other.strap || other.build.winch)) {
        other.hook = { id: buddy.id, strap: !other.build.winch, length: other.build.winch ? 5.3 : 6.7 }
        return 'Attached to vehicle ' + buddy.id
      }
      if (!other.build.winch) return 'Find a vehicle requesting help'
      const anchor = world.anchors
        .filter(
          (o) =>
            dist(o, other) < 23 &&
            dist(o, other) > 2.6 &&
            (o.x - other.x) * sin(other.yaw) + (o.s - other.s) * cos(other.yaw) > dist(o, other) * 0.35
        )
        .sort((a, b) => dist(a, other) - dist(b, other))[0]
      if (!anchor) return 'No anchor ahead'
      other.hook = { x: anchor.x, s: anchor.s, length: 2 }
      return 'Winch attached'
    }
    if (p) {
      if (msg.type === 'use' && p.stalled) {
        if (!p.engine || !p.fuel) return 'Check the engine and fuel'
        if (!p.battery || p.water > 0.5) return 'Check battery and water depth'
        p.stalled = false
        p.lug = 0
        p.rpm = driving.idle
        p.clutch = 1
        p.shift = 0.45
        return 'Engine restarted'
      }
      return
    }
    if (msg.type === 'drop' && u.carry) {
      const x = u.x + 0.58 * sin(u.yaw),
        s = u.s + 0.58 * cos(u.yaw)
      drops.push({ x, s, key: u.carry, id: nextDrop++ })
      u.carry = null
      return 'Item dropped'
    }
    if (msg.type === 'use' && !u.carry) {
      const drop = closestDrop(u, drops)
      if (drop) {
        u.carry = drop.key
        drops.splice(drops.indexOf(drop), 1)
        return itemNames[u.carry]
      }
      const index = available(u)
      if (index >= 0) {
        u.carry = inventory[index]
        u.used.push(index)
        return itemNames[u.carry] + ' · carry to a vehicle'
      }
    }
    if (!other) return 'Move closer to the vehicle'
    if (hypot(other.vx, other.vs) > 0.7) return 'Wait for the vehicle to stop'
    if (msg.type === 'take' && !u.carry && inventory.includes(msg.key) && other[msg.key]) {
      u.carry = msg.key
      other[msg.key] = false
      return itemNames[msg.key]
    }
    if (msg.type === 'stow' && u.carry) {
      if (other[u.carry]) return 'Already on board'
      other[u.carry] = true
      u.carry = null
      profile()
      return 'Equipment stowed'
    }
    if (msg.type !== 'use' || !u.carry) return
    const key = u.carry
    if (key === 'can') {
      if (other.fuel > 99) return 'Full tank · G to stow'
      other.fuel = min(100, other.fuel + 45)
    } else if (key === 'spare') {
      if (!other.jack) return 'Mount a jack with G first'
      const worst = min(...other.tires)
      if (worst >= 99) return 'Tires in good condition'
      other.tires[other.tires.indexOf(worst)] = 100
    } else if (key === 'kit' || key === 'aid') {
      const options = key === 'aid' ? ['battery', 'radiator', 'engine'] : Object.keys(parts)
      const part = options.sort((a, b) => other[a] - other[b])[0]
      if (other[part] >= 99) return 'No damage · G to stow'
      other[part] = 100
      if (part === 'engine' || part === 'radiator') other.temp = 74
      if (part === 'frame') other.dent.fill(0)
      u.carry = null
      return parts[part] + ' · repaired'
    } else return action(u, { type: 'stow' })
    u.carry = null
    return 'Done'
  }
  function available(u) {
    let n = -1,
      d = 2.45
    for (let i = 0; i < inventory.length; i++) {
      if (u.used.includes(i)) continue
      const r = dist(u, supply(i))
      if (r < d) {
        n = i
        d = r
      }
    }
    return n
  }
  function walk(u, dt) {
    const k = u.keys,
      f = +!!k.KeyW - !!k.KeyS,
      l = +!!k.KeyD - !!k.KeyA
    const move = (dt * (u.carry ? 2.45 : k.run ? 5.1 : 3.35)) / max(1, hypot(f, l))
    const x = u.x + (sin(u.yaw) * f + cos(u.yaw) * l) * move,
      s = u.s + (cos(u.yaw) * f - sin(u.yaw) * l) * move
    if (
      s < -17 ||
      s > route.end + 8 ||
      abs(route.offset(x, s)) > route.width(s) + 11 ||
      (world.river(x, s) > 0.8 && route.map !== 0)
    )
      return
    if (
      world
        .near(s)
        .some((o) => !o.low && dist(o, { x, s }) < o.r + 0.21 && dist(o, u) >= dist(o, { x, s }))
    )
      return
    for (const p of cars.values()) {
      const a = x - p.x,
        b = s - p.s
      if (
        abs(a * cos(p.yaw) - b * sin(p.yaw)) < 1.21 &&
        abs(a * sin(p.yaw) + b * cos(p.yaw)) < 2.22 &&
        dist(p, u) >= hypot(a, b)
      )
        return
    }
    u.x = x
    u.s = s
  }
  function tow(p) {
    const h = p.hook
    if (!h) return
    const t = h.id ? cars.get(h.id) : h
    if (
      !t ||
      (h.id && !t.help) ||
      route.caution(p.s) ||
      route.caution(t.s) ||
      dist(p, t) > 31 ||
      (!h.id && dist(p, t) < 2.5)
    ) {
      p.hook = null
      return
    }
    const len = dist(p, t),
      x = (t.x - p.x) / len,
      s = (t.s - p.s) / len
    if (len <= h.length) return
    const rate = ((t.vx || 0) - p.vx) * x + ((t.vs || 0) - p.vs) * s
    const f = clamp((len - h.length) * 3.2 + rate * 1.6, 0, h.id ? 7.4 : 5.6)
    const reaction = h.id ? mass(t.build) / mass(p.build) : 1
    p.pull.x += x * f * reaction
    p.pull.s += s * f * reaction
    if (h.id) {
      t.pull.x -= x * f
      t.pull.s -= s * f
      t.towed = true
    }
  }
  function advance(dt) {
    let active = false
    for (const u of players.values())
      if (!u.paused) {
        active = true
        break
      }
    if (!active) return
    time += dt
    tick++
    if (tick % 90 === 0) profile()
    const air = weather(time, 0, route.map, climate)
    world.climate(time + seed, air, dt)
    for (const u of players.values()) if (!u.seat && !u.paused) walk(u, dt)
    for (const p of list) {
      p.pull ??= {}
      p.pull.x = p.pull.s = 0
      p.towed = false
    }
    for (const p of list) tow(p)
    for (const p of list) {
      if (p.result) continue
      if (p.fall) {
        p.fall += dt
        p.roll += dt * 3.4
        p.y += dt * (2.5 - p.fall * 6)
        if (p.fall > 1.42) p.result = 'Off the trail'
        continue
      }
      parked.Space = !p.towed && !p.hook
      const driver = players.get(p.driver),
        keys = driver && !driver.paused ? driver.keys : parked
      p.brake = !!(keys.KeyS || keys.Space)
      const localAir = localWeather(time, p.s, route.map, conditions)
      step(p, keys, dt, route, p.build, localAir, world.sample, p.pull)
      world.crack(p, p.build)
      for (const o of world.near(p.s)) collision(p, o, p.build)
      for (const o of world.hazards)
        if (o.active && abs(p.s - o.s) < 5 && (o.kind === 'slide' || o.kind === 'tree'))
          collision(p, o, p.build)
      if (p.ground && p.travel - (p.track || 0) > 0.145) {
        p.contacts.forEach(world.stamp)
        p.track = p.travel
      }
      if (!p.frame) p.result = 'Chassis destroyed'
      else if (p.s >= route.end - 1 && abs(route.offset(p.x, p.s)) < 4 && !p.fall) p.result = 'win'
      if (p.result) {
        p.vx = p.vs = p.speed = p.spin = 0
        p.hook = null
        p.help = false
        p.leverHeld = false
      }
    }
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i],
          b = list[j]
        if (!a.result && !b.result && !a.fall && !b.fall) collideCars(a, a.build, b, b.build)
      }
  }
  function snapshot() {
    return {
      time,
      seed,
      drops,
      profile: route.profile,
      broken: [...world.broken],
      cover: world.cover,
      wet: world.wet,
      cars: [...cars.values()],
      players: [...players.values()].map(({ keys, ...u }) => u),
    }
  }
  return {
    route,
    world,
    players,
    cars,
    drops,
    join,
    leave,
    action,
    advance,
    snapshot,
    nearest,
    available,
    profile,
    get time() {
      return time
    },
  }
}
