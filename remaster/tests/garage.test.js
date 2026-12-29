// Integration • TR-garage-001 • blocking evidence in remaster/tests/garage.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { series } from '../shared/bodywork.js'
import { CFG, SHOP, basic, spot } from '../shared/config.js'
import { lots, pumps } from '../shared/world.js'
import { Rider } from '../server/ride.js'
import {
  chassis,
  initialProfile,
  garageAction,
  enterWorkshop,
  service,
  roadTick,
  ready,
} from '../server/garage.js'

function workshop(t, profile = initialProfile('Terka')) {
  const messages = [],
    purchases = [],
    saved = []
  const market = {
    price: (part, tier) => (tier === 1 ? CFG.prices[part] : CFG.upgrades[tier] / basic.length),
    bought: (part) => purchases.push(part),
  }
  const rider = new Rider('Terka', 0, profile, (text) => messages.push(text))
  t.after(() => rider.drive.free())
  rider.commit = () => saved.push(structuredClone(profile))
  enterWorkshop(rider)
  function act(type, data = {}) {
    const packet = { ...data, type }
    if (!garageAction(rider, packet, market)) rider.action(packet)
  }
  function assemble() {
    act('kit')
    act('fitAll')
    act('save')
  }
  return { rider, profile, act, assemble, saved, messages, purchases }
}
// A returning player can still have spare frames and parts left on the
// ground by the legacy dealership. New accounts build on their own chassis.
function legacyTransfer(profile, model) {
  const donor = profile.cars[profile.active]
  profile.drops = Object.entries(donor.parts).map(([part, tier]) => ({
    part,
    tier,
    from: profile.active,
  }))
  donor.parts = {}
  profile.cars.push({ ...chassis(model), shell: series(5) })
  profile.active = profile.cars.length - 1
}
function inventory(profile) {
  const parts = profile.cars.flatMap((c) =>
    Object.entries(c.parts).map(([part, tier]) => ({ part, tier }))
  )
  return [...parts, ...profile.drops, ...profile.stock].map((d) => d.part + '-' + d.tier).sort()
}

test('starter budget, incomplete builds and first departure require an explicit save', (t) => {
  const { act, rider, profile, saved } = workshop(t)
  assert.equal(profile.cash, CFG.cash)
  assert.deepEqual(inventory(profile), [])
  act('save')
  act('seat')
  assert.equal(rider.driving, false)
  act('kit')
  act('kit')
  assert.equal(profile.cash, CFG.cash - 4300)
  assert.equal(profile.stock.length, basic.length)
  act('fitAll')
  assert.ok(ready(rider.car))
  assert.equal(rider.car.fuel, SHOP.initialFuel)
  assert.equal(profile.stock.length, 0)
  act('seat')
  assert.equal(rider.driving, false)
  act('save')
  assert.ok(saved.at(-1).cars[0].saved)
  act('seat')
  assert.equal(rider.driving, true)
  act('new', { model: 0 })
  assert.equal(profile.cars.length, 1)
})

test('purchase uses server price, checks cash, charges once and permits only front or rear', (t) => {
  const { act, assemble, rider, profile, purchases } = workshop(t)
  assemble()
  const buy = { part: 'winch', cost: CFG.prices.winch }
  act('buy', { ...buy, cost: 0 })
  act('buy', { part: '__proto__', cost: 0 })
  const available = profile.cash
  profile.cash = CFG.prices.awd - 1
  act('buy', { part: 'awd', cost: CFG.prices.awd })
  assert.equal(profile.cash, CFG.prices.awd - 1)
  profile.cash = available
  assert.equal(profile.cash, CFG.cash - 4300)
  act('buy', buy)
  act('buy', buy)
  assert.deepEqual(purchases, ['winch'])
  assert.equal(profile.cash, CFG.cash - 4300 - buy.cost)
  const mount = { index: 0, part: 'winch', tier: 1 }
  act('mount', { ...mount, side: 'side' })
  assert.equal(profile.stock.length, 1)
  act('mount', { ...mount, side: 'rear' })
  assert.equal(rider.car.mount, 'rear')
  assert.equal(rider.car.saved, false)
  assert.equal(profile.stock.length, 0)
  act('remount', { side: 'front' })
  assert.equal(rider.car.mount, 'front')
  act('buy', buy)
  assert.deepEqual(purchases, ['winch'])
})

test('slot, drop and reload preserve unique parts, the tank contents and permanent stickers', (t) => {
  const { act, profile, assemble, rider, saved } = workshop(t)
  assemble()
  const old = rider.car
  old.stickers[1] = 3
  old.fuel = 8
  const parts = inventory(profile)
  act('new', { model: 2 })
  assert.equal(profile.cars.length, 1)
  legacyTransfer(profile, 1)
  assert.equal(profile.active, 1)
  assert.deepEqual(old.parts, {})
  assert.deepEqual(inventory(profile), parts)
  const index = profile.drops.findIndex((d) => d.part === 'tank')
  const transfer = { drop: true, index, part: 'tank', tier: 1 }
  act('mount', transfer) // out of reach
  assert.equal(rider.car.parts.tank, undefined)
  Object.assign(rider.foot, spot(lots[0], index))
  for (const forged of [
    { tier: 5 },
    { part: 'wheels' },
    { index: -1 },
    { index: '0' },
    { index: 0.5 },
    { drop: false },
  ]) {
    act('mount', { ...transfer, ...forged })
    assert.equal(rider.car.parts.tank, undefined)
  }
  act('mount', transfer)
  act('mount', transfer)
  assert.equal(rider.car.parts.tank, 1)
  assert.equal(rider.car.fuel, 8)
  assert.equal(old.fuel, 0)
  assert.deepEqual(inventory(profile), parts)
  const reloaded = workshop(t, saved.at(-1))
  reloaded.act('slot', { index: 0 })
  assert.deepEqual(reloaded.rider.car.stickers, { 1: 3 })
  assert.equal(reloaded.rider.car.parts.tank, undefined)
  assert.equal(reloaded.rider.car.saved, false)
  assert.equal(reloaded.profile.drops.length, 0)
  assert.equal(Object.keys(reloaded.rider.car.parts).length, basic.length - 1)
  reloaded.act('slot', { index: 1 })
  reloaded.act('slot', { index: 0 })
  assert.deepEqual(inventory(reloaded.profile), parts)
})
test('unclaimed parts return on slot switch across a full legacy garage', (t) => {
  const { act, assemble, rider, profile } = workshop(t)
  assemble()
  const initial = inventory(profile)
  legacyTransfer(profile, 1)
  while (profile.cars.length < SHOP.maxSlots) profile.cars.push(chassis(0))
  act('slot', { index: SHOP.maxSlots - 1 })
  assert.equal(profile.cars.length, SHOP.maxSlots)
  act('slot', { index: 0 })
  assert.equal(rider.car.saved, true)
  assert.deepEqual(inventory(profile), initial)
  assert.ok(ready(rider.car))
})
test('paint must be in hand, within range, and saved before driving', (t) => {
  const { act, rider, assemble } = workshop(t)
  assemble()
  const color = CFG.paint[1]
  act('car', { color })
  act('spray', { color: '#123456' })
  act('car')
  assert.notEqual(rider.car.paint, color)
  act('spray', { color })
  assert.deepEqual(rider.hand, { color })
  const foot = { ...rider.foot }
  rider.foot.z += CFG.range + 1
  act('car')
  assert.notEqual(rider.car.paint, color)
  rider.foot = foot
  act('car')
  assert.equal(rider.car.paint, color)
  assert.equal(rider.hand, null)
  assert.equal(rider.car.saved, false)
})
test('refuelling is paid once on the final tick, with tank capacity applied', (t) => {
  const { act, assemble, rider, profile } = workshop(t)
  assemble()
  act('seat')
  act('fill')
  assert.ok(!rider.busy)
  Object.assign(rider.state, pumps[0])
  rider.car.parts.tank = 2
  rider.state.speed = 2
  act('fill')
  assert.ok(!rider.busy)
  rider.state.speed = 0
  act('fill')
  assert.equal(rider.busy.type, 'fill')
  for (let i = 1; i < CFG.fillSeconds * CFG.step; i++) service(rider)
  assert.equal(rider.car.fuel, SHOP.initialFuel)
  assert.equal(profile.cash, CFG.cash - 4300)
  service(rider)
  assert.equal(rider.car.fuel, CFG.capacity[2])
  assert.equal(profile.cash, CFG.cash - 4300 - CFG.fuelPrice)
  act('fill')
  assert.ok(!rider.busy)
})
test('leaving the pump cancels fill without charge or fuel gain', (t) => {
  const { act, assemble, rider, profile } = workshop(t)
  assemble()
  act('seat')
  Object.assign(rider.state, pumps[0])
  act('fill')
  Object.assign(rider.state, lots[0])
  service(rider)
  assert.ok(!rider.busy)
  assert.equal(rider.car.fuel, SHOP.initialFuel)
  assert.equal(profile.cash, CFG.cash - 4300)
})
test('workshop job holds foot movement until completion and pays exactly once', (t) => {
  const { act, rider, profile } = workshop(t)
  profile.cash = 0
  act('job')
  const before = structuredClone(rider.foot)
  act('input', { up: true })
  for (let i = 0; i < CFG.jobSeconds * CFG.step; i++) roadTick(rider)
  assert.deepEqual(rider.foot, before)
  assert.equal(profile.cash, CFG.job)
  assert.equal(rider.busy, null)
  roadTick(rider)
  assert.equal(profile.cash, CFG.job)
  assert.ok(rider.foot.z < before.z)
})
test('using a larger dropped tank consumes the donor fuel exactly once', (t) => {
  const { act, rider, profile, assemble } = workshop(t)
  assemble()
  const old = rider.car
  old.parts.tank = 2
  old.fuel = 8
  legacyTransfer(profile, 0)
  act('buy', { part: 'tank', cost: CFG.prices.tank })
  act('fitAll')
  assert.equal(rider.car.parts.tank, 1)
  const index = profile.drops.findIndex((d) => d.part === 'tank')
  Object.assign(rider.foot, spot(lots[0], index))
  act('mount', { index, part: 'tank', tier: 2, drop: true })
  assert.equal(old.fuel, 0)
  assert.equal(rider.car.fuel, 8 + SHOP.initialFuel)
  assert.equal(rider.car.parts.tank, 2)
})
test('only a starter is free at registration and retired frame purchases never spend money', (t) => {
  for (const id of CFG.starters) assert.equal(initialProfile('Test', id).cars[0].model, id)
  for (const id of [0, 1, 2, -1, '3', null]) assert.throws(() => initialProfile('Test', id))
  const { act, profile } = workshop(t)
  for (const id of [0, 1, 2, '0', -1, null, 5]) act('new', { model: id, cost: 0 })
  assert.equal(profile.cash, CFG.cash)
  assert.equal(profile.cars.length, 1)
  profile.cash = CFG.frames[0]
  act('new', { model: 0, cost: 0 })
  assert.equal(profile.cash, CFG.frames[0])
  assert.equal(profile.cars.length, 1)
})
