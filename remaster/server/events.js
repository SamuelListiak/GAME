import { biome } from '../shared/wilderness.js'
import * as terrain from '../shared/world.js'
import { EVENTS as E, CFG, SHOP } from '../shared/config.js'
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
const fronts = {
  forest: ['storm', 'rain', 'storm', 'rain'],
  blossom: ['rain', 'storm', 'rain'],
  canyon: ['landslide', 'rockfall', 'storm'],
  desert: ['sandstorm', 'tornado', 'sandstorm', 'rockfall'],
  alpine: ['blizzard', 'avalanche', 'rockfall', 'blizzard'],
  crown: ['avalanche', 'blizzard', 'rockfall', 'landslide', 'blizzard'],
}
export function weather(p, now) {
  p.weather = null
  const { x, z } = p.pos
  if (x * x + z * z < 320 ** 2) return 0
  const m = terrain.passAt(x, z, 80),
    i = m ? m.id - 1 : 0
  const region =
    m?.id === 12 ? 'crown' : m?.id === 4 ? 'canyon' : m && m.id >= 10 ? 'alpine' : biome(x, z)
  const extreme = region === 'crown'
  const period = extreme ? 30 : E.period,
    duration = extreme ? 25 : E.duration,
    warn = extreme ? 5 : E.warn
  const clock = now / 1000 + 17 * i,
    phase = clock % period
  const wind = region === 'alpine' || extreme ? Math.sin(now * 0.001) * 0.66 : 0
  if (phase > duration + warn) return wind
  const kinds = fronts[region] || fronts.forest,
    kind = kinds[Math.floor(clock / period) % kinds.length]
  const safe = terrain.huts.some(
    (h) => Math.abs(h.x - x) <= E.hutWidth && Math.abs(h.z - z) <= E.hutDepth
  )
  const elapsed = Math.max(0, phase - warn)
  const strength = Math.sin((Math.PI * elapsed) / duration)
  const event = (p.weather = {
    kind,
    strength,
    safe,
    warning: Math.max(0, Math.ceil(warn - phase)),
    elapsed,
  })
  let gust = kind === 'blizzard' ? E.blizzardWind : kind === 'sandstorm' ? 3.45 : E.stormWind
  if (kind === 'tornado') {
    // One moving field for all players, independent of simulation frame rate.
    const tx = elapsed * 9,
      tz = 42 * Math.sin(clock * 0.13)
    event.x = tx + Math.round((x - tx) / 320) * 320
    event.z = tz + Math.round((z - tz) / 320) * 320
    const radius = Math.hypot(event.x - x, event.z - z)
    event.impact = Math.max(0, 1 - radius / 96) ** 2 * strength
    gust = 3.3
  }
  if (kind === 'avalanche' || kind === 'landslide') {
    // A front sweeps downhill across the road. Only the moving band hits a car.
    const delta = elapsed * (kind === 'avalanche' ? 12 : 8)
    event.front = delta + Math.round((z - delta) / 116) * 116
    event.impact = strength * Math.max(0, 1 - Math.abs(event.front - z) / 9)
  }
  if (safe) return 0
  if (p.driving && (kind === 'rockfall' || event.impact)) {
    const risk = kind === 'rockfall' ? strength : 2.6 * event.impact
    p.car.wear = Math.min(
      SHOP.maxWear,
      p.car.wear + (E.stoneWear * risk) / CFG.step / (p.car.parts.body || 1)
    )
  }
  return (
    wind +
    strength * Math.sin(now * 0.0018) * gust +
    (event.impact || 0) * (kind === 'tornado' ? 11 : 3.5)
  )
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
        p.notify('Ďalej len vo dvojici s plnou výbavou T3, navijakmi, 4×4 a lanom.')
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
