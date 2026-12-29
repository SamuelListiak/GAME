import test from 'node:test'
import assert from 'node:assert/strict'
import { CFG, basic } from '../shared/config.js'
import { slots, series, quote, runningEngine, unlockedClass } from '../shared/bodywork.js'
import { systems, equipment, upgrades, wheelStyles, tuningOffer } from '../shared/tuning.js'
import { Rider } from '../server/ride.js'
import { createMarket } from '../server/market.js'
import { initialProfile, garageAction, enterWorkshop, ready } from '../server/garage.js'
import { validProfile, migrateBodywork } from '../server/profile.js'

function workshop(t) {
  const b = initialProfile('Test')
  const market = createMarket(() => 0.5)
  const p = new Rider('Test', 0, b, () => {})
  t.after(() => p.drive.free())
  p.commit = () => assert.ok(validProfile(b))
  enterWorkshop(p)
  const act = (type, options = {}) => garageAction(p, { type, active: 0, ...options }, market)
  const fit = (changes) => act('panels', { changes, cost: quote(b, changes).cost })
  const tune = (part, tier = 1, options = {}) => {
    const selection = { part, tier, rim: p.car.rim ?? 0, side: 'front', ...options }
    const offer = tuningOffer(b, market.list(p.car), selection)
    act('tune', { cost: offer.cost, ...selection })
  }
  return { b, car: p.car, market, act, fit, tune }
}

test('every T1 body combination fits the starting budget including peak accessory prices and fuel', (t) => {
  const { b, car, market, fit, tune, act } = workshop(t)
  assert.deepEqual(new Set(systems), new Set(basic))
  assert.equal(systems.length, 8)
  for (const key of systems) assert.equal(upgrades[key].length, 3)
  assert.equal(wheelStyles.length, 20)
  for (const key of equipment) for (let i = 0; i < 20; i++) market.bought(key)
  const gear = equipment.reduce((sum, k) => sum + market.price(k, 1), 0)
  const tech = tuningOffer(b, market.list(car), { part: 'base', tier: 1 })
  assert.equal(tech.cost, 3400)
  for (let n = 0; n < 4 ** slots.length; n++) {
    const changes = Object.fromEntries(slots.map((slot, i) => [slot, 1 + (Math.floor(n / 4 ** i) % 4)]))
    const offer = quote(b, changes)
    assert.deepEqual(offer.locked, [])
    assert.ok(offer.cost + tech.cost + gear + CFG.fuelPrice <= b.cash)
  }
  tune('wheels', 1, { rim: 19 })
  for (const slot of slots) fit({ [slot]: 4 })
  for (const key of equipment) tune(key)
  tune('base')
  act('save')
  assert.equal(car.rim, 19)
  assert.ok(ready(car) && car.saved)
  for (const k of [...systems, ...equipment]) assert.equal(car.parts[k], 1)
  assert.equal(b.cash, 200)
  const before = structuredClone(b)
  tune('base')
  tune('engine', 2)
  assert.deepEqual(b, before)
})

test('only eight installed upgrades unlock each class, including individual panels and presets', (t) => {
  const { b, car, fit, tune, act } = workshop(t)
  b.cash = 100000
  tune('base')
  tune('engine', 2)
  assert.equal(car.parts.engine, 1)
  fit(series(1))
  for (const tier of [2, 3]) {
    const id = tier === 2 ? 5 : 9
    for (const k of systems.slice(0, -1)) {
      tune(k, tier)
      assert.equal(car.parts[k], tier)
    }
    const last = systems.at(-1)
    b.stock.push({ part: last, tier })
    assert.equal(unlockedClass(car.parts), tier - 1)
    const snapshot = structuredClone(b)
    for (const changes of [{ rear: id }, { front: id, doors: 2 }, series(id)]) {
      assert.deepEqual(quote(b, changes).locked, [last])
      fit(changes)
      assert.deepEqual(b, snapshot)
    }
    tune(last, tier)
    assert.equal(b.stock.length, 0)
    assert.equal(b.cash, snapshot.cash)
    assert.equal(unlockedClass(car.parts), tier)
    fit({ rear: id })
    assert.equal(car.shell.rear, id)
    if (tier === 2) {
      const cash = b.cash
      tune('engine', 3)
      assert.equal(b.cash, cash)
      assert.equal(car.parts.engine, 2)
    }
    fit(series(id))
    assert.deepEqual(car.shell, series(id))
    act('save')
    assert.ok(car.saved)
  }
  fit(series(1))
  assert.equal(runningEngine(car), 2)
  assert.equal(car.parts.engine, 3)
  const cash = b.cash
  fit(series(9))
  assert.equal(runningEngine(car), 3)
  assert.equal(b.cash, cash)
})

test('tuning validates the exact price, level, car, wheel design and mounting position before charging', (t) => {
  const { b, car, fit, tune, act, market } = workshop(t)
  const snapshot = structuredClone(b)
  for (const bad of [
    { cost: 0 },
    { cost: CFG.prices.engine + 1 },
    { tier: 0 },
    { tier: 1.5 },
    { tier: 4 },
    { tier: 2 },
    { part: '__proto__' },
    { active: 1 },
  ])
    act('tune', { part: 'engine', tier: 1, cost: CFG.prices.engine, ...bad })
  for (const rim of [-1, 20, 1.1, '1', null, undefined])
    act('tune', { part: 'wheels', tier: 1, cost: CFG.prices.wheels, rim })
  act('tune', { part: 'winch', tier: 1, side: 'rear', cost: CFG.prices.winch })
  assert.deepEqual(b, snapshot)
  fit(series(1))
  tune('base')
  for (const side of ['left', null, undefined])
    act('tune', { part: 'winch', tier: 1, side, cost: CFG.prices.winch })
  assert.equal(car.parts.winch, undefined)
  const price = market.price('engine', 2)
  market.bought('engine')
  const before = structuredClone(b)
  act('tune', { part: 'engine', tier: 2, cost: price })
  assert.deepEqual(b, before)
  tune('winch', 1, { side: 'rear' })
  const cash = b.cash
  assert.equal(car.mount, 'rear')
  tune('winch', 1, { side: 'front' })
  assert.equal(car.mount, 'front')
  for (let i = 0; i < 20; i++) {
    tune('wheels', 1, { rim: i })
    assert.equal(car.rim, i)
  }
  assert.equal(b.cash, cash)
})

test('five-tier modular saves convert once without changing the body, money or fuel', () => {
  const b = initialProfile('Test')
  delete b.tuningVersion
  const car = b.cars[0]
  car.shell = series(6)
  car.parts = { engine: 4, hood: 2, body: 3, tank: 4, wheels: 3, awd: 1 }
  b.stock = [{ part: 'glass', tier: 5 }]
  b.cars.push({ ...structuredClone(car), shell: series(9) })
  b.drops = [{ part: 'suspension', tier: 3, from: 1 }]
  car.fuel = 60
  b.cash = 73
  migrateBodywork(b)
  assert.ok(validProfile(b))
  assert.equal(car.fuel, 60)
  assert.equal(b.cash, 73)
  assert.deepEqual(car.shell, series(6))
  assert.deepEqual(car.parts, { engine: 3, hood: 2, body: 2, tank: 3, wheels: 2, awd: 1 })
  assert.equal(b.stock[0].tier, 3)
  assert.equal(b.drops[0].tier, 2)
  const expected = structuredClone(b)
  migrateBodywork(b)
  assert.deepEqual(b, expected)
  car.parts.engine = 4
  assert.equal(validProfile(b), false)
})
