import test from 'node:test'
import { mountains, approach } from '../shared/world.js'
import assert from 'node:assert/strict'
import { Drive } from '../shared/drive.js'
import { DRIVE as D } from '../shared/config.js'

const flat = { height: () => 0, surface: () => 'road', obstacles: () => [] }
const base = { engine: 1, wheels: 1, suspension: 1, awd: false, wind: 0 }
const gas = { gas: true, gear: 1 }
function fixture(t, world = flat) {
  const car = new Drive(0, 0, 0, world)
  t.after(() => car.free())
  return (input = {}, seconds = 1, stats = base, rope = null, others = []) => {
    for (let i = 0; i < seconds * D.hz; i++) car.step(input, stats, rope, others)
    return car.snapshot()
  }
}
test('manual neutral, empty tank and unsupported gear cannot drive', (t) => {
  const advance = fixture(t)
  assert.equal(advance({ ...gas, gear: 0 }).z, 0)
  assert.equal(advance({ ...gas, gear: 6 }).z, 0)
  assert.equal(advance(gas, 1, { ...base, power: 0 }).z, 0)
})
test('speed is signed and reverse steering mirrors forward yaw', (t) => {
  const forward = fixture(t)({ ...gas, left: true })
  const reverse = fixture(t)({ ...gas, gear: -1, left: true })
  assert.ok(forward.speed > 0 && forward.yaw > 0 && forward.z < 0)
  assert.ok(reverse.speed < 0 && reverse.yaw < 0 && reverse.z > 0)
})
test('coast preserves momentum and brakes settle instead of reversing', (t) => {
  const advance = fixture(t)
  const speed = advance(gas, 3).speed
  assert.ok(speed > 8 && speed < D.limits[1])
  const coast = advance().speed
  assert.ok(coast > speed * 0.85 && coast < speed)
  assert.ok(Math.abs(advance({ brake: true }, 2).speed) < 0.001)
})
test('slack cable does not tug, tension pulls at front or rear', (t) => {
  const anchor = { x: 0, y: D.eye, z: -9, side: 'front', length: 12 }
  const advance = fixture(t)
  assert.equal(advance({}, 1, base, anchor).z, 0)
  assert.ok(advance({}, 1, base, { ...anchor, length: 3 }).z < -1)
  assert.ok(fixture(t)({}, 1, base, { ...anchor, length: 3, side: 'rear', z: 9 }).z > 1)
})
test('Rapier stops on a tree and on enabled vehicle contacts', (t) => {
  const obstacle = { x: 0, z: -10, r: 0.5 }
  const blocked = fixture(t, { ...flat, obstacles: () => [obstacle] })
  assert.ok(blocked(gas, 3).z > -9)
  const enabled = fixture(t)
  assert.ok(enabled(gas, 3, base, null, [{ x: 0, z: -10 }]).z > -9)
  assert.ok(enabled(gas, 3).z < -10)
})
test('body follows incline with independent wheel compression', (t) => {
  const incline = fixture(t, {
    ...flat,
    height: (x, z) => -z * 0.21 + x * 0.08 + (x > 0 && z < 0 ? 0.21 : 0),
  })
  const p = incline({ park: true }, 2)
  assert.ok(p.pitch > 0.2 && p.roll > 0)
  assert.ok(Math.max(...p.travel) - Math.min(...p.travel) > 0.05)
  assert.ok(p.travel.every((v) => Math.abs(v) <= D.travel))
  assert.ok(Math.abs(p.speed) < 0.001)
})
test('wheelspin heats drivetrain and idle cools it', (t) => {
  const advance = fixture(t, { ...flat, surface: () => 'snow' })
  const spin = advance(gas, 3)
  assert.ok(spin.slip > 0 && spin.heat > 0)
  assert.ok(advance({ park: true }, 3).heat < spin.heat)
})

// Steer using digital player inputs and a short lookahead on the real terrain.
// No position corrections or checkpoint jumps during the measured ascent.
for (const m of mountains.slice(0, 3)) {
  test(m.name + ' • stock drivetrain climbs the real trail and holds on its slope', (t) => {
    const car = new Drive(m.x, m.z, -Math.atan2(m.s, m.c))
    t.after(() => car.free())
    let progress = 0,
      peakCompression = 0
    for (let i = 0; i < 120 * D.hz; i++) {
      const { x, z, speed, yaw, travel } = car.snapshot()
      const a = approach(m, x, z)
      progress = a.t
      if (a.t > 0.995) break
      const next = Math.min(1, a.t + Math.max(4, Math.abs(speed) * 0.66) / m.duration)
      const du = m.offset(next) - a.u,
        dv = (next - a.t) * m.duration
      const heading = -Math.atan2(m.s * dv + m.c * du, m.c * dv - m.s * du)
      const diff = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw))
      car.step({ gas: true, gear: 2, left: diff > 0.05, right: diff < -0.05 }, base)
      peakCompression = Math.max(peakCompression, ...travel.map(Math.abs))
    }
    assert.ok(progress > 0.995, 'reached summit')
    assert.ok(peakCompression < D.travel, 'did not exhaust wheel travel')
    const { x, z } = m.path[Math.floor(m.path.length * 0.43)]
    car.reset(x, z, -Math.atan2(m.s, m.c))
    for (let i = 0; i < D.hz * 3; i++) car.step({ park: true }, base)
    const stopped = car.snapshot()
    assert.ok(Math.hypot(stopped.x - x, stopped.z - z) < 0.001, 'parked position holds')
    assert.ok(Math.abs(stopped.speed) < 0.001)
  })
}
test('body leans outward in both turns and settles when straight', (t) => {
  for (const side of ['left', 'right']) {
    const drive = fixture(t)
    drive(gas, 2)
    const turn = drive({ ...gas, [side]: true }, 0.55)
    assert.ok(turn.roll * (side === 'left' ? -1 : 1) > 0.02)
    assert.ok(Math.abs(turn.roll) < D.maxTilt * 1.1)
    assert.ok(Math.abs(drive(gas, 2).roll) < 0.001)
  }
})
