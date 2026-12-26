import test from 'node:test'
import assert from 'node:assert/strict'
import {
  vehicle,
  defaults,
  step,
  hit,
  shift,
  weather,
  mountain,
  collideCars,
  collision,
} from '../public/sim.js'
import { createRoom, supply } from '../public/session.js'
import { terrain } from '../public/terrain.js'
function run(room, n) {
  for (let i = 0; i < n; i++) room.advance(1 / 90)
}
test('first trail light mud, even in rain and from standstill', () => {
  const r = createRoom(0),
    u = r.join('a', {}),
    p = r.cars.get('a')
  let total = 0
  for (let s = 0.5; s < 880; s++) if (r.route.base(r.route.center(s), s) === 'mud') total++
  assert.equal(total, 24)
  for (const s of [135, 328]) {
    const x = r.route.center(s)
    Object.assign(p, vehicle(), {
      x,
      s,
      y: r.route.height(x, s) + 0.36,
      yaw: Math.atan2(r.route.center(s + 2) - x, 2),
    })
    const q = r.world.sample(x, s)
    assert(q.depth < 0.15)
    for (let i = 0; i < 270; i++)
      step(p, { KeyW: true }, 1 / 90, r.route, defaults, weather(70, s), r.world.sample)
    assert(p.s > s + 3, [s, p.s, p.speed].join(' '))
  }
})
test('every member gates extreme mud, regardless of join order', () => {
  const r = createRoom(2)
  r.join('a', { rubber: 2, suv: 1 })
  assert(r.route.profile.deep)
  r.join('b', { power: 4, susp: 4, winch: 1 })
  assert(!r.route.profile.deep)
  assert(r.world.sample(r.route.center(139), 139).depth < 0.3)
  r.leave('b')
  r.join('b', { rubber: 2 })
  assert(!r.route.profile.deep)
  r.leave('b')
  r.join('b', { rubber: 2, power: 1, diff: 1 })
  assert(r.route.profile.deep)
  assert.equal(r.world.sample(r.route.center(139) + 6.3, 139).type, 'gravel')
})
test('winter braking, mud grip, mud cleaning and deformation vary by equipment', () => {
  function lane(type, rubber) {
    const p = { ...vehicle(), vs: 10, mud: 0.6 },
      r = mountain()
    for (let i = 0; i < 135; i++)
      step(
        p,
        type === 'ice' ? { KeyS: true } : { KeyW: true },
        1 / 90,
        r,
        { ...defaults, rubber },
        weather(1, 0),
        () => ({ type, h: 0, depth: type === 'mud' ? 0.7 : 0 })
      )
    return p
  }
  assert(lane('ice', 3).s < lane('ice', 0).s * 0.8)
  assert(lane('mud', 2).speed > lane('mud', 0).speed)
  assert(lane('mud', 2).mud < lane('mud', 0).mud)
  const r = mountain(2),
    field = terrain(r),
    x = r.center(139),
    before = field.sample(x, 139)
  field.stamp({ ...before, x, s: 139 })
  assert(field.sample(x, 139).h < before.h)
})
test('car collision conserves momentum, resists tunnelling and damps head-on motion', () => {
  const a = { ...vehicle(), vs: 15 },
    b = { ...vehicle(), s: 9, vs: -12 }
  for (let i = 0; i < 90; i++) {
    a.s += a.vs / 90
    b.s += b.vs / 90
    collideCars(a, defaults, b, { ...defaults, suv: 1 })
    assert(b.s - a.s > 4.07)
  }
  assert(Math.abs(1120 * a.vs + 1860 * b.vs - (15 * 1120 - 12 * 1860)) < 0.001)
  assert(a.frame < 100 && b.frame < 100 && Math.abs(a.vs - b.vs) < 3)
  const c = { ...vehicle(), s: 4, vs: 0 },
    d = { ...vehicle(), vs: 1 }
  collideCars(d, defaults, c, defaults)
  assert(c.vs > 0 && c.frame === 100 && d.frame === 100)
})
test('glancing contact produces less damage and damaged parts affect handling', () => {
  const a = { ...vehicle(), vs: 13 },
    b = { ...vehicle(), vs: 13 }
  collision(a, { x: 0, s: 2.4, r: 0.6 }, defaults)
  collision(b, { x: 1.55, s: 1, r: 0.6 }, defaults)
  assert(a.engine < b.engine && a.steering < 100 && a.radiator < 100)
  hit(b, 18, 3, defaults)
  shift(b, 0, defaults)
  assert(b.shift > 0.32)
})
test('first person pickup, fitting, recovery, occupant exclusivity and exit on disconnect', () => {
  const r = createRoom(),
    a = r.join('a', {}),
    b = r.join('b', {}),
    car = r.cars.get('b')
  const doIt = (u, type, key) => r.action(u, { type, key })
  doIt(a, 'seat')
  assert(!a.seat)
  Object.assign(a, { x: supply(1).x + 0.63, s: supply(1).s + 1.9 })
  doIt(a, 'use')
  assert.equal(a.carry, 'can')
  a.x = car.x
  a.s = car.s + 2.6
  doIt(a, 'seat')
  assert(!a.seat)
  car.fuel = 10
  doIt(a, 'use')
  assert.equal(car.fuel, 55)
  assert(!a.carry)
  doIt(b, 'seat')
  doIt(a, 'seat')
  assert.equal(car.driver, a.id)
  doIt(b, 'seat')
  assert(!b.seat)
  r.action(a, { type: 'input', keys: { KeyW: true } })
  run(r, 80)
  assert(car.speed > 1)
  r.leave('b')
  assert(!a.seat)
})
test('strap pulls an immobilized car and disconnects on the exposed ridge', () => {
  const r = createRoom(),
    u = r.join('a', {}),
    v = r.join('b', {})
  const a = r.cars.get('a'),
    b = r.cars.get('b')
  Object.assign(a, { s: 10, strap: true })
  Object.assign(b, { x: 0, engine: 0 })
  r.action(v, { type: 'help' })
  r.action(u, { type: 'rope' })
  run(r, 70)
  assert(b.s > 0.4 && a.hook.id === 'b')
  a.s = 460
  run(r, 1)
  assert(!a.hook)
})
test('rising flood applies current, drag and damage, while the bypass stays dry', () => {
  const r = mountain(4),
    field = terrain(r),
    x = r.center(331)
  const before = field.river(x, 331)
  field.climate(32, { rain: 1, snow: 0, temp: 12 }, 20)
  assert(field.river(x, 331) > before && field.river(x + 6.3, 331) === 0)
  const p = { ...vehicle(), vs: 5 }
  for (let i = 0; i < 90; i++)
    step(p, {}, 1 / 90, r, defaults, weather(1, 0), () => ({
      h: 0,
      type: 'water',
      depth: 0,
      current: 3,
      water: 0.92,
    }))
  assert(p.engine < 100 && p.vs < 3 && p.vx > 0 && p.stalled)
})
test('a shared drop has one recipient and no duplication', () => {
  const r = createRoom(),
    a = r.join('a', {}),
    b = r.join('b', {})
  r.action(a, { type: 'seat' })
  r.action(b, { type: 'seat' })
  Object.assign(a, { ...supply(0) })
  r.action(a, { type: 'use' })
  assert.equal(a.carry, 'spare')
  Object.assign(a, { x: 1, s: 10 })
  r.action(a, { type: 'drop' })
  Object.assign(b, { x: 1, s: 10 })
  assert.equal(r.snapshot().drops.length, 1)
  r.action(b, { type: 'use' })
  r.action(a, { type: 'use' })
  assert.equal(b.carry, 'spare')
  assert(!a.carry)
  assert(!r.drops.length)
})
test('empty parked car accepts tow if the owner has requested help', () => {
  const r = createRoom(),
    a = r.join('a', { winch: 1, suv: 1 }),
    b = r.join('b', {})
  const car = r.cars.get('a'),
    stuck = r.cars.get('b')
  Object.assign(car, { x: 0, s: 12 })
  Object.assign(stuck, { x: 0, engine: 0 })
  r.action(b, { type: 'seat' })
  r.action(b, { type: 'help' })
  r.action(a, { type: 'rope' })
  run(r, 75)
  assert(stuck.s > 0.65 && car.hook.id === 'b')
})
test('damaged drivetrain gates extreme mud, and a heavy car breaks thin ice', () => {
  const r = createRoom(2)
  r.join('a', { rubber: 2, suv: 1, damage: { drive: 21 } })
  assert(!r.route.profile.deep)
  const m = mountain(0),
    f = terrain(m),
    x = m.center(608) - 2.4
  const before = f.sample(x, 608)
  f.crack({ x, s: 608, speed: 5 }, { suv: 1 })
  const after = f.sample(x, 608)
  assert(before.type === 'ice' && after.water > 0.5 && after.h < before.h - 0.3)
})

import { profile, complete, equip } from '../public/progress.js'
test('a summit tire reward is fresh and does not erase damage to the previous set', () => {
  const build = profile(),
    car = vehicle()
  car.tires[1] = 0
  car.engine = 72
  complete(build, car, 3)
  assert.equal(build.damage.engine, 72)
  assert.equal(build.level, 1)
  assert.equal(build.credits, 260)
  assert.equal(build.damage.tires[1], 100)
  equip(build, 0)
  assert.equal(build.damage.tires[1], 0)
  assert.deepEqual(build.sets, [0, 3])
})
test('repeat winter expeditions adapt to the least prepared driver joining', () => {
  const r = createRoom(0)
  r.join('a', { level: 6, rubber: 3 })
  assert(r.route.profile.snow > 0.7)
  r.join('b', { level: 0 })
  assert(r.route.profile.snow < 0.3 && r.route.profile.mud === 0.12)
})
test('wheel track updates replay once across rows, including behind camp', () => {
  const route = mountain(),
    a = terrain(route),
    b = terrain(route)
  const marks = []
  for (const s of [-1.25, 139.5, 141]) a.stamp({ s, x: route.center(s), depth: 0.45, type: 'mud' })
  const delta = a.tracks()
  assert.deepEqual(a.tracks(), [])
  for (const data of [delta, a.tracks(true)]) b.applyTracks(data, (s, i) => marks.push([s, i]))
  assert.deepEqual(marks, [
    [-1.25, 38],
    [139.5, 38],
    [141, 38],
  ])
})
