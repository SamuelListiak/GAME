import * as terrain from '../shared/world.js'
import { EVENTS as E, CFG, WORLD, SHOP } from '../shared/config.js'
import { distance } from './ride.js'
import { rescue, secured } from './race.js'

export function collect(p, m) {
  if (m.type === 'decorate') {
    if (
      !p.driving &&
      p.profile.bag.includes(m.index) &&
      distance(p.pos, terrain.lots[p.lot]) < SHOP.garageRange
    ) {
      p.car.egg = p.car.egg === m.index ? null : m.index
      p.hand = null
      p.commit()
    }
    return true
  }
  if (m.type === 'stow') {
    p.hand = null
    return true
  }
  if (m.type !== 'loot') return false
  if (p.driving || p.rope?.held) return true
  const i = terrain.huts.findIndex((h) => distance(p.pos, h) < E.lootRange)
  if (i === -1) return true
  const egg = i % CFG.eggs.length
  if (!p.profile.bag.includes(egg)) p.profile.bag.push(egg)
  p.hand = { egg }
  p.notify(CFG.eggs[egg] + ' • uložené v batohu. Pripni v dielni cez Vzhľad.')
  p.commit()
  return true
}
export function weather(p, now) {
  p.weather = null
  const { x, z } = p.pos,
    r = Math.hypot(x, z)
  if (r < WORLD.routeRadius - E.weatherMargin) return 0
  const i = (Math.round((Math.atan2(x, -z) * 6) / Math.PI) + 12) % 12,
    m = terrain.mountains[i]
  if (!m || r > WORLD.routeRadius + m.duration + E.weatherMargin) return 0
  const time = (now / 1000 + 17 * i) % E.period
  const wind = m.id >= 10 ? Math.sin(now * 0.001) * 0.66 : 0
  if (time > E.duration + E.warn) return wind
  const safe = terrain.huts.some(
    (h) => Math.abs(h.x - x) <= E.hutWidth && Math.abs(h.z - z) <= E.hutDepth
  )
  const kind = m.id >= 10 ? 'blizzard' : m.id >= 4 && m.id !== 8 ? 'rockfall' : 'storm'
  const strength = Math.sin((Math.PI * Math.max(0, time - E.warn)) / E.duration)
  p.weather = { kind, strength, safe, warning: Math.max(0, Math.ceil(E.warn - time)) }
  if (safe) return 0
  if (kind === 'rockfall' && p.driving) {
    p.car.wear = Math.min(
      SHOP.maxWear,
      p.car.wear + (E.stoneWear * strength) / CFG.step / (p.car.parts.body || 1)
    )
  }
  return wind + strength * Math.sin(now * 0.0018) * (kind === 'blizzard' ? E.blizzardWind : E.stormWind)
}
/** A single lifetime for each board across the whole server. */
export function bridges(probe = terrain.bridgeAt) {
  const cracks = new Map()
  return {
    update(now) {
      for (const [id, at] of cracks) if (now >= at + E.restore * 1000) cracks.delete(id)
    },
    broken(now) {
      return [...cracks].filter(([, at]) => now >= at).map(([id]) => id)
    },
    step(p, now) {
      if (p.busy?.type === 'fall') {
        p.busy.left -= 1 / CFG.step
        p.state.y -= (9.81 * (E.fallSeconds - p.busy.left)) / CFG.step
        p.state.pitch -= 0.6 / CFG.step
        if (p.busy.left <= 0) {
          p.busy = null
          p.state = p.drive.snapshot()
          const q = p.partner
          if (q) {
            q.busy = null
            rescue(q, true)
          }
          rescue(p, true)
        }
        return true
      }
      p.crack = null
      if (!terrain.beyondBelay(p.state.x, p.state.z)) p.descending = false
      else if (!p.descending && !secured(p)) {
        p.notify('Za prvý most iba vo dvojici so 4×4 a lanom. Odťah do dielne.')
        rescue(p)
        return true
      }
      if (!probe || !p.driving || !p.car.saved) return false
      const board = probe(p.state.x, p.state.z)
      if (!board?.fragile) return false
      if (!cracks.has(board.id)) cracks.set(board.id, now + E.crumble * 1000)
      const left = (cracks.get(board.id) - now) / 1000
      if (left > 0) {
        p.crack = left
        return false
      }
      p.car.wear = Math.min(SHOP.maxWear, p.car.wear + E.damage)
      p.busy = { type: 'fall', left: E.fallSeconds }
      p.notify('Dosky povolili • lano ťa istí.')
      return true
    },
  }
}
