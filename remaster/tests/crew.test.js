import { series } from '../shared/bodywork.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Rider } from '../server/ride.js'
import { initialProfile, roadTick } from '../server/garage.js'
import { cooperate, detach, teamStep, broadcast } from '../server/crew.js'
import { basic } from '../shared/config.js'
function pair(t) {
  const players = new Map()
  for (const name of ['Jan', 'Joe']) {
    const p = new Rider(name, players.size, initialProfile(name), () => {})
    p.send = (data) => {
      p.last = structuredClone(data)
    }
    p.commit = () => {}
    p.car.shell = series(1)
    p.car.saved = true
    p.car.parts = Object.fromEntries([...basic, 'awd', 'tow'].map((k) => [k, 1]))
    p.drive.reset(0, players.size * 9)
    p.state = p.drive.snapshot()
    players.set(name, p)
    t.after(() => p.drive.free())
  }
  const [a, b] = players.values()
  const invite = (p, q, now = 1) => cooperate(p, { type: 'link', name: q.name }, players, now)
  return { a, b, players, invite }
}
test('consent, equipment, expired invitation and disconnect', (t) => {
  const { a, b, invite } = pair(t)
  delete b.car.parts.awd
  invite(a, b)
  assert.ok(!b.invite)
  b.car.parts.awd = 1
  invite(a, b)
  assert.ok(!a.partner)
  invite(b, a, 50000)
  assert.ok(!b.partner)
  invite(a, b, 50001)
  assert.equal(a.partner, b)
  b.run = { id: 12 }
  detach(a)
  assert.ok(!a.partner && !b.partner && !b.run)
})
test('paired cars share a cable, toggled contacts and the same public build', (t) => {
  const { a, b, players, invite } = pair(t)
  invite(a, b)
  invite(b, a)
  assert.equal(teamStep(a, players).others.length, 1)
  cooperate(b, { type: 'collision' }, players, 0)
  assert.equal(teamStep(a, players).others.length, 0)
  a.keys = { reel: true }
  for (let i = 0; i < 100; i++) for (const p of players.values()) roadTick(p, teamStep(p, players))
  assert.ok(b.state.z < 9)
  assert.ok(a.state.z > 0)
  b.car.paint = '#922111'
  b.car.stickers[2] = 3
  broadcast(players, 42)
  assert.deepEqual(a.last.players[1].car, b.last.players[1].car)
  assert.equal(a.last.players[1].drops, undefined)
  assert.equal(a.last.players[1].tow.name, a.name)
})

test('both clients see steering in each direction and the return to centre', (t) => {
  const { a, b, players } = pair(t)
  for (const dir of [1, -1, 0]) {
    a.action({ type: 'input', left: dir === 1, right: dir === -1 })
    for (let tick = 0; tick < 60; tick++) roadTick(a)
    broadcast(players, 1000)
    for (const viewer of [a, b]) {
      const pose = viewer.last.players.find((p) => p.name === a.name).s
      assert.ok(Math.abs(pose.steer - dir) < 0.01)
    }
  }
})
test('stationary mechanic turns and bends within the camera limits', (t) => {
  const { a } = pair(t)
  a.action({ type: 'seat' })
  const { x, z } = a.foot
  for (const sign of [-1, 1]) {
    a.action({ type: 'input', look: 99 * sign, angle: sign })
    a.walk()
    assert.equal(a.foot.look, sign * 1.42)
    assert.equal(a.foot.yaw, sign)
    assert.equal(a.foot.x, x)
    assert.equal(a.foot.z, z)
  }
})
