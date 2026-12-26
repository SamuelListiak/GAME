import WebSocket from 'ws'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const clients = []
async function join(map, name, build = {}) {
  const c = new WebSocket(
    'ws://127.0.0.1:' + (process.env.PORT || 5173) + '/?map=' + map + '&room=' + name
  )
  clients.push(c)
  c.payload = 0
  c.on('message', (raw) => {
    c.payload += raw.length
    const data = JSON.parse(raw)
    if (data.id) {
      c.identity = data.id
      c.history = data.tracks
    } else if (data.cars) c.state = data
  })
  await once(c, 'open')
  c.act = (type, props = {}) => c.send(JSON.stringify({ type, ...props }))
  c.act('join', { build })
  await until(() => c.state?.players.some((u) => u.id === c.identity))
  c.player = () => c.state.players.find((u) => u.id === c.identity)
  c.car = () => c.state.cars.find((p) => p.id === c.identity)
  return c
}
async function until(fn) {
  for (let i = 0; i < 120; i++) {
    if (fn()) return
    await new Promise((r) => setTimeout(r, 25))
  }
  throw Error('timed out waiting for shared state')
}
try {
  const name = 'coop' + Date.now(),
    a = await join(2, name, { rubber: 2, suv: 1, winch: 1 })
  assert(a.state.profile.deep)
  const b = await join(2, name, { power: 2 }),
    c = await join(3, name),
    d = await join(2, name + 'other')
  await until(() => a.state.cars.length === 2)
  assert(!a.state.profile.deep)
  assert.equal(c.state.cars.length, 1)
  assert.equal(d.state.cars.length, 1)
  assert.notEqual(a.car().x, b.car().x)
  b.act('help')
  a.act('rope')
  await until(() => a.car().hook?.id === b.identity)
  b.act('help')
  await until(() => !a.car().hook)
  a.act('seat')
  await until(() => !a.player().seat)
  a.act('input', { keys: { KeyA: true }, yaw: 0 })
  await until(() => a.player().x < -1.97)
  a.act('input', { keys: {} })
  a.act('seat')
  await new Promise((r) => setTimeout(r, 130))
  assert(!a.player().seat)
  b.act('seat')
  await until(() => !b.player().seat)
  a.act('seat')
  await until(() => b.car().driver === a.identity)
  b.act('seat')
  a.act('input', { keys: { KeyW: true } })
  await until(() => b.car().s > 1)
  assert(!b.player().seat)
  assert.equal(b.car().driver, a.identity)
  b.close()
  await until(() => a.state.cars.length === 1 && !a.player().seat)
  const fleet = await Promise.all(Array.from({ length: 8 }, () => join(0, name + 'fleet')))
  await until(() => fleet.every((c) => c.state.cars.length === 8))
  const rear = fleet.find((c) => c.car().s < -5 && Math.abs(c.car().x) < 0.1)
  const front = fleet.find((c) => Math.abs(c.car().s) < 0.1 && Math.abs(c.car().x) < 0.1)
  assert(rear && front)
  const bytes = front._socket.bytesRead,
    payload = front.payload
  rear.act('input', { keys: { KeyW: true } })
  await until(() => fleet.every((c) => c.state.cars.find((q) => q.id === front.identity).s > 0.35))
  rear.act('input', { keys: {} })
  for (const client of fleet) {
    const positions = client.state.cars
    assert(
      positions.find((q) => q.id === front.identity).s -
        positions.find((q) => q.id === rear.identity).s >
        4.06
    )
  }
  const transferred = front._socket.bytesRead - bytes,
    raw = front.payload - payload
  console.log('Eight players, bytes received during push', transferred, 'uncompressed', raw)
  assert(transferred < raw)
  const gone = fleet.find((c) => c !== rear && c !== front)
  gone.close()
  await until(() => front.state.cars.length === 7)
  const late = await join(0, name + 'fleet')
  assert(late.history.length > 0)
  console.log('Eight clients saw the same push, late arrival received tire tracks')
  console.log('Server crew profile, SOS, rope, seat lock, borrowed drive and disconnect passed')
} finally {
  for (const c of clients) c.close()
}

async function request(data) {
  const c = new WebSocket('ws://127.0.0.1:' + process.env.PORT + '/')
  await once(c, 'open')
  const reply = once(c, 'message')
  c.send(JSON.stringify(data))
  return [c, JSON.parse((await reply)[0])]
}
const [host, info] = await request({
  type: 'create',
  map: 3,
  limit: 2,
  name: 'Hidden',
  private: true,
  password: 'trail',
})
try {
  assert(info.code && info.id && info.host === info.id)
  const [, list] = await request({ type: 'list' })
  assert(!list.rooms.some((r) => r.code === info.code))
  const [, denied] = await request({ type: 'join', code: info.code, password: 'bad' })
  assert(denied.error)
  const [friend, ok] = await request({ type: 'join', code: info.code, password: 'trail' })
  assert(ok.id && ok.map === 3)
  const [, full] = await request({ type: 'join', code: info.code, password: 'trail' })
  assert(full.error)
  friend.close()
  console.log('Private room hidden, password checked, map and limit enforced')
} finally {
  host.close()
}
