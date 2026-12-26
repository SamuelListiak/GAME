import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { WebSocketServer } from 'ws'
import { randomUUID, randomBytes, createHash, timingSafeEqual } from 'node:crypto'

const types = { js: 'text/javascript', css: 'text/css', html: 'text/html', woff2: 'font/woff2' }
const server = http.createServer(async (req, res) => {
  const path = req.url.split('?')[0]
  const file =
    path === '/three.js'
      ? 'node_modules/three/build/three.module.js'
      : path === '/'
        ? 'public/index.html'
        : /^\/[\w-]+\.(js|css|html)$/.test(path)
          ? 'public' + path
          : path === '/three.core.js'
            ? 'node_modules/three/build/three.core.js'
            : /^\/barlow(-condensed)?-latin(-ext)?-\d00-normal.woff2$/.test(path)
              ? 'node_modules/@fontsource/' +
                (path.includes('condensed') ? 'barlow-condensed' : 'barlow') +
                '/files' +
                path
              : null
  try {
    if (!file) throw Error()
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[file.split('.').pop()] })
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})
import { createRoom } from './public/session.js'
const hub = new WebSocketServer({
    server,
    maxPayload: 4096,
    perMessageDeflate: { zlibDeflateOptions: { level: 2, memLevel: 6 }, concurrencyLimit: 4 },
  }),
  rooms = new Map()
const legacy = new Map(),
  resumes = new Map()
const passwordDigest = (salt, password) => createHash('sha256').update(salt).update(password).digest()
function openRoom(map, name, limit, hidden, password, key) {
  let code
  do code = randomBytes(4).toString('hex').toUpperCase()
  while (rooms.has(code))
  const salt = randomBytes(16)
  const room = Object.assign(createRoom(map, Math.random() * 40), {
    code,
    name,
    limit,
    hidden,
    key,
    salt,
    secret: password ? passwordDigest(salt, password) : null,
    host: null,
    online: new Set(),
  })
  rooms.set(code, room)
  if (key) legacy.set(key, room)
  return room
}
function remove(member) {
  const { room, u, token } = member
  resumes.delete(token)
  room.leave(u.id)
  if (!room.players.size) {
    rooms.delete(room.code)
    if (room.key) legacy.delete(room.key)
  }
}
function summary(r) {
  return {
    code: r.code,
    name: r.name,
    map: r.route.map,
    limit: r.limit,
    count: r.players.size,
    host: r.host,
    locked: !!r.secret,
  }
}
hub.on('connection', (socket, req) => {
  const args = new URLSearchParams(req.url.split('?')[1])
  let member,
    leaving = false,
    tokens = 120,
    lastAction = performance.now()
  const send = (data) => socket.send(JSON.stringify(data))
  function reject(error) {
    send({ error })
    socket.close(1008, error)
  }
  const deadline = setTimeout(() => socket.close(1008, 'Join timeout'), 10000)
  socket.alive = true
  socket.on('pong', () => (socket.alive = true))
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    clearTimeout(deadline)
    if (!member) return
    const { room, u } = member
    room.online.delete(u.id)
    if (room.host === u.id) room.host = room.online.values().next().value || null
    if (!member.token || leaving) return remove(member)
    room.action(u, { type: 'input', paused: true })
    member.timer = setTimeout(() => remove(member), 15000)
  })
  socket.on('message', (raw) => {
    if (socket.readyState !== 1 || leaving) return
    const now = performance.now()
    tokens = Math.min(120, tokens + (now - lastAction) * 0.06) - 1
    lastAction = now
    if (tokens < 0) return reject('Too many messages')
    let msg
    try {
      msg = JSON.parse(raw)
    } catch {
      return reject('Invalid message')
    }
    if (!msg || typeof msg.type !== 'string') return reject('Invalid message')
    if (member) {
      if (msg.type === 'leave') {
        leaving = true
        return socket.close(1000)
      }
      if (msg.type === 'restart') {
        const { room, u } = member
        const car = room.cars.get(u.id)
        if (car.driver && car.driver !== u.id)
          return send({ notice: 'Wait for the other driver to leave your vehicle' })
        room.leave(u.id)
        member.u = room.join(u.id, msg.build || car.build)
        room.cars.get(u.id).version = (car.version || 0) + 1
        send({ restarted: true })
        return
      }
      if (msg.type === 'shift' && !Number.isInteger(msg.gear) && msg.delta !== 1 && msg.delta !== -1)
        return
      const notice = member.room.action(member.u, msg)
      if (notice) send({ notice })
      return
    }
    if (msg.type === 'list') {
      send({ rooms: [...rooms.values()].filter((r) => !r.hidden && r.online.size).map(summary) })
      return socket.close()
    }
    if (msg.type === 'resume') {
      const saved = resumes.get(msg.token)
      if (!saved || !saved.timer) return reject('Session expired')
      clearTimeout(saved.timer)
      saved.timer = null
      member = saved
    } else {
      let room
      const password = msg.password ?? ''
      if (typeof password !== 'string' || password.length > 64) return reject('Invalid password')
      if (msg.type === 'create') {
        if (
          !Number.isInteger(msg.map) ||
          msg.map < 0 ||
          msg.map > 5 ||
          !Number.isInteger(msg.limit) ||
          msg.limit < 1 ||
          msg.limit > 8 ||
          typeof msg.name !== 'string' ||
          !msg.name.trim() ||
          msg.name.length > 32
        )
          return reject('Check the name, map and player limit')
        room = openRoom(msg.map, msg.name.trim(), msg.limit, !!msg.private, password)
      } else if (msg.type === 'join' && msg.code !== undefined) {
        room = rooms.get(msg.code)
        if (!room) return reject('Server not found')
        if (room.secret && !timingSafeEqual(room.secret, passwordDigest(room.salt, password)))
          return reject('Incorrect password')
      } else if (msg.type === 'join') {
        const map = Math.abs(parseInt(args.get('map')) || 0) % 6
        if (!Number.isInteger(map)) return reject('Invalid map')
        const name = (args.get('room') || 'public').slice(0, 40),
          key = name + '/' + map
        room =
          legacy.get(key) ||
          openRoom(map, name === 'public' ? 'Open expedition' : name, 8, name !== 'public', '', key)
      } else return reject('Choose a server')
      if (room.players.size >= room.limit) return reject('Server full')
      const u = room.join(randomUUID().slice(0, 8), msg.build || {})
      member = { room, u, token: msg.reconnect ? randomUUID() : null }
      if (member.token) resumes.set(member.token, member)
    }
    clearTimeout(deadline)
    const { room, u, token } = member
    room.online.add(u.id)
    room.host ??= u.id
    socket.room = room
    send({ ...summary(room), id: u.id, token, tracks: room.world.tracks(true) })
  })
})
setInterval(() => {
  for (const socket of hub.clients) {
    if (!socket.alive) {
      socket.terminate()
      continue
    }
    socket.alive = false
    socket.ping()
  }
}, 10000)
const cache = new Map()
let last = performance.now(),
  acc = 0,
  send = 0
setInterval(() => {
  const now = performance.now()
  acc += Math.min(0.1, (now - last) / 1000)
  last = now
  while (acc >= 1 / 90) {
    for (const r of rooms.values()) r.advance(1 / 90)
    acc -= 1 / 90
  }
  if (now - send < 45) return
  send = now
  cache.clear()
  for (const c of hub.clients) {
    if (c.readyState !== 1 || !c.room) continue
    if (c.bufferedAmount > 48000) {
      c.resync = true
      continue
    }
    if (c.resync) {
      c.send(JSON.stringify({ replay: c.room.world.tracks(true) }))
      c.resync = false
    }
    if (!cache.has(c.room))
      cache.set(
        c.room,
        JSON.stringify(
          {
            ...c.room.snapshot(),
            host: c.room.host,
            online: c.room.online.size,
            tracks: c.room.world.tracks(),
          },
          (_, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v)
        )
      )
    c.send(cache.get(c.room))
  }
}, 10)
server.listen(Number(process.env.PORT ?? 5173), process.env.HOST || '127.0.0.1', () =>
  console.log('Ridgeline • http://localhost:' + server.address().port)
)
