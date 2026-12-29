import test from 'node:test'
import assert from 'node:assert/strict'
import { CFG, DRIVE, basic, WORLD } from '../shared/config.js'
import { Drive } from '../shared/drive.js'
import { terrainAt, point, mountains, obstacles, height, anchors, bridgeAt } from '../shared/world.js'
import { roads, lakes, rivers, falls, trackAt, biome } from '../shared/wilderness.js'
import { series } from '../shared/bodywork.js'
import { crown, surveyFor } from '../server/crown.js'
import { award, expeditionReady } from '../server/race.js'
import { weather } from '../server/events.js'
import { initialProfile } from '../server/garage.js'
import { Rider } from '../server/ride.js'
import { broadcast } from '../server/crew.js'

function length(points) {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i]
    total += Math.hypot(a.x - b.x, a.z - b.z)
  }
  return total
}

test('map order, badge numbers, payouts and old personal bests survive the longer courses', () => {
  const names = [
    'Moss Hill',
    'Pine Knoll',
    'Blossom Peak',
    'Lake Crest',
    'Sand Mesa',
    'Temple Rock',
    'Broken Bridge',
    'Eagle Canyon',
    'Wall Ridge',
    'Frost Fang',
    'Ice Throne',
    'White Crown',
  ]
  assert.deepEqual(
    mountains.map((m) => [m.id, m.name]),
    names.map((name, i) => [i + 1, name])
  )
  assert.deepEqual(
    CFG.rewards,
    [800, 1000, 1400, 1800, 2500, 3200, 4200, 5500, 7000, 9000, 12000, 30000]
  )
  const profile = initialProfile('Pilot'),
    car = profile.cars[0]
  profile.discovered = [1, 12]
  profile.records[12] = { seconds: 313, medal: 2 }
  car.stickers[12] = 2
  const p = { profile, car, commit() {}, notify() {} }
  assert.equal(award(p, 12, 1450), 7500)
  assert.deepEqual(profile.records[12], { seconds: 313, medal: 3 })
  assert.equal(car.stickers[12], 3)
  assert.deepEqual(profile.discovered, [1, 12])
  assert.equal(award(p, 12, 2600), 7500)
  assert.deepEqual(profile.records[12], { seconds: 313, medal: 3 })
})

test('the public road network has open centre lines, drivable approaches and unmarked forest paths', () => {
  assert.equal(WORLD.peaks.length, 11)
  assert.ok(roads.reduce((sum, line) => sum + length(line), 0) > 49000)
  for (const line of roads) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i]
      const rise = Math.abs(height(b.x, b.z) - height(a.x, a.z))
      assert.ok(
        rise < 0.31 * Math.hypot(b.x - a.x, b.z - a.z),
        'steep connector near ' + JSON.stringify(b)
      )
      assert.equal(obstacles(b.x, b.z, 1.6).length, 0, 'blocked road near ' + JSON.stringify(b))
    }
  }
  for (const m of mountains.slice(0, 11)) {
    assert.ok(roads.some((line) => line.some((p) => Math.hypot(m.x - p.x, m.z - p.z) < 1)))
    assert.ok(length(m.path) > 850)
  }
  assert.equal(trackAt(-1107, -793).hidden, true)
  assert.equal(terrainAt(-1107, -793).hidden, true)
  assert.ok(!roads.some((r) => r.some((p) => Math.hypot(p.x + 1107, p.z + 793) < 20)))
  assert.deepEqual([lakes.length, rivers.length, falls.length], [5, 4, 2])
  assert.ok(falls.every((f) => f.y - f.h >= 30))
  assert.equal(terrainAt(-4100, -6130).type, 'water')
  assert.equal(biome(-3500, -1670), 'blossom')
  assert.equal(biome(3570, -2600), 'desert')
  assert.equal(biome(2380, -9600), 'alpine')
})

test('White Crown is not in public world data and a local survey matches only the nearby terrain', async () => {
  const local = await import('../shared/world.js?client-only')
  assert.equal(local.mountains.length, 11)
  assert.ok(length(crown.path) > 9600)
  const p = { pos: { x: 0, z: 0 } }
  assert.equal(surveyFor(p), undefined)
  const b = crown.bridges[2]
  for (const v of [125, 1780, (b.start + b.end) / 2, crown.duration - 16]) {
    p.pos = point(crown, v)
    const slice = surveyFor(p)
    assert.equal(slice.profile.length, 4)
    assert.equal(slice.path, undefined)
    assert.ok(slice.lo <= v && slice.hi >= v && slice.hi - slice.lo <= 960)
    assert.equal(slice.offset.length, slice.hi - slice.lo + 1)
    assert.ok(slice.spans.length < crown.bridges.length)
    local.localSurvey(slice)
    assert.ok(local.mountains[11].path.length < crown.path.length / 4)
    for (const dv of [-65, 0, 9]) {
      const { x, z } = point(crown, v + dv, 0.24)
      assert.ok(Math.abs(local.height(x, z) - height(x, z)) < 0.003)
      assert.equal(local.surface(x, z), terrainAt(x, z).type)
      assert.equal(local.bridgeAt(x, z)?.id, bridgeAt(x, z)?.id)
    }
    assert.equal(surveyFor(p), undefined)
  }
  p.pos = { x: 0, z: 0 }
  const unload = surveyFor(p)
  assert.equal(unload, null)
  local.localSurvey(unload)
  assert.equal(local.mountains.length, 11)
  assert.equal(local.forbiddenZones.length, 11)
})

test('a remote client cannot follow a secret ascent through multiplayer snapshots', (t) => {
  const players = new Map()
  for (const name of ['Village', 'Climber', 'Partner']) {
    const p = new Rider(name, players.size, initialProfile(name), () => {})
    t.after(() => p.drive.free())
    if (name !== 'Village') {
      const { x, z } = point(crown, 2500 - players.size * 6)
      p.drive.reset(x, z)
      p.state = p.drive.snapshot()
    }
    p.messages = []
    p.send = (data) => p.messages.push(data)
    players.set(name, p)
  }
  broadcast(players, 1000)
  const [outside, inside] = players.values()
  assert.equal(outside.messages.length, 1)
  assert.deepEqual(
    outside.messages[0].players.map((p) => p.name),
    ['Village']
  )
  assert.ok(inside.messages[0].survey)
  assert.ok(inside.messages[1].players.some((p) => p.name === 'Partner'))
})

test('every equipment slot, a complete T3 shell and all recovery gear are required', () => {
  const parts = { ...Object.fromEntries(basic.map((key) => [key, 3])), awd: 1, tow: 1, winch: 1 }
  const car = { shell: series(9), saved: true, parts }
  assert.ok(expeditionReady(car))
  assert.ok(!expeditionReady({ ...car, saved: false }))
  for (const component of Object.keys(car.shell))
    assert.ok(!expeditionReady({ ...car, shell: { ...car.shell, [component]: 5 } }))
  for (const key of Object.keys(parts))
    assert.ok(!expeditionReady({ ...car, parts: { ...parts, [key]: parts[key] - 1 } }))
})

test('regional fronts cycle through each hazard and the final climb has no idle gap', () => {
  function kinds(m, seconds) {
    const p = { pos: point(m, 150), driving: true, car: { parts: { body: 3 }, wear: 0 } }
    const result = new Set()
    for (let i = 0; i < seconds; i++) {
      assert.ok(Number.isFinite(weather(p, i * 1000)))
      if (m === crown) assert.ok(p.weather)
      if (p.weather?.strength > 0.5) result.add(p.weather.kind)
    }
    return result
  }
  assert.deepEqual(kinds(mountains[0], 400), new Set(['rain', 'storm']))
  assert.deepEqual(kinds(mountains[4], 690), new Set(['tornado', 'sandstorm', 'rockfall']))
  assert.deepEqual(kinds(crown, 180), new Set(['avalanche', 'landslide', 'rockfall', 'blizzard']))
})

function accelerate(driver, tier, seconds, rope) {
  const stats = { engine: tier, wheels: tier, suspension: tier, awd: tier === 3 }
  for (let i = 0; i < DRIVE.hz * seconds; i++) driver.step({ gas: true, gear: 1 }, stats, rope)
  return driver.snapshot()
}

test('a starter spins and bogs down in a real mud field, a stretched winch pulls it free', (t) => {
  const x = 35,
    z = -802
  assert.ok(terrainAt(x, z).deep)
  const truck = new Drive(x, z)
  t.after(() => truck.free())
  const stuck = accelerate(truck, 1, 3)
  assert.ok(stuck.sink > 0.95 && stuck.dirt > 0.2 && Math.abs(stuck.speed) < 0.1)
  const target = anchors(x, z, CFG.cable).find((a) => a.z < z - 8)
  assert.ok(target)
  const pulled = accelerate(truck, 1, 0.8, { ...target, side: 'front', length: 5 })
  assert.ok(pulled.sink < 0.2 && pulled.z < stuck.z - 0.45)
  truck.reset(x, z)
  assert.ok(accelerate(truck, 3, 3).z < z - 6)
})

test('the stock drivetrain stalls on the Temple Rock ramp and full equipment climbs it', (t) => {
  const { x, z } = point(mountains[5], 431)
  const truck = new Drive(x, z)
  t.after(() => truck.free())
  assert.ok(accelerate(truck, 1, 3).z >= z)
  truck.reset(x, z)
  assert.ok(accelerate(truck, 3, 3).z < z - 6)
})

test('rain washes off mud, blizzards reduce grip and an avalanche can push a car backwards', (t) => {
  const truck = new Drive(0, 0, 0, { height: () => 0, surface: () => 'grass', obstacles: () => [] })
  t.after(() => truck.free())
  function run(kind, impact = 0) {
    truck.reset(0, 0)
    truck.dirt = 0.8
    const stats = { engine: 1, wheels: 1, weather: kind ? { kind, strength: 1, impact } : null }
    for (let i = 0; i < 2 * DRIVE.hz; i++) truck.step({ gas: true, gear: 1 }, stats)
    return truck.snapshot()
  }
  const dry = run(null),
    rain = run('storm')
  assert.ok(rain.dirt < dry.dirt && rain.speed < dry.speed)
  assert.ok(run('blizzard').speed < dry.speed)
  assert.ok(run('avalanche', 0.8).speed < 0)
})
