import { series } from '../shared/bodywork.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Rider } from '../server/ride.js'
import { initialProfile, enterWorkshop } from '../server/garage.js'
import { collect, weather, bridges } from '../server/events.js'
import { basic, EVENTS, CFG } from '../shared/config.js'
import { huts, mountains, beyondBelay } from '../shared/world.js'
import { logRoute, towHome } from '../server/race.js'

function rider(t, lot = 0) {
  const name = 'Trail' + lot,
    p = new Rider(name, lot, initialProfile(name), () => {})
  p.car.shell = series(1)
  p.car.saved = true
  p.car.parts = Object.fromEntries([...basic, 'awd', 'tow'].map((k) => [k, 1]))
  p.commit = () => {}
  t.after(() => p.drive.free())
  return p
}
test('only walking players can collect in huts, each souvenir is unique and persists on the frame', (t) => {
  const p = rider(t)
  collect(p, { type: 'loot' })
  enterWorkshop(p)
  collect(p, { type: 'loot' })
  assert.deepEqual(p.profile.bag, [])
  for (const [i, h] of huts.entries()) {
    p.foot = h
    collect(p, { type: 'loot' })
    assert.equal(p.hand.egg, i % CFG.eggs.length)
    collect(p, { type: 'stow' })
    assert.equal(p.hand, null)
  }
  assert.equal(p.profile.bag.length, CFG.eggs.length)
  collect(p, { type: 'decorate', index: 0 })
  assert.equal(p.car.egg, null)
  enterWorkshop(p)
  collect(p, { type: 'decorate', index: 0 })
  assert.equal(p.car.egg, 0)
  collect(p, { type: 'decorate', index: 0 })
  assert.equal(p.car.egg, null)
})
test('weather warning precedes storm, shelter blocks gusts and rockfall wear', (t) => {
  const p = rider(t)
  p.state = { ...mountains[0] }
  weather(p, 0)
  assert.equal(p.weather.warning, EVENTS.warn)
  assert.equal(p.weather.strength, 0)
  assert.notEqual(weather(p, 20000), 0)
  p.state = huts[0]
  assert.equal(weather(p, 20000), 0)
  assert.ok(p.weather.safe)
  const now = (EVENTS.period - 17 * 3 + 20) * 1000
  p.state = huts[3]
  assert.equal(weather(p, now), 0)
  assert.equal(p.car.wear, 0)
  p.state = mountains[3]
  weather(p, now)
  assert.equal(p.weather.kind, 'rockfall')
  assert.ok(p.car.wear > 0)
})
test('fragile planks fail for both drivers and a fall recovers the pair to their last safety points', (t) => {
  const a = rider(t),
    b = rider(t, 1),
    pair = [a, b],
    m = mountains.at(-1),
    span = m.bridges[1]
  for (const p of pair) {
    p.car.shell = series(9)
    p.car.parts = { ...Object.fromEntries(basic.map((k) => [k, 3])), awd: 1, tow: 1, winch: 1 }
  }
  a.partner = b
  b.partner = a
  const board = span.planks.findIndex((p) => p.fragile)
  const point = m.path.find((p) => m.z - p.z > span.start - 150)
  for (const [i, p] of pair.entries()) {
    p.run = { id: 12, partner: p.partner.name, next: 65, checkpoint: 55 }
    p.drive.reset(point.x, point.z + i * 5)
    p.state = p.drive.snapshot()
    logRoute(p)
    const distance = span.start + 0.5 + board - i * 5
    p.drive.reset(m.x + m.s * distance + m.c * span.u, m.z - m.c * distance + m.s * span.u)
    p.state = p.drive.snapshot()
    logRoute(p)
    assert.ok(beyondBelay(p.state.x, p.state.z))
  }
  const deck = bridges(),
    at = EVENTS.crumble * 1000
  assert.equal(deck.step(a, 0), false)
  assert.equal(a.crack, EVENTS.crumble)
  assert.deepEqual(deck.broken(at - 1), [])
  assert.equal(deck.step(a, at), true)
  assert.equal(a.busy.type, 'fall')
  assert.equal(a.car.wear, EVENTS.damage)
  assert.deepEqual(deck.broken(at), [span.planks[board].id])
  for (let i = 0; i < CFG.step * 2 && a.busy.type === 'fall'; i++)
    deck.step(a, at + (1000 * i) / CFG.step)
  for (const [i, p] of pair.entries()) {
    assert.equal(p.busy.type, 'rescue')
    for (let j = 0; j < CFG.step * 15 && p.busy; j++) towHome(p)
    assert.equal(p.busy, null)
    assert.ok(Math.hypot(p.state.x - point.x, p.state.z - point.z - i * 5) < 0.01)
    assert.equal(p.run.next, 56)
  }
  deck.update(at + 1000 * EVENTS.restore)
  assert.deepEqual(deck.broken(at + 1000 * EVENTS.restore), [])
})
