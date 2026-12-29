// ADR-0001 · TR-accounts-001. A WebSocket owns one authenticated session and lot.
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'
import { CFG } from '../shared/config.js'
import { lots } from '../shared/world.js'

const derive = promisify(scrypt)
const settings = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const limit = {
  peers: 48,
  packet: 2048,
  backlog: 512 * 1024,
  heartbeat: 20000,
  timeout: 180000,
  hashes: 3,
  attempts: 16,
  period: 60000,
  packets: 100,
}
const credentials = 'Nesprávne meno alebo heslo.'
const full = 'Všetky garáže sú obsadené.'
const busy = 'Skús to znova o chvíľu.'
const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value)

function storage(file) {
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS accounts(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, salt BLOB NOT NULL,
      verifier BLOB NOT NULL, profile TEXT NOT NULL CHECK(json_valid(profile)))`)
  return {
    read: db.prepare('SELECT * FROM accounts WHERE id=?'),
    add: db.prepare('INSERT INTO accounts VALUES (?,?,?,?,?)'),
    update: db.prepare('UPDATE accounts SET profile=? WHERE id=?'),
    close: () => db.close(),
  }
}
function verifyOrigin({ req }) {
  const { origin, host } = req.headers
  const publicOrigin = process.env.RIDGE_ORIGIN
  const localOrigin =
    /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/.test(host) && origin === 'http://' + host
  const configuredOrigin = publicOrigin && origin === publicOrigin && new URL(publicOrigin).host === host
  return localOrigin || configuredOrigin
}
function allow(map, key) {
  const now = Date.now()
  let entry = map.get(key)
  if (!entry || now >= entry.until) {
    entry = { until: now + limit.period, count: 0 }
    map.set(key, entry)
  }
  return ++entry.count <= limit.attempts
}
function valid(m) {
  return (
    (m.type === 'register' || m.type === 'login') &&
    typeof m.name === 'string' &&
    /^[\p{L}\p{N}_-]{2,20}$/u.test(m.name.normalize('NFC')) &&
    typeof m.password === 'string' &&
    m.password.length >= 8 &&
    m.password.length <= 128
  )
}

/** Attach to the same HTTP origin as the game. Example: accounts(http, newProfile, join). */
export function accounts(http, initialProfile, join) {
  const store = storage(
    process.env.RIDGE_DB || fileURLToPath(new URL('../accounts.sqlite', import.meta.url))
  )
  const wss = new WebSocketServer({
    server: http,
    maxPayload: limit.packet,
    verifyClient: (info) => wss.clients.size < limit.peers && verifyOrigin(info),
  })
  const places = lots.map(() => null)
  const attempts = new Map()
  let hashes = 0
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive || Date.now() > ws.deadline) ws.terminate()
      else if (ws.readyState === WebSocket.OPEN) {
        ws.alive = false
        ws.ping()
      }
    }
    for (const [key, value] of attempts) if (value.until <= Date.now()) attempts.delete(key)
  }, limit.heartbeat).unref()
  wss.on('close', () => {
    clearInterval(heartbeat)
    store.close()
  })

  wss.on('connection', (ws, req) => {
    const ip = req.socket.remoteAddress
    let active = null,
      authenticating = false,
      lot = -1
    let budget = limit.packets,
      last = performance.now()
    ws.alive = true
    ws.deadline = Date.now() + limit.timeout
    ws.on('pong', () => {
      ws.alive = true
    })
    ws.on('error', () => ws.terminate())
    function send(data) {
      if (ws.readyState !== WebSocket.OPEN) return
      if (ws.bufferedAmount > limit.backlog) return ws.terminate()
      ws.send(JSON.stringify(data))
    }
    const fail = (error) => send({ error })
    async function authenticate(m) {
      if (m.type === 'register' && m.model !== undefined && !CFG.starters.includes(m.model))
        return fail('Vyber si štartovacie auto.')
      if (!valid(m))
        return fail('Meno musí mať 2 až 20 písmen, číslic, _ alebo -. Heslo 8 až 128 znakov.')
      if (hashes >= limit.hashes || !allow(attempts, ip)) return fail(busy)
      const name = m.name.normalize('NFC'),
        id = name.toLowerCase(),
        register = m.type === 'register'
      const salt = register ? randomBytes(16) : (store.read.get(id)?.salt ?? randomBytes(16))
      hashes++
      let key
      try {
        key = await derive(m.password, salt, 64, settings)
      } finally {
        hashes--
      }
      if (ws.readyState !== WebSocket.OPEN) return
      // Re-read and reserve synchronously: two concurrent registrations cannot both win.
      const user = store.read.get(id)
      if (register && user) return fail('Meno je už obsadené.')
      if (!register && (!user || !timingSafeEqual(user.verifier, key))) return fail(credentials)
      if (places.includes(id)) return fail('Tento účet je už prihlásený.')
      const index = places.indexOf(null)
      if (index === -1) return fail(full)
      const profile = register ? initialProfile(name, m.model) : JSON.parse(user.profile)
      if (!record(profile)) throw Error()
      if (register) store.add.run(id, name, salt, key, JSON.stringify(profile))
      const save = () => {
        if (places[index] === id && active) store.update.run(JSON.stringify(profile), id)
      }
      const display = user?.name ?? name
      active = join(display, index, profile, send, save)
      places[index] = id
      lot = index
      ws.deadline = Infinity
      send({ welcome: display, profile })
    }
    ws.on('message', async (bytes, binary) => {
      const now = performance.now()
      budget = Math.min(limit.packets, budget + ((now - last) * limit.packets) / 1000) - 1
      last = now
      if (budget < 0 || binary) return ws.close(1008)
      let m
      try {
        m = JSON.parse(bytes)
      } catch {
        return ws.close(1007)
      }
      if (!record(m) || typeof m.type !== 'string') return ws.close(1008)
      try {
        if (active) {
          if (m.type === 'register' || m.type === 'login') return fail('Už si prihlásený.')
          active.message(m)
        } else if (!authenticating) {
          authenticating = true
          try {
            await authenticate(m)
          } finally {
            authenticating = false
          }
        }
      } catch {
        fail('Akciu sa nepodarilo dokončiť.')
      }
    })
    ws.once('close', () => {
      if (!active) return
      try {
        active.close()
      } catch {
        console.warn('Chyba pri ukončení hry.')
      } finally {
        active = null
        places[lot] = null
      }
    })
  })
  return wss
}
