// Integration • TR-accounts-001, TR-crew-001 • blocking evidence in remaster/tests/network.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { duplexPair } from 'node:stream'
import { WebSocket, WebSocketServer } from 'ws'
import { http } from '../server/http.js'
import { lots } from '../shared/world.js'
import { CFG, basic } from '../shared/config.js'

// Real HTTP upgrade and WebSocket frames over paired in-memory streams.
// Only the network listener is stubbed. All profile writes use an isolated in-memory DB.
async function start(t) {
  const previous = process.env.RIDGE_DB
  const timers = [],
    clients = []
  let wss
  const interval = globalThis.setInterval,
    upgrade = WebSocketServer.prototype.handleUpgrade
  t.mock.method(http, 'listen', () => http)
  t.mock.method(WebSocketServer.prototype, 'handleUpgrade', function (...args) {
    wss = this
    // DuplexPair can complete a close synchronously. Bound any pending ws shutdown timer.
    wss.options.closeTimeout = 100
    return upgrade.apply(this, args)
  })
  t.mock.method(globalThis, 'setInterval', (...args) => {
    const timer = interval(...args)
    timers.push(timer)
    return timer
  })
  t.after(() => {
    for (const timer of timers) clearInterval(timer)
    for (const socket of clients) socket.terminate()
    for (const socket of wss?.clients ?? []) socket.terminate()
    wss?.close()
  })
  process.env.RIDGE_DB = ':memory:'
  try {
    await import('../server/main.js')
  } finally {
    if (previous === undefined) delete process.env.RIDGE_DB
    else process.env.RIDGE_DB = previous
  }
  return async function connect() {
    const socket = new WebSocket('ws://127.0.0.1/', {
      origin: 'http://127.0.0.1',
      closeTimeout: 100,
      createConnection() {
        const [client, server] = duplexPair()
        server.remoteAddress = '127.0.0.1'
        server.setTimeout = () => server
        http.emit('connection', server)
        return client
      },
    })
    clients.push(socket)
    const wait = (predicate) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.off('message', onMessage)
          reject(Error('No matching server reply'))
        }, 8000)
        function onMessage(frame) {
          const packet = JSON.parse(frame)
          if (!packet.error && !predicate(packet)) return
          socket.off('message', onMessage)
          clearTimeout(timer)
          if (packet.error) reject(Error(packet.error))
          else resolve(packet)
        }
        socket.on('message', onMessage)
      })
    const send = (type, data = {}) => socket.send(JSON.stringify({ ...data, type }))
    async function auth(type, name, model) {
      const reply = wait((packet) => packet.welcome === name)
      send(type, { name, model, password: 'only-for-this-memory-db' })
      return (await reply).profile
    }
    async function close() {
      const done = once(socket, 'close')
      socket.close()
      await done
    }
    await once(socket, 'open')
    return { send, wait, auth, close }
  }
}

test('two riders share public cars but retain separate garages, controls, money and saves', async (t) => {
  const connect = await start(t)
  const [a, b] = await Promise.all([connect(), connect()])
  const [first, second] = await Promise.all([
    a.auth('register', 'Pilotka', 4),
    b.auth('register', 'Pilot'),
  ])
  assert.equal(first.cars[0].model, 4)
  assert.equal(second.cars[0].model, 3)
  assert.equal(first.cash, CFG.cash)
  assert.equal(second.cash, CFG.cash)
  const both = (packet) => packet.players?.length === 2
  const get = (packet, name) => packet.players.find((player) => player.name === name)
  const shared = await a.wait(both)
  const one = get(shared, 'Pilotka'),
    two = get(shared, 'Pilot')
  assert.notEqual(one.lot, two.lot)
  assert.equal(one.s.x, lots[one.lot].x)
  assert.equal(two.s.x, lots[two.lot].x)
  assert.deepEqual(one.drops, [])
  for (const key of [
    'profile',
    'cash',
    'records',
    'stock',
    'spares',
    'drops',
    'password',
    'verifier',
    'salt',
  ]) {
    assert.ok(!Object.hasOwn(two, key))
  }
  const saved = a.wait((msg) => msg.profile?.cars[0].saved)
  a.send('panels', { active: 0, changes: { rear: 1 }, cost: 135 })
  a.send('kit')
  a.send('fitAll')
  a.send('tune', { active: 0, part: 'wheels', tier: 1, rim: 19, cost: 0 })
  a.send('save')
  const { profile } = await saved
  assert.equal(profile.cash, CFG.cash - 4300)
  assert.equal(profile.cars[0].rim, 19)
  assert.equal(profile.cars[0].shell.rear, 1)
  assert.equal(profile.cars[0].shell.cabin, 2)
  assert.equal(Object.keys(profile.cars[0].parts).length, basic.length)
  const driving = b.wait((packet) => both(packet) && get(packet, 'Pilotka').s.speed > 1)
  a.send('seat')
  a.send('input', { gas: true })
  const state = await driving
  a.send('input', { gas: false, brake: true })
  const driver = get(state, 'Pilotka'),
    observer = get(state, 'Pilot')
  assert.deepEqual(driver.car.parts, profile.cars[0].parts)
  assert.deepEqual(driver.car.shell, profile.cars[0].shell)
  assert.equal(driver.car.rim, 19)
  assert.equal(driver.foot, null)
  assert.ok(driver.s.z < one.s.z)
  assert.ok(observer.foot)
  assert.equal(observer.s.speed, 0)
  assert.deepEqual(observer.car.parts, {})
  const remaining = b.wait((packet) => packet.players?.length === 1)
  await a.close()
  assert.equal((await remaining).players[0].name, 'Pilot')
  const returning = await connect()
  const restored = await returning.auth('login', 'Pilotka', 0)
  assert.equal(restored.cars[0].model, 4)
  assert.equal(restored.cash, CFG.cash - 4300)
  assert.equal(restored.cars[0].rim, 19)
  assert.equal(restored.cars[0].saved, true)
  assert.deepEqual(restored.cars[0].parts, profile.cars[0].parts)
  assert.deepEqual(restored.cars[0].shell, profile.cars[0].shell)
  assert.ok(restored.cars[0].fuel < profile.cars[0].fuel)
  const reunited = await b.wait(both)
  assert.equal(get(reunited, 'Pilotka').lot, one.lot)
  assert.equal(get(reunited, 'Pilot').lot, two.lot)
  await b.close()
  const other = await connect()
  const untouched = await other.auth('login', 'Pilot')
  assert.deepEqual(untouched, second)
  await Promise.all([other.close(), returning.close()])
})
