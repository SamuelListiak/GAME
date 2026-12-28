import test from 'node:test'
import assert from 'node:assert/strict'
import { Rider, distance } from '../server/ride.js'
import { initialProfile, roadTick } from '../server/garage.js'
import { race, logRoute } from '../server/race.js'
import { cooperate, teamStep } from '../server/crew.js'
import { weather, bridges } from '../server/events.js'
import { WORLD, DRIVE, basic, CFG } from '../shared/config.js'
import { mountains, surface, height, approach, anchors, bridgeAt } from '../shared/world.js'

function point(m, v, off = 0) {
  const u = m.offset(Math.max(0, Math.min(1, v / m.duration))) + off
  return { x: m.s * (WORLD.routeRadius + v) + m.c * u, z: -m.c * (WORLD.routeRadius + v) + m.s * u }
}

test('seven narrow spans cross ravines with stable and unique plank addresses', () => {
  const keys = new Set()
  assert.equal(mountains.length, 12)
  assert.equal(mountains.flatMap((m) => m.bridges).length, 7)
  for (const m of mountains)
    for (const b of m.bridges) {
      for (let i = 0; i < b.planks.length; i++) {
        const v = b.start + i + 0.5,
          { x, z } = point(m, v)
        const board = bridgeAt(x, z)
        assert.ok(board)
        assert.equal(surface(x, z), 'bridge')
        assert.equal(keys.has(board.id), false)
        keys.add(board.id)
        assert.equal(board.id, b.planks[i].id)
        if (m.id !== 12) assert.equal(board.fragile, false)
        const edge = point(m, v, b.width * 0.5 + 0.1)
        assert.equal(bridgeAt(edge.x, edge.z), null)
      }
      const { x, z } = point(m, (b.start + b.end) / 2)
      assert.ok(height(x, z) - height(x, z, false) > 35)
      assert.equal(
        b.planks.some((b) => b.fragile),
        m.id === 12
      )
    }
})
test('only four large recovery rocks flank the final pass', () => {
  const m = mountains.at(-1),
    found = new Set()
  for (const p of m.path) for (const a of anchors(p.x, p.z, 28)) found.add(a)
  assert.equal(found.size, WORLD.finalAnchors.length)
})

// This driver never moves a car directly. It samples a point just ahead, then
// steers using only the ordinary manual gear, steering, brake and throttle inputs.
function steer(m, car, v, target) {
  const slope =
    (m.offset(Math.min(1, Math.max(0, (v + 1) / m.duration))) -
      m.offset(Math.min(1, Math.max(0, (v - 1) / m.duration)))) /
    2
  const aim = point(m, v + 4.8 / Math.hypot(slope, 1))
  const angle = Math.atan2(car.p.x - aim.x, car.p.z - aim.z) - car.yaw
  const error = Math.atan2(Math.sin(angle), Math.cos(angle))
  return {
    gear: m.id >= 10 ? 4 : 2,
    gas: car.speed < target,
    brake: car.speed > target + 0.65,
    left: error > 0.018,
    right: error < -0.018,
  }
}
function control(p, input, tick) {
  if (tick === 0) for (let gear = 1; gear < input.gear; gear++) p.action({ type: 'gear', dir: 1 })
  p.action({ type: 'input', ...input })
}
function follow(m, tier) {
  const p = new Rider('Driver', 0, initialProfile('Driver'), () => {})
  const planks = bridges()
  p.commit = () => {}
  const car = p.drive
  p.car.model = tier === 5 ? 2 : tier >= 3 ? 1 : 0
  p.car.saved = true
  p.car.parts = { ...Object.fromEntries(basic.map((k) => [k, tier])), awd: 1, tow: 1 }
  p.car.fuel = CFG.capacity[tier]
  car.reset(m.x, m.z, -Math.atan2(m.s, m.c))
  p.state = car.snapshot()
  race(p, 0)
  assert.equal(!!p.run, m.id !== 12)
  let maxOffset = 0,
    stalled = 0,
    lastV = 0
  try {
    for (let tick = 0; tick < DRIVE.hz * 560; tick++) {
      const { v, d } = approach(m, car.p.x, car.p.z)
      maxOffset = Math.max(maxOffset, d)
      if (v > m.duration - 1 && d < 2) {
        assert.notEqual(m.id, 12, 'solo driver reached the summit')
        assert.equal(p.profile.records[m.id]?.medal, 3)
        assert.equal(p.car.stickers[m.id], 3)
        assert.equal(p.profile.cash, CFG.cash + CFG.rewards[m.id - 1] * CFG.bonus[3])
        return { seconds: Math.ceil(tick / DRIVE.hz), maxOffset }
      }
      if (v > lastV + 0.4) {
        lastV = v
        stalled = 0
      }
      const at = () =>
        JSON.stringify({ peak: m.id, tick, v, d, heat: car.heat, speed: car.speed, y: car.p.y })
      if (++stalled > DRIVE.hz * 9 || d > m.width * 0.5) assert.fail(at())
      const input = steer(m, car, v, m.id <= 9 ? 9.8 : 7.1)
      control(p, input, tick)
      const now = ((tick + 1) * 1000) / DRIVE.hz
      planks.update(now)
      if (planks.step(p, now)) {
        assert.equal(m.id, 12)
        assert.equal(p.busy.type, 'rescue')
        assert.ok(v >= m.bridges[0].start && v < m.bridges[0].start + 1)
        assert.equal(p.profile.records[12], undefined)
        assert.equal(p.car.stickers[12], undefined)
        assert.equal(p.profile.cash, CFG.cash)
        return { seconds: Math.ceil(tick / DRIVE.hz), maxOffset }
      }
      roadTick(p, { wind: weather(p, now) })
      logRoute(p)
      race(p, now)
    }
    assert.fail('timeout on ' + m.name)
  } finally {
    car.free()
  }
}
for (const m of mountains.slice(3)) {
  test(
    'Rapier follows ' +
      m.name +
      (m.id === 12 ? ' until the first span stops the solo driver' : ' and earns the gold medal'),
    (t) => {
      const tier = m.id < 6 ? 2 : m.id < 8 ? 3 : m.id < 10 ? 4 : 5
      const result = follow(m, tier)
      assert.ok(result.seconds <= CFG.gold[m.id - 1])
      t.diagnostic(
        'tier ' +
          tier +
          ', ' +
          result.seconds +
          ' s, maximum offset ' +
          result.maxOffset.toFixed(2) +
          ' m'
      )
    }
  )
}
test('a linked two-car crew finishes Koruna Karpát with weather and failing planks enabled', (t) => {
  const m = mountains[11],
    players = new Map(),
    planks = bridges()
  for (let i = 0; i < 2; i++) {
    const p = new Rider('Crew' + i, i, initialProfile('Crew' + i), () => {})
    p.commit = () => {}
    p.car.model = 2
    p.car.saved = true
    p.car.fuel = CFG.capacity[5]
    p.car.parts = { ...Object.fromEntries(basic.map((k) => [k, 5])), awd: 1, tow: 1 }
    const a = point(m, -i * 7)
    p.drive.reset(a.x, a.z, -Math.atan2(m.s, m.c))
    p.state = p.drive.snapshot()
    players.set(p.name, p)
    t.after(() => p.drive.free())
  }
  const [a, b] = players.values()
  cooperate(a, { type: 'link', name: b.name }, players, 1)
  cooperate(b, { type: 'link', name: a.name }, players, 2)
  let lostBoards = 0
  for (let tick = 0; tick < DRIVE.hz * 440; tick++) {
    const now = 1000 + (tick * 1000) / DRIVE.hz
    planks.update(now)
    for (const p of players.values()) {
      if (p.profile.records[12]) continue
      const { v, d } = approach(m, p.state.x, p.state.z)
      const target =
        p === a ? 7.1 : 7.1 + Math.min(0.5, Math.max(-1, (distance(a.state, b.state) - 7) * 0.4))
      const input = steer(m, p.drive, v, target)
      control(p, v > m.duration - 1.6 ? { park: true } : input, tick)
      if (!p.partner || d > m.width / 2 || planks.step(p, now)) {
        assert.fail(
          JSON.stringify({
            driver: p.name,
            v,
            d,
            tick,
            speed: p.state.speed,
            busy: p.busy,
            partner: !!p.partner,
          })
        )
      }
      roadTick(p, { ...teamStep(p, players), wind: weather(p, now) })
      logRoute(p)
      race(p, now, p.partner)
    }
    if (tick % DRIVE.hz === 0) lostBoards = Math.max(lostBoards, planks.broken(now).length)
    if (a.profile.records[12] && b.profile.records[12]) break
  }
  assert.ok(lostBoards > 0)
  for (const p of players.values()) {
    const { v, d } = approach(m, p.state.x, p.state.z)
    assert.ok(
      p.profile.records[12],
      JSON.stringify({ name: p.name, run: p.run, v, d, heat: p.state.heat, speed: p.state.speed })
    )
    assert.equal(p.car.stickers[12], p.profile.records[12].medal)
    t.diagnostic(
      p.name +
        ' ' +
        p.profile.records[12].seconds.toFixed(2) +
        ' s, ' +
        lostBoards +
        ' simultaneously lost boards'
    )
  }
})
test('the rendered terrain under each tyre stays within 10 cm of its physics sample', () => {
  // Three.js PlaneGeometry splits each one-metre cell along the NW diagonal.
  function rendered(x, z) {
    const i = Math.floor(x),
      j = Math.floor(z),
      dx = x - i,
      dz = z - j
    if (dx + dz < 1)
      return (
        height(i, j, false) * (1 - dx - dz) + height(i + 1, j, false) * dx + height(i, j + 1, false) * dz
      )
    return (
      height(i + 1, j + 1, false) * (dx + dz - 1) +
      height(i, j + 1, false) * (1 - dx) +
      height(i + 1, j, false) * (1 - dz)
    )
  }
  for (const m of mountains)
    for (let v = 1; v < m.duration - 1; v += 0.5) {
      const tangent = (m.offset((v + 1) / m.duration) - m.offset((v - 1) / m.duration)) / 2
      for (const side of [-1, 1]) {
        const { x, z } = point(m, v, side * DRIVE.track * Math.hypot(1, tangent))
        if (bridgeAt(x, z)) continue
        const d = rendered(x, z) - height(x, z)
        assert.ok(Math.abs(d) < 0.1, m.name + ' ' + v + 'm differs by ' + d)
      }
    }
})
