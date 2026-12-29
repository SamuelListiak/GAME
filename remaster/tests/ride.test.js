import { initialProfile } from '../server/garage.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  lots,
  pumps,
  mountains,
  anchors,
  forbidden,
  forbiddenZones,
  surface,
  height,
  obstacles,
} from '../shared/world.js'
import { WORLD as W } from '../shared/config.js'
test('eight clear lots, drive-through station and nearby recovery points', () => {
  assert.equal(lots.length, 8)
  for (const p of [...lots, ...pumps]) {
    assert.equal(height(p.x, p.z), 0)
    assert.equal(surface(p.x, p.z), 'road')
    for (let i = 0; i < 14; i++) assert.equal(obstacles(p.x, p.z - i, 2).length, 0)
  }
  assert.ok(anchors(0, 32, 28).length >= 1)
  assert.ok(anchors(0, -38, 28).length >= 1)
})
test('continuous north access from garage to the forest track', () => {
  for (let z = 32; z > -W.highway; z--) {
    assert.equal(surface(0, z), 'road')
    assert.ok(Math.abs(height(0, z)) < 0.001)
    assert.equal(obstacles(0, z, 2).length, 0)
  }
})
test('independent mountains have stable geometry and marked no-hook zones', () => {
  assert.ok(mountains.length >= 3)
  for (const [i, m] of mountains.entries()) {
    const zone = forbiddenZones[i]
    assert.equal(forbidden(zone.x, zone.z), true)
    assert.equal(forbidden(m.x, m.z), false)
    const summit = m.path.at(-1)
    assert.ok(height(summit.x, summit.z) > m.rise - 1)
    for (const p of m.path) {
      assert.ok(Number.isFinite(height(p.x, p.z)))
      assert.equal(obstacles(p.x, p.z, 1.8).length, 0)
    }
  }
})
test('mud is present on the second and third trails', () => {
  for (const m of mountains.slice(1, 3)) assert.ok(m.path.some((p) => surface(p.x, p.z) === 'mud'))
})

import { Rider } from '../server/ride.js'
import { CFG } from '../shared/config.js'
test('winch travels with the driver, then reels and pays out at an actual anchor', () => {
  const driver = new Rider(
    'Test',
    0,
    { active: 0, cars: [{ model: 3, mount: 'front', parts: { winch: 1 } }] },
    () => {}
  )
  driver.action({ type: 'hook' })
  assert.equal(driver.rope, null)
  driver.action({ type: 'seat' })
  driver.action({ type: 'hook' })
  assert.equal(driver.rope.held, true)
  const target = anchors(0, 32, CFG.cable)[0]
  driver.action({ type: 'attach', ...target })
  assert.equal(driver.rope.held, true)
  const angle = Math.atan2(driver.foot.x - target.x, driver.foot.z - target.z)
  driver.action({ type: 'input', up: true, angle })
  for (let i = 0; i < CFG.step * 3; i++) driver.walk()
  driver.action({ type: 'attach', ...target })
  assert.equal(driver.rope.x, target.x)
  assert.equal(driver.rope.z, target.z)
  const start = driver.rope.length
  driver.action({ type: 'input', reel: true })
  driver.tick()
  assert.ok(driver.rope.length < start)
  driver.action({ type: 'input', pay: true })
  driver.tick()
  assert.ok(Math.abs(driver.rope.length - start) < 1e-5)
  driver.action({ type: 'drop' })
  assert.equal(driver.rope, null)
  driver.drive.world.free()
})
test('actual anchor inside restricted zone cannot bind a rope', () => {
  const notices = []
  const driver = new Rider(
    'Test',
    0,
    { active: 0, cars: [{ model: 4, mount: 'rear', parts: { winch: 1 } }] },
    (n) => notices.push(n)
  )
  const zone = forbiddenZones[0]
  const target = anchors(zone.x, zone.z, zone.r - 3)[0]
  assert.ok(target)
  driver.drive.reset(target.x, target.z - 3)
  driver.state = driver.drive.snapshot()
  driver.foot = { ...target, z: target.z - 1 }
  driver.driving = false
  driver.action({ type: 'hook' })
  driver.action({ type: 'attach', ...target })
  assert.equal(driver.rope.held, true)
  assert.match(notices.at(-1), /zákaz/i)
  driver.drive.world.free()
})

test('workshop walls exist only while occupied and leave the north gate open', (t) => {
  const p = new Rider('Wall', 0, initialProfile('Wall'), () => {})
  p.players = new Map([[p.name, p]])
  t.after(() => p.drive.free())
  const { x, z } = lots[0]
  assert.ok(p.blocked(x + 6, z))
  assert.ok(p.blocked(x, z + 5))
  assert.ok(!p.blocked(x, z - 5))
  p.keys = { gas: true }
  p.gear = -1
  for (let i = 0; i < 120; i++) p.tick()
  assert.ok(p.state.z > z + 1 && p.state.z < z + 4)
  p.players.clear()
  assert.ok(!p.blocked(x + 6, z))
})

test('village facade corners cannot be entered on foot', async () => {
  const { buildings } = await import('../shared/world.js')
  for (const b of buildings)
    for (const dx of [-b.w/2,b.w/2])
      for (const dz of [-b.d/2,b.d/2]) {
        const x = b.x + dx,
          z = b.z + dz
        assert.ok(obstacles(x, z, 2).some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 0.28))
      }
})
