import { createRoom } from '../public/session.js'
import { clamp } from '../public/sim.js'
import assert from 'node:assert/strict'
import { profile, complete } from '../public/progress.js'

function drive(level, seed, build = {}) {
  const room = createRoom(level, seed),
    route = room.route
  const u = room.join('solo', build),
    p = room.cars.get('solo')
  for (let i = 0; i < 32000 && !p.result; i++) {
    const ahead = clamp(p.speed * 0.5, 3, 6)
    const desired = Math.atan2(
      route.center(p.s + ahead) + ([3, 4, 5].includes(level) ? route.fork(p.s + ahead) * 6.3 : 0) - p.x,
      ahead
    )
    const correction = desired - p.yaw - p.spin * 0.25
    const speed = level === 3 ? 9 : level === 0 ? 6.3 : 8
    u.keys = {
      KeyW: p.speed < speed,
      KeyS: p.speed > speed + 1,
      KeyA: correction < -0.03,
      KeyD: correction > 0.03,
    }
    room.advance(1 / 90)
  }
  console.log(
    'Route',
    level + 1,
    'seed',
    seed,
    p.result,
    p.s.toFixed(1),
    Math.round(p.engine),
    Math.round(p.frame),
    Math.round(p.temp)
  )
  assert.equal(p.result, 'win', 'Failed at ' + p.s + ' m in region ' + level)
  return p
}

for (const seed of [0, 8, 19, 33]) for (let level = 0; level < 6; level++) drive(level, seed)

const tour = profile()
for (const upgrade of ['power', 'susp', 'winch', 'diff', 'susp', 'auto']) {
  const p = drive(tour.level, 12, tour)
  tour[upgrade]++
  complete(tour, p)
}
assert.equal(tour.credits, 1560)
assert.equal(tour.rubber, 0)
assert(tour.damage.tires.every((t) => t < 100))
console.log('Full tour with cumulative wear on original tires passed')
