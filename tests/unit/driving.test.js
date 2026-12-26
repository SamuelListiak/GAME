// Logic | tests/unit | blocking
import test from 'node:test'
import assert from 'node:assert/strict'
import { vehicle, shift, defaults, mountain, weather, step, collision } from '../../public/sim.js'
import { createRoom } from '../../public/session.js'
import { receive, interpolate } from '../../public/interpolation.js'
const route = mountain(),
  air = weather(0, 0)
function simulate(p, k, ticks, slope = 0) {
  const ground = (x, s) => ({ type: 'road', h: s * slope, depth: 0 })
  for (let i = 0; i < ticks; i++) step(p, k, 1 / 90, route, defaults, air, ground)
  return p
}
test('idle, deliberate lugging, assist and clutch bite', () => {
  const p = vehicle()
  simulate(p, {}, 300)
  assert.equal(p.rpm, 900)
  shift(p, 5, defaults)
  simulate(p, { KeyQ: true }, 100)
  assert(!p.stalled)
  simulate(p, {}, 12)
  assert(p.clutch > 0 && p.clutch < 1 && !p.stalled)
  simulate(p, { KeyW: true, KeyS: true }, 160)
  assert(p.stalled && p.rpm < 500)
  const assisted = vehicle()
  shift(assisted, 5, defaults)
  simulate(assisted, { KeyW: true, KeyS: true, assist: true }, 240)
  assert(!assisted.stalled)
})
test('restart in gear and reject damaged battery', () => {
  const room = createRoom(),
    u = room.join('a', {}),
    p = room.cars.get('a')
  Object.assign(p, { stalled: true, battery: 0, rpm: 0 })
  room.action(u, { type: 'use' })
  assert(p.stalled)
  p.battery = 100
  room.action(u, { type: 'use' })
  assert(!p.stalled && p.rpm >= 800 && p.clutch === 1)
})
test('assisted hill start holds while torque builds, releases on launch', () => {
  const p = simulate(vehicle(), { Space: true, assist: true }, 60, 0.2)
  simulate(p, { KeyW: true, assist: true }, 20, 0.2)
  assert(p.s >= -0.01)
  simulate(p, { KeyW: true, assist: true }, 200, 0.2)
  assert(p.s > 1 && !p.stalled)
})
test('stationary contact settles and deeply embedded front contacts resolve forward axis', () => {
  const p = simulate({ ...vehicle(), y: 0.49 }, {}, 180)
  assert(Math.abs(p.y - 0.36) < 0.001 && Math.abs(p.vy) < 0.001)
  collision(p, { x: 0, s: 2, r: 0.25 }, defaults)
  assert(Math.abs(p.x) < 0.01 && p.s < -0.27)
})
test('remote samples interpolate, extrapolation is bounded and source stays unchanged', () => {
  const p = vehicle(),
    q = { ...vehicle(), s: 1, vs: 10 },
    entry = { display: { ...p }, pose: {} }
  receive(entry, p, 1)
  receive(entry, q, 1.1)
  interpolate(entry, 0.05, 1 / 60, false)
  assert(Math.abs(entry.pose.s - 0.5) < 1e-6)
  interpolate(entry, 3, 1 / 60, false)
  assert.equal(entry.pose.s, 1.65)
  assert.equal(q.s, 1)
})
test('room normalizes invalid cosmetic data and preserves legitimate choices', () => {
  const room = createRoom()
  room.join('a', { style: { paint: 'bad', extra: 12, finish: 1, wheels: -2, bumper: 1 } })
  const style = room.cars.get('a').build.style
  assert.equal(style.paint, '#f7a523')
  assert.equal(style.extra, 0)
  assert.equal(style.wheels, 0)
  assert.equal(style.finish, 1)
  assert.equal(style.bumper, 1)
})

test('engine upgrade affects acceleration and paint does not affect the simulation', () => {
  function run(build) {
    const p = vehicle()
    const ground = () => ({ type: 'road', h: 0, depth: 0 })
    for (let i = 0; i < 180; i++)
      step(p, { KeyW: true, KeyF: true }, 1 / 90, route, { ...defaults, ...build }, air, ground)
    return p.s
  }
  assert(run({ power: 2 }) > run({}))
  assert.equal(run({ style: { paint: '#121234', wheels: 2 } }), run({}))
})
