import test from 'node:test'
import assert from 'node:assert/strict'
import { vehicle, defaults, step, hit, shift, weather, mountain, clamp } from '../public/sim.js'
const route = mountain(),
  air = weather(0, 0)
function run(p, seconds, keys = {}, type = 'road', slope = 0, build = defaults) {
  for (let i = 0; i < seconds * 90; i++)
    step(p, keys, 1 / 90, route, build, air, (x, s) => ({
      type,
      h: s * slope,
      depth: type === 'mud' ? 0.7 : 0,
    }))
  return p
}
test('first gear overheats and damages the engine, low range stays cool', () => {
  const manual = run(vehicle(), 25, { KeyW: true })
  const auto = run(vehicle(), 25, { KeyW: true }, 'road', 0, { ...defaults, auto: 1 })
  assert(manual.temp > 112 && manual.engine < 100)
  assert(auto.temp < 95 && auto.engine === 100)
})
test('manual reverse, disengaged clutch, no instant stall on selecting fifth', () => {
  const p = vehicle()
  shift(p, -1, defaults)
  assert(run(p, 2, { KeyW: true }).s < 0)
  assert.equal(run(vehicle(), 3, { KeyQ: true, KeyW: true }).s, 0)
  const other = vehicle()
  shift(other, 5, defaults)
  assert(!other.stalled)
})
test('rollback on a hill, handbrake can hold on dry asphalt', () => {
  assert(run(vehicle(), 1, {}, 'road', 0.24).s < -0.3)
  assert.equal(run(vehicle(), 1, { Space: true }, 'road', 0.24).s, 0)
})
test('braking distance is longer on ice and mud reduces acceleration', () => {
  const braking = (type) => run({ ...vehicle(), vs: 10 }, 3, { KeyS: true }, type).s
  assert(braking('ice') > braking('road') * 1.6)
  const mud = run(vehicle(), 3, { KeyW: true }, 'mud')
  assert(mud.mud > 0 && mud.s < run(vehicle(), 3, { KeyW: true }).s)
  assert(run(vehicle(), 3, { KeyW: true }, 'mud', 0, { ...defaults, suv: 1 }).s > mud.s)
})
test('local impact deflates one tire, damages tank, causes fuel loss', () => {
  const p = vehicle()
  hit(p, 24, 3, defaults)
  assert.deepEqual(p.tires, [100, 100, 100, 0])
  assert(p.tank < 50)
  run(p, 2)
  assert(p.fuel < 98)
})
test('high elevation turns rain to snow, exposed ridges disable anchors', () => {
  assert(weather(72, 10).rain > 0.8 && weather(72, 660).snow > 0.8)
  assert(route.caution(470) && !route.caution(40))
})
test('base car climbs the first route with controlled approach speed', () => {
  const p = vehicle()
  for (let i = 0; i < 18000 && p.s < route.end; i++) {
    const air = weather(i / 90 + Math.max(0, p.s - 20) * 0.163, p.s)
    const ahead = clamp(p.speed * 0.52, 3, 7),
      desired = Math.atan2(route.center(p.s + ahead) - p.x, ahead)
    const correction = desired - p.yaw - p.spin * 0.25
    const speed = p.s > 755 && p.s < 810 ? 4.8 : p.s > 435 ? 8 : 10
    step(
      p,
      {
        KeyW: p.speed < speed,
        KeyS: p.speed > speed + 1,
        KeyA: correction < -0.03,
        KeyD: correction > 0.03,
      },
      1 / 90,
      route,
      defaults,
      air,
      (x, s) => ({
        h: route.height(x, s),
        type: route.base(x, s),
        depth: route.base(x, s) === 'mud' ? 0.7 : 0,
      })
    )
    assert(!p.fall)
  }
  assert(p.s >= route.end)
})
test('feathering the throttle reduces wheel slip on mud', () => {
  const full = run(vehicle(), 1, { KeyW: true }, 'mud')
  const feather = run(vehicle(), 1, { KeyW: true, KeyF: true }, 'mud')
  assert(feather.slip < full.slip && feather.speed > 0)
})
test('holding the shifter disengages drive and a broken engine can be towed', () => {
  assert.equal(run({ ...vehicle(), leverHeld: true }, 1, { KeyW: true }).s, 0)
  const p = { ...vehicle(), engine: 0 }
  const ground = () => ({ type: 'road', h: 0, depth: 0 })
  for (let i = 0; i < 90; i++) step(p, {}, 1 / 90, route, defaults, air, ground, { x: 0, s: 6 })
  assert(p.s > 1)
})
