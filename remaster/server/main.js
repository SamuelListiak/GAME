import { validProfile, migrateBodywork } from './profile.js'
import { collect, weather, bridges } from './events.js'
import { broadcast, teamStep, cooperate, detach } from './crew.js'
import { http, listen } from './http.js'
import { accounts } from './accounts.js'
import { Rider } from './ride.js'
import { initialProfile, enterWorkshop, garageAction, roadTick } from './garage.js'
import { market } from './market.js'
import { CFG, SHOP } from '../shared/config.js'
import { race, logRoute, rescue, towHome } from './race.js'
const riders = new Map(),
  planks = bridges()
function join(name, lot, profile, send, save) {
  migrateBodywork(profile)
  if (!validProfile(profile)) throw Error('Invalid profile')
  const p = new Rider(name, lot, profile, (note) => send({ note }))
  p.players = riders
  enterWorkshop(p)
  p.send = send
  p.save = save
  p.commit = () => {
    save()
    send({ profile, prices: market.list(p.car) })
  }
  riders.set(name, p)
  send({ prices: market.list(p.car) })
  return {
    message(m) {
      if (p.busy && m.type !== 'input') return
      if (collect(p, m)) return
      if (cooperate(p, m, riders, Date.now())) return
      if (p.partner && !['input', 'gear', 'rescue'].includes(m.type))
        return p.notify('Najskôr odpoj ťažné lano klávesom X.')
      if (m.type === 'rescue') {
        detach(p)
        rescue(p, m.checkpoint === true)
        return
      }
      if (!garageAction(p, m, market)) p.action(m)
    },
    close() {
      detach(p)
      riders.delete(name)
      p.drive.free()
      save()
    },
  }
}
accounts(http, initialProfile, join)
let tick = 0
function advance() {
  const now = Date.now()
  planks.update(now)
  const change = tick % (CFG.step * CFG.marketSeconds) === 0
  if (change) market.update()
  for (const p of riders.values()) {
    if (change) p.send({ prices: market.list(p.car) })
    if (p.busy?.type === 'rescue') {
      towHome(p)
      continue
    }
    if (planks.step(p, now)) continue
    if (p.partner?.busy?.type === 'rescue') continue
    const wind = weather(p, now)
    roadTick(p, { ...teamStep(p, riders), wind })
    logRoute(p)
    if (tick % (CFG.step * SHOP.saveSeconds) === 0) p.save()
    race(p, Date.now(), p.partner)
  }
  if (++tick % (CFG.step / CFG.send) === 0) broadcast(riders, now, planks.broken(now))
}
let last = performance.now(),
  bank = 0
setInterval(() => {
  const now = performance.now()
  bank += Math.min(0.2, (now - last) / 1000)
  last = now
  while (bank >= 1 / CFG.step) {
    advance()
    bank -= 1 / CFG.step
  }
}, 1000 / CFG.step)
listen()
