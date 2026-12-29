import { bodyGrade } from '../shared/bodywork.js'
import { basic } from '../shared/config.js'
import { mountains, lots, approach } from '../shared/world.js'
import { CFG, SHOP, RACE } from '../shared/config.js'
import { distance } from './ride.js'
import { enterWorkshop } from './garage.js'
/** Pay progress per account. Badges and best medal stay on the earning frame. */
export function award(p, id, seconds) {
  const i = id - 1,
    b = p.profile,
    old = b.records[id]?.medal || 0
  const medal = seconds <= CFG.gold[i] ? 3 : seconds <= CFG.gold[i] * CFG.silver ? 2 : 1
  const pay = Math.round(
    CFG.rewards[i] * (old >= medal ? CFG.repeat : CFG.bonus[medal] - CFG.bonus[old])
  )
  b.cash += pay
  // A medal upgrade on a longer course must not overwrite an older, faster record.
  b.records[id] = {
    seconds: Math.min(seconds, b.records[id]?.seconds ?? Infinity),
    medal: Math.max(old, medal),
  }
  p.car.stickers[id] = Math.max(p.car.stickers[id] || 0, medal)
  p.run = null
  p.commit()
  p.notify(
    mountains[i].name + ' • ' + RACE.medals[medal] + ' • ' + seconds.toFixed(1) + ' s • +' + pay + ' $'
  )
  return pay
}
export function cancel(p, text) {
  p.run = null
  p.notify(text)
}
export function expeditionReady(car) {
  return (
    car.saved &&
    bodyGrade(car.shell) === 3 &&
    basic.every((key) => car.parts[key] === 3) &&
    !!(car.parts.winch && car.parts.awd && car.parts.tow)
  )
}
export function secured(p, q = p.partner) {
  return (
    !!q && p.partner === q && q.partner === p && [p, q].every((a) => a.driving && expeditionReady(a.car))
  )
}
export function race(p, now, partner) {
  if (p.busy || !p.driving || !p.car.saved) return
  const s = p.state
  if (!p.run) {
    const m = mountains.find((m) => distance(m, s) < RACE.start)
    if (!m) return
    if (!p.profile.discovered.includes(m.id)) {
      p.profile.discovered.push(m.id)
      p.commit()
    }
    if (m.id === 12 && !secured(p, partner)) {
      if (!p.warned || now - p.warned > 4000) {
        p.notify(
          'Obe autá vyžadujú celú karosériu a všetkých 8 dielov T3, 4×4, navijak a vzájomné istenie lanom.'
        )
        p.warned = now
      }
      return
    }
    p.lastGate = -1
    p.safePoint = 0
    p.warning = null
    p.run = { id: m.id, start: now, next: 1, partner: partner?.name, checkpoint: 0 }
    p.notify('Štart • ' + m.name)
    return
  }
  const r = p.run,
    m = mountains[r.id - 1],
    a = approach(m, s.x, s.z)
  if (m.id === 12 && (!secured(p, partner) || partner.name !== r.partner))
    return cancel(p, 'Výstup vyžaduje stále istenie.')
  if (a.v < -RACE.turnBack || a.d > RACE.lost) return cancel(p, 'Mimo trasy • štartuj znova.')
  const spacing = m.duration / (m.path.length - 1)
  if (a.d <= m.width / 2 + RACE.margin && a.v >= spacing * r.next - spacing * 0.25) {
    if (a.v > spacing * (r.next + 1)) {
      p.warning = 'Vráť sa k vynechanému bodu.'
      return
    }
    if (r.next < m.path.length - 1) r.next++
  }
  if (a.v > spacing * (r.next + 1)) p.warning = 'Vráť sa k vynechanému bodu.'
  else p.warning = ''
  const saveEvery = m.id === 12 ? RACE.finalCheckpoint : RACE.checkpoint
  if ((r.next - r.checkpoint) * spacing >= saveEvery) r.checkpoint = r.next - 1
  if (r.next === m.path.length - 1 && distance(s, m.path.at(-1)) < RACE.finish) {
    if (m.id === 12) {
      if (
        partner.run?.partner !== p.name ||
        partner.run.id !== 12 ||
        partner.run.next !== r.next ||
        distance(partner.state, m.path.at(-1)) >= RACE.finish + 5
      )
        return
      p.descending = partner.descending = true
      award(partner, 12, (now - partner.run.start) / 1000)
    }
    award(p, m.id, (now - r.start) / 1000)
  }
}
/** Recovery retraces actual tyre positions. No destination selection or instant travel. */
export function logRoute(p) {
  const route = (p.route ??= [{ ...lots[p.lot], yaw: 0 }])
  if (route.length > 1 && distance(p.state, lots[p.lot]) < RACE.recordSpacing) route.length = 1
  if (distance(p.state, route.at(-1)) >= RACE.recordSpacing) {
    route.push({ x: p.state.x, z: p.state.z, yaw: p.state.yaw })
    if (route.length > RACE.limit) {
      route.splice(1, 1)
      if (p.safePoint > 1) p.safePoint--
    }
  }
  if (p.run && p.run.checkpoint !== p.lastGate) {
    p.lastGate = p.run.checkpoint
    p.safePoint = route.length
  }
}
export function rescue(p, checkpoint = false) {
  if (p.busy || !p.car.saved) return
  logRoute(p)
  const safe = checkpoint && p.run && p.safePoint > 1
  if (!safe) p.run = null
  else p.run.next = Math.max(1, p.run.checkpoint + 1)
  p.rope = null
  p.driving = true
  p.keys = {}
  p.busy = { type: 'rescue', until: safe ? p.safePoint : 1, left: 0 }
}
export function towHome(p) {
  const r = p.route,
    b = p.busy,
    goal = r.at(-1),
    d = distance(p.state, goal)
  const f = Math.min(1, RACE.rescueSpeed / CFG.step / Math.max(0.0001, d))
  p.drive.reset(p.state.x + (goal.x - p.state.x) * f, p.state.z + (goal.z - p.state.z) * f, goal.yaw)
  p.state = p.drive.snapshot()
  b.left = ((r.length - b.until) * RACE.recordSpacing) / RACE.rescueSpeed
  if (f === 1) {
    if (r.length > b.until) {
      r.pop()
      return
    }
    if (b.until === 1) {
      enterWorkshop(p)
      p.car.fuel = Math.max(SHOP.rescueFuel, p.car.fuel)
    }
    p.busy = null
    p.keys = {}
    p.commit()
  }
}
