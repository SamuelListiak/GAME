import test from 'node:test'
import assert from 'node:assert/strict'
import { basic, CFG } from '../shared/config.js'
import {
  slots,
  panels,
  blueprints,
  tierLimit,
  runningEngine,
  series,
  bodyPower,
  quote,
  starterKit,
} from '../shared/bodywork.js'
import { validProfile, migrateBodywork } from '../server/profile.js'
import { initialProfile, garageAction, enterWorkshop, ready } from '../server/garage.js'
import { createMarket } from '../server/market.js'
import { Rider } from '../server/ride.js'

function start(t) {
  const b = initialProfile('Test')
  const market = createMarket(() => 0.5)
  const p = new Rider('Test', 0, b, () => {})
  t.after(() => p.drive.free())
  p.commit = () => assert.ok(validProfile(b))
  enterWorkshop(p)
  const act = (type, args = {}) => garageAction(p, { type, ...args }, market)
  const fit = (changes, overrides = {}) =>
    act('panels', { active: 0, changes, cost: quote(b, changes).cost, ...overrides })
  return { b, c: p.car, act, fit, market }
}

test('six interchangeable positions, four alternatives per class and 72 unique presets', () => {
  assert.equal(slots.length, 6)
  for (const k of slots) {
    assert.equal(panels[k].length, 12)
    for (const grade of [1, 2, 3]) assert.equal(panels[k].filter((p) => p.grade === grade).length, 4)
    assert.equal(new Set(blueprints.map((bp) => bp.shell[k])).size, 12)
  }
  assert.equal(blueprints.length, 72)
  assert.equal(new Set(blueprints.map((bp) => JSON.stringify(bp.shell))).size, 72)
  assert.deepEqual(
    [1, 5, 9].map((n) => tierLimit(series(n))),
    [2, 3, 3]
  )
  assert.deepEqual(
    [1, 5, 9].map((n) => bodyPower(series(n))),
    [0.82, 0.91, 1]
  )
  for (const k of slots) {
    assert.equal(tierLimit({ ...series(12), [k]: 1 }), 2)
    assert.equal(tierLimit({ ...series(12), [k]: 7 }), 3)
  }
})

test('incremental assembly, reuse and partial starter kits charge only missing pieces', (t) => {
  const { b, c, act, fit } = start(t)
  assert.equal(starterKit(b).cost, 4300)
  act('kit', { mechanicalOnly: true, cost: 3400 })
  act('fitAll')
  assert.equal(b.cash, CFG.cash - 3400)
  for (const k of slots) {
    act('save')
    assert.equal(c.saved, false)
    const changes = { [k]: 1 }
    fit(changes)
    fit(changes)
  }
  assert.ok(ready(c))
  assert.equal(b.cash, CFG.cash - 4300)
  act('save')
  c.stickers = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 1, 3]))
  c.plate = 'R-12'
  fit({ rear: 4 })
  assert.equal(c.saved, false)
  const cash = b.cash
  assert.equal(cash, CFG.cash - 4300 - panels.rear[3].price)
  for (let i = 0; i < 5; i++) {
    fit({ rear: 1 })
    fit({ rear: 4 })
  }
  assert.equal(b.cash, cash)
  assert.equal(c.plate, 'R-12')
  assert.equal(Object.keys(c.stickers).length, 12)
  assert.deepEqual(b.spares, [{ slot: 'rear', id: 1 }])
  assert.ok(validProfile(JSON.parse(JSON.stringify(b))))
})
test('unaffordable or altered quotes cannot install even one panel', (t) => {
  const { b, act, fit, c } = start(t)
  const initial = structuredClone(b)
  for (const changes of [
    null,
    [],
    { rear: -1 },
    { doors: '2' },
    { front: 1, wings: 13 },
    { engine: 2 },
    { rear: 2.5 },
  ]) {
    act('panels', { active: 0, changes, cost: 0 })
  }
  fit(series(12))
  fit(series(1), { cost: 0 })
  fit(series(1), { active: 2 })
  assert.deepEqual(b, initial)
  fit({ front: 4 })
  const before = b.cash
  act('kit', { cost: 4300 })
  assert.equal(b.cash, before)
  const total = starterKit(b).cost
  act('kit', { cost: total })
  assert.equal(c.shell.front, 4)
  assert.equal(b.cash, before - total)
  assert.equal(total, 4300 - panels.front[0].price)
})
test('mechanical limits apply to direct purchase, inventory, bulk fitting and downgrades', (t) => {
  const { b, c, act, fit, market } = start(t)
  act('kit')
  act('fitAll')
  b.cash = 100000
  c.parts.engine = 2
  const before = b.cash
  act('buy', { part: 'engine', cost: market.price('engine', 3) })
  assert.equal(b.cash, before)
  assert.deepEqual(b.stock, [])
  b.stock.push({ part: 'engine', tier: 3 }, { part: 'wheels', tier: 3 })
  act('mount', { index: 0, part: 'engine', tier: 3 })
  act('fitAll')
  assert.equal(c.parts.engine, 2)
  assert.equal(c.parts.wheels, 1)
  fit(series(6))
  assert.deepEqual(c.shell, series(1))
  c.parts = Object.fromEntries(basic.map((k) => [k, 2]))
  fit(series(6))
  act('fitAll')
  assert.equal(c.parts.engine, 3)
  assert.equal(c.parts.wheels, 3)
  assert.equal(runningEngine(c), 3)
  fit({ cabin: 1 })
  assert.equal(runningEngine(c), 2)
  assert.equal(c.parts.engine, 3)
  assert.ok(validProfile(b))
  fit({ cabin: 6 })
  assert.equal(runningEngine(c), 3)
})
test('old saves keep medals, balances, stock and installed engine compatibility', () => {
  for (const level of [1, 2, 3, 4, 5]) {
    const b = initialProfile('Test')
    delete b.tuningVersion
    delete b.spares
    const c = b.cars[0]
    delete c.shell
    c.saved = true
    c.parts = Object.fromEntries(basic.map((k) => [k, level]))
    c.parts.winch = 1
    c.mount = 'rear'
    c.stickers = { 1: 3 }
    b.stock = [{ part: 'tow', tier: 1 }]
    migrateBodywork(b)
    assert.ok(validProfile(b))
    assert.equal(c.parts.engine, [0, 1, 2, 2, 3, 3][level])
    assert.ok(tierLimit(c.shell) >= c.parts.engine)
    assert.equal(b.cash, CFG.cash)
    assert.deepEqual(c.stickers, { 1: 3 })
    assert.deepEqual(b.stock, [{ part: 'tow', tier: 1 }])
    const copy = structuredClone(b)
    migrateBodywork(b)
    assert.deepEqual(b, copy)
  }
})

test('a kit paid for just before migration keeps its body and queued upgrades', () => {
  const b = initialProfile('Test')
  delete b.tuningVersion
  delete b.spares
  const [c] = b.cars
  delete c.shell
  b.cash = 700
  b.stock = basic.map((part) => ({ part, tier: 1 }))
  migrateBodywork(b)
  assert.ok(validProfile(b))
  assert.deepEqual(c.shell, series(1))
  assert.equal(starterKit(b).cost, 0)
  delete b.tuningVersion
  delete b.spares
  delete c.shell
  c.parts.engine = 4
  b.stock = [{ part: 'engine', tier: 5 }]
  migrateBodywork(b)
  assert.equal(tierLimit(c.shell), 3)
  assert.equal(c.parts.engine, 3)
  assert.equal(b.stock[0].tier, 3)
  assert.ok(validProfile(b))
})
