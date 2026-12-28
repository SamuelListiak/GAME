import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { createServer } from 'node:http'
import { WebSocket } from 'ws'
import { accounts } from '../server/accounts.js'

// Run through the same ws callbacks without binding a port or touching player data.
function server(t) {
  const before = process.env.RIDGE_DB
  process.env.RIDGE_DB = ':memory:'
  const online = new Map()
  const wss = accounts(
    createServer(),
    () => ({ money: 5000 }),
    (name, lot, p, send, save) => {
      online.set(name, lot)
      return {
        message(m) {
          if (m.type === 'spend') {
            p.money -= 100
            save()
            send({ money: p.money })
          }
        },
        close() {
          online.delete(name)
        },
      }
    }
  )
  if (before === undefined) delete process.env.RIDGE_DB
  else process.env.RIDGE_DB = before
  const sockets = []
  t.after(() => {
    for (const ws of sockets) ws.close()
    wss.close()
  })
  function connect() {
    const ws = new EventEmitter()
    ws.readyState = WebSocket.OPEN
    ws.close = (code) => {
      ws.readyState = WebSocket.CLOSED
      ws.emit('close', code)
    }
    ws.send = (json) => ws.emit('reply', JSON.parse(json))
    ws.write = (m) => ws.emit('message', JSON.stringify(m), false)
    ws.ask = async (m) => {
      const response = once(ws, 'reply', { signal: AbortSignal.timeout(10000) })
      ws.write(m)
      return (await response)[0]
    }
    wss.emit('connection', ws, { socket: { remoteAddress: '127.0.0.1' } })
    sockets.push(ws)
    return ws
  }
  return { connect, online, wss }
}
const register = { type: 'register', name: 'Žofia_8', password: 'Ukážka-201' }
const login = { ...register, type: 'login', name: 'žofia_8' }

test('account identity and profile survive disconnect, with a single active session', async (t) => {
  const { connect, online } = server(t)
  const a = connect(),
    b = connect()
  assert.deepEqual(await a.ask({ ...register, profile: { money: 9e9 } }), {
    welcome: register.name,
    profile: { money: 5000 },
  })
  assert.equal(online.get(register.name), 0)
  assert.ok((await a.ask(login)).error)
  assert.ok((await b.ask(login)).error)
  for (let i = 0; i < 40; i++) a.write({ type: 'input', gas: true })
  assert.deepEqual(await a.ask({ type: 'spend' }), { money: 4900 })
  a.close()
  assert.equal(online.size, 0)
  assert.ok((await b.ask({ ...login, password: 'bad-pass' })).error)
  assert.deepEqual(await b.ask(login), { welcome: register.name, profile: { money: 4900 } })
  assert.equal(online.get(register.name), 0)
})
test('concurrent registration yields one account and one lot', async (t) => {
  const { online, connect } = server(t)
  const result = await Promise.all([connect().ask(register), connect().ask(register)])
  assert.equal(result.filter((r) => r.welcome).length, 1)
  assert.equal(result.filter((r) => r.error).length, 1)
  assert.equal(online.size, 1)
})
test('eight unique lots, ninth player can enter after a disconnect', async (t) => {
  const { online, connect } = server(t)
  const players = []
  for (let i = 0; i < 8; i++) {
    const player = connect()
    assert.ok((await player.ask({ ...register, name: 'Pilot' + i })).welcome)
    assert.equal(online.get('Pilot' + i), i)
    players.push(player)
  }
  const last = connect()
  assert.ok((await last.ask(register)).error)
  players[3].close()
  assert.ok((await last.ask(register)).welcome)
  assert.equal(online.get(register.name), 3)
})
test('origin, credential and packet guards', async (t) => {
  const { connect, wss, online } = server(t)
  const previousOrigin = process.env.RIDGE_ORIGIN
  process.env.RIDGE_ORIGIN = 'https://game.example.ts.net:8444'
  const check = (host, origin) =>
    wss.options.verifyClient({ req: { headers: { host, origin }, socket: {} } })
  try {
    assert.equal(check('localhost:3080', 'http://localhost:3080'), true)
    assert.equal(check('127.0.0.1:3080', 'http://127.0.0.1:3080'), true)
    assert.equal(check('game.example.ts.net:8444', 'https://game.example.ts.net:8444'), true)
    assert.equal(check('elsewhere.test', 'https://elsewhere.test'), false)
    assert.equal(check('localhost:3080', 'https://localhost:3080'), false)
    assert.equal(check('localhost:3080', undefined), false)
  } finally {
    if (previousOrigin === undefined) delete process.env.RIDGE_ORIGIN
    else process.env.RIDGE_ORIGIN = previousOrigin
  }
  const c = connect()
  for (const bad of [
    { model: 0 },
    { model: 1 },
    { model: 2 },
    { model: '4' },
    { model: null },
    { name: '' },
    { name: '<bad>' },
    { password: 3 },
    { password: '1234' },
    { type: 'input' },
  ])
    assert.ok((await c.ask({ ...register, ...bad })).error)
  c.emit('message', '{', false)
  assert.equal(c.readyState, WebSocket.CLOSED)
  const flood = connect()
  for (let i = 0; i < 150; i++) flood.write({ type: 'input' })
  assert.equal(flood.readyState, WebSocket.CLOSED)
  assert.equal(online.size, 0)
})
