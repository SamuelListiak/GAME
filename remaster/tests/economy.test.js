// Integration • TR-economy-001 • blocking evidence in remaster/tests/economy.test.js
import assert from 'node:assert/strict'
import test from 'node:test'
import { CFG, SHOP, RACE, basic } from '../shared/config.js'
import { approach, lots, mountains, pumps } from '../shared/world.js'
import { Rider, distance } from '../server/ride.js'
import {
  initialProfile,
  chassis,
  garageAction,
  enterWorkshop,
  roadTick,
  service,
} from '../server/garage.js'
import { award, race, logRoute, rescue, towHome } from '../server/race.js'
import { series, quote } from '../shared/bodywork.js'
import { createMarket } from '../server/market.js'

const bronze = [800, 1000, 1400, 1800, 2500, 3200, 4200, 5500, 7000, 9000, 12000, 30000]
function fixture(t) {
  const p = new Rider('Jazdec', 0, initialProfile('Jazdec'), () => {})
  const market = createMarket(() => 0.5)
  p.commit = () => {
    p.saved = structuredClone(p.profile)
  }
  t.after(() => p.drive.free())
  enterWorkshop(p)
  function act(type, data = {}) {
    const packet = { ...data, type }
    if (!garageAction(p, packet, market)) p.action(packet)
  }
  act('kit')
  act('fitAll')
  act('save')
  assert.equal(p.profile.cash, CFG.cash - 4300)
  assert.ok(p.car.saved)
  return { p, act, market }
}
test('base rewards and kit prices match all agreed tiers', () => {
  assert.deepEqual(CFG.rewards, bronze)
  const market = createMarket(() => 0.5)
  for (const [i, total] of [4300, 4000, 16000].entries())
    assert.equal(
      basic.reduce((n, k) => n + market.price(k, i + 1), 0) +
        (i ? 0 : quote(initialProfile('Test'), series(1)).cost),
      total
    )
})
test('medals pay once per account, old times and badges never downgrade', (t) => {
  for (const { id } of mountains) {
    const { p } = fixture(t),
      base = bronze[id - 1],
      gold = CFG.gold[id - 1],
      silver = gold * CFG.silver
    assert.equal(award(p, id, silver + 0.01), base)
    assert.equal(award(p, id, silver), base / 4)
    assert.equal(award(p, id, gold), base / 4)
    assert.equal(p.profile.cash, CFG.cash - 4300 + base * 1.5)
    assert.equal(award(p, id, gold - 0.1), base / 4)
    assert.equal(award(p, id, silver + 2), base / 4)
    assert.equal(p.car.stickers[id], 3)
    assert.deepEqual(p.saved.records[id], { seconds: gold - 0.1, medal: 3 })
    assert.equal(p.saved.cash, CFG.cash - 4300 + base * 2)
  }
})
test('direct bronze-to-gold improvement after changing frames pays only the difference', (t) => {
  const { p, act } = fixture(t)
  assert.equal(award(p, 1, CFG.gold[0] * 2), 800)
  p.profile.cars.push({ ...structuredClone(p.car), shell: series(5), stickers: {} })
  act('slot', { index: 1 })
  assert.equal(p.profile.active, 1)
  assert.equal(award(p, 1, CFG.gold[0]), 400)
  assert.equal(p.car.stickers[1], 3)
  act('slot', { index: 0 })
  assert.equal(p.car.stickers[1], 1)
  assert.equal(award(p, 1, CFG.gold[0] * 1.3), 200)
  assert.equal(p.car.stickers[1], 2)
  assert.equal(p.profile.records[1].medal, 3)
})
test('first gold and first silver pay full bonus', (t) => {
  for (const { id } of mountains) {
    const i = id - 1
    assert.equal(award(fixture(t).p, id, CFG.gold[i]), bronze[i] * 1.5)
    assert.equal(award(fixture(t).p, id, CFG.gold[i] * CFG.silver), bronze[i] * 1.25)
  }
})
test('demand and randomness respect both price caps and drift back to base', () => {
  let noise = 1
  const m = createMarket(() => noise)
  const base = m.price('engine', 2)
  m.bought('engine')
  assert.ok(m.price('engine', 2) > base)
  assert.equal(m.price('wheels', 2), base)
  for (const end of [1, 0]) {
    noise = end
    for (let i = 0; i < 100; i++) {
      m.update()
      for (const item of Object.keys(CFG.prices)) {
        const start = basic.includes(item) ? 2 : 1,
          stop = basic.includes(item) ? 3 : 1
        for (let tier = start; tier <= stop; tier++) {
          const price = m.price(item, tier),
            anchor = tier === 1 ? CFG.prices[item] : CFG.upgrades[tier] / basic.length
          assert.ok(price >= anchor * 0.8 && price <= anchor * 1.2)
        }
      }
    }
    assert.equal(m.price('winch', 1), CFG.prices.winch * (end ? 1.2 : 0.8))
    noise = 0.5
    for (let i = 0; i < 60; i++) m.update()
    assert.equal(m.price('winch', 1), CFG.prices.winch)
  }
})
test('buyer cannot spend stale price after another sale', (t) => {
  const { p, act, market } = fixture(t)
  const cost = market.price('winch', 1)
  market.bought('winch')
  act('buy', { part: 'winch', cost })
  assert.equal(p.profile.cash, CFG.cash - 4300)
  assert.equal(p.profile.stock.length, 0)
})
test('crossing the finish before the gates or leaving the route cannot generate money', (t) => {
  const { p, act } = fixture(t),
    m = mountains[0]
  act('seat')
  Object.assign(p.state, m.path[0])
  race(p, 1000)
  assert.equal(p.run.next, 1)
  assert.deepEqual(p.saved.discovered, [1])
  Object.assign(p.state, m.path.at(-1))
  race(p, 10000)
  assert.equal(p.run.next, 1)
  assert.equal(p.profile.cash, CFG.cash - 4300)
  Object.assign(p.state, lots[0])
  race(p, 11000)
  assert.equal(p.run, null)
  assert.deepEqual(p.profile.records, {})
})
test('stranded at zero balance: tow follows the route, job covers repair and refuelling', (t) => {
  const { p, act } = fixture(t)
  act('seat')
  p.profile.cash = 0
  p.car.fuel = 0
  p.car.wear = 0.25
  const lot = lots[p.lot]
  logRoute(p)
  for (const { x, z } of [
    { x: lot.x, z: lot.z - 12 },
    { x: lot.x + 12, z: lot.z - 12 },
  ]) {
    p.drive.reset(x, z)
    p.state = p.drive.snapshot()
    logRoute(p)
  }
  rescue(p)
  let corner = false
  for (let i = 0; i < CFG.step * 5 && p.busy; i++) {
    const before = p.state
    towHome(p)
    assert.ok(distance(before, p.state) <= RACE.rescueSpeed / CFG.step + 0.001)
    if (distance(p.state, { x: lot.x, z: lot.z - 12 }) < 0.01) corner = true
  }
  assert.ok(corner && !p.busy && !p.driving)
  assert.equal(p.profile.cash, 0)
  assert.equal(p.car.fuel, SHOP.rescueFuel)
  assert.ok(distance(p.state, lot) < 0.01)
  act('job')
  for (let i = 0; i < CFG.step * CFG.jobSeconds; i++) service(p)
  assert.equal(p.profile.cash, CFG.job)
  act('repair')
  assert.equal(p.car.wear, 0)
  assert.ok(p.profile.cash >= CFG.fuelPrice)
})
for (const m of mountains.slice(0, 3)) {
  test(m.name + ' • real stock roadTick ascent triggers gates and one payout', (t) => {
    const { p, act } = fixture(t)
    act('seat')
    Object.assign(p.state, pumps[0])
    act('fill')
    for (let i = 0; i < CFG.step * CFG.fillSeconds; i++) service(p)
    const startFuel = p.car.fuel,
      startCash = p.profile.cash
    assert.equal(startFuel, CFG.capacity[1])
    assert.equal(startCash, CFG.cash - 4300 - CFG.fuelPrice)
    // Set up at trailhead. After this point, only the actual manual controls move the vehicle.
    p.drive.reset(m.x, m.z, -Math.atan2(m.s, m.c))
    p.state = p.drive.snapshot()
    race(p, 0)
    act('gear', { dir: 1 })
    let last = 1
    for (let n = 1; n <= CFG.step * 180 && p.run; n++) {
      const { x, z, yaw, speed } = p.state
      const { u, t: progress } = approach(m, x, z)
      const next = Math.min(1, progress + Math.max(4, Math.abs(speed) * 0.66) / m.duration)
      const du = m.offset(next) - u,
        dv = (next - progress) * m.duration
      const heading = -Math.atan2(m.s * dv + m.c * du, m.c * dv - m.s * du)
      const diff = Math.atan2(Math.sin(heading - yaw), Math.cos(heading - yaw))
      act('input', { gas: true, left: diff > 0.05, right: diff < -0.05 })
      roadTick(p)
      logRoute(p)
      race(p, (n * 1000) / CFG.step)
      if (p.run) {
        assert.ok(p.run.next === last || p.run.next === last + 1)
        last = p.run.next
      }
    }
    assert.equal(last, m.path.length - 1)
    assert.equal(p.run, null)
    const record = p.saved.records[m.id]
    assert.ok(record.seconds > 0 && record.medal >= 1)
    assert.equal(p.profile.cash, startCash + bronze[m.id - 1] * CFG.bonus[record.medal])
    assert.ok(p.car.fuel > 0 && p.car.fuel < startFuel)
    assert.equal(p.car.stickers[m.id], record.medal)
    t.diagnostic(
      record.seconds.toFixed(2) +
        ' s, ' +
        (startFuel - p.car.fuel).toFixed(2) +
        ' l, ' +
        record.medal +
        ' / 3'
    )
  })
}
test('fully upgraded parts and fitted accessories have no fabricated next-tier price', () => {
  const parts = Object.fromEntries(Object.keys(CFG.prices).map((k) => [k, basic.includes(k) ? 3 : 1]))
  const prices = createMarket(() => 0.5).list({ parts })
  for (const price of Object.values(prices)) assert.equal(price, null)
})
test('a blank second frame cannot claim emergency work while a complete car is available', (t) => {
  const { p, act } = fixture(t)
  p.profile.cars.push(chassis(0), chassis(1))
  act('slot', { index: 2 })
  assert.equal(p.profile.active, 2)
  assert.equal(p.profile.drops.length, 0)
  assert.ok(p.profile.cars[0].saved)
  act('job')
  assert.ok(!p.busy)
})

test('a visit home clears the previous expedition from the tow route', (t) => {
  const { p, act } = fixture(t)
  act('seat')
  const { x, z } = lots[p.lot]
  for (const distance of [0, 6, 12, 6, 0, 6]) {
    p.drive.reset(x, z - distance)
    p.state = p.drive.snapshot()
    logRoute(p)
  }
  assert.equal(p.route.length, 2)
  assert.equal(p.route.at(-1).z, z - 6)
})
