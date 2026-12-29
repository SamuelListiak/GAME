import { series } from '../shared/bodywork.js'
// Eight authoritative cars, including world queries and JSON snapshot encoding.
// Excludes SQLite, socket I/O and GPU work. Time is measured for all eight combined.
import { Rider } from '../server/ride.js'
import { initialProfile, roadTick } from '../server/garage.js'
import { broadcast, teamStep } from '../server/crew.js'
import { logRoute, race } from '../server/race.js'
import { weather, bridges } from '../server/events.js'
import { CFG, basic } from '../shared/config.js'
import { lots } from '../shared/world.js'
const players = new Map(),
  samples = [],
  deck = bridges()
let bytes = 0
for (let i = 0; i < lots.length; i++) {
  const name = 'Driver' + i,
    p = new Rider(name, i, initialProfile(name), () => {})
  p.players = players
  p.send = (data) => {
    bytes += Buffer.byteLength(JSON.stringify(data))
  }
  p.commit = () => {}
  p.car.parts = Object.fromEntries(basic.map((k) => [k, 1]))
  p.car.shell = series(1)
  p.car.saved = true
  p.car.fuel = CFG.capacity[1]
  p.keys = { gas: true }
  p.gear = 2
  players.set(name, p)
}
const frames = CFG.step * 20
try {
  for (let frame = 0; frame < frames; frame++) {
    const now = (1000 * frame) / CFG.step,
      start = performance.now()
    deck.update(now)
    for (const p of players.values()) {
      if (deck.step(p, now)) continue
      roadTick(p, { ...teamStep(p, players), wind: weather(p, now) })
      logRoute(p)
      race(p, now, p.partner)
    }
    if (frame % (CFG.step / CFG.send) === 0) broadcast(players, now, deck.broken(now))
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  const pct = (q) => Number(samples[Math.floor(q * frames)].toFixed(3))
  console.log({
    players: players.size,
    frames,
    medianMs: pct(0.5),
    p95Ms: pct(0.95),
    p99Ms: pct(0.99),
    overBudget: samples.filter((t) => t > 1000 / CFG.step).length,
    perUserKBps: Math.round(bytes / players.size / 20 / 1000),
  })
} finally {
  for (const p of players.values()) p.drive.free()
}
