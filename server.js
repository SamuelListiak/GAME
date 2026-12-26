import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { WebSocketServer } from 'ws'
import { randomUUID } from 'node:crypto'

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
hub.on('connection', (socket, req) => {
  const args = new URLSearchParams(req.url.split('?')[1]),
    level = Math.abs(parseInt(args.get('map')) || 0) % 6
  const name = (args.get('room') || 'public').slice(0, 40) + '/' + level
  let room = rooms.get(name)
  if (!room) {
    room = createRoom(level, Math.random() * 40)
    rooms.set(name, room)
  }
  const id = randomUUID().slice(0, 6)
  let u
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    room.leave(id)
    if (!room.players.size && rooms.get(name) === room) rooms.delete(name)
  })
  socket.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw)
      if (!u) {
        if (msg.type !== 'join') return
        u = room.join(id, msg.build || {})
        if (!u) return socket.close(1013, 'full')
        socket.room = room
        socket.send(JSON.stringify({ id, tracks: room.world.tracks(true) }))
      } else {
        const notice = room.action(u, msg)
        if (notice) socket.send(JSON.stringify({ notice }))
      }
    } catch {}
  })
})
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
  const cache = new Map()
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
        JSON.stringify({ ...c.room.snapshot(), tracks: c.room.world.tracks() }, (_, v) =>
          typeof v === 'number' ? Math.round(v * 10000) / 10000 : v
        )
      )
    c.send(cache.get(c.room))
  }
}, 10)
server.listen(Number(process.env.PORT) || 5173, process.env.HOST || '127.0.0.1', () =>
  console.log('Hrebeň • http://localhost:' + server.address().port)
)
