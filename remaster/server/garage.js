import { tuningOffer, validRim } from '../shared/tuning.js'
import { CFG, basic, SHOP, spot } from '../shared/config.js'
import { validShell, quote, starterKit, bodyGrade, bodyPower, supports } from '../shared/bodywork.js'
import { lots, pumps } from '../shared/world.js'
import { distance } from './ride.js'
export function chassis(model) {
  return {
    model,
    shell: {},
    parts: {},
    mount: 'front',
    paint: CFG.paint[model],
    saved: false,
    fuel: 0,
    wear: 0,
    stickers: {},
    egg: null,
  }
}
export function initialProfile(name, model = CFG.starters[0]) {
  if (!CFG.starters.includes(model)) throw Error('Invalid starter')
  return {
    tuningVersion: 1,
    cash: CFG.cash,
    cars: [chassis(model)],
    active: 0,
    discovered: [],
    records: {},
    sign: name,
    style: 0,
    bag: [],
    drops: [],
    stock: [],
    spares: [],
    collisions: true,
  }
}
export const ready = (c) => bodyGrade(c.shell) > 0 && basic.every((k) => c.parts[k])
const limited = 'Najskôr vylepši najslabší diel karosérie.'
function installPanels(p, offer) {
  p.car.shell = offer.shell
  p.profile.spares = offer.spares
  p.car.saved = false
}
export function enterWorkshop(p) {
  const lot = lots[p.lot]
  p.driving = false
  p.foot = { x: lot.x - 2.1, z: lot.z + 1, y: 0, yaw: 0 }
}
function swap(p, index) {
  const b = p.profile,
    lot = lots[p.lot]
  for (const d of b.drops) b.cars[d.from].parts[d.part] = d.tier
  b.drops = []
  b.active = index
  p.drive.reset(lot.x, lot.z)
  p.state = p.drive.snapshot()
  p.route = undefined
  p.gear = 1
  p.run = null
  p.hand = null
  p.rope = null
  enterWorkshop(p)
}
function paid(p, price) {
  if (!Number.isSafeInteger(price) || price < 0 || price > p.profile.cash) {
    p.notify('Nedostatok peňazí.')
    return false
  }
  p.profile.cash -= price
  return true
}
function purchase(p, m, market) {
  const b = p.profile,
    c = p.car,
    k = m.part
  if (m.type === 'kit') {
    const offer = starterKit(b, m.mechanicalOnly === true)
    const { missing, cost } = offer
    if (m.cost !== undefined && m.cost !== cost) return p.notify('Cena sady sa zmenila.')
    if ((!missing.length && !offer.count) || !paid(p, cost)) return
    if (offer.count) installPanels(p, offer)
    b.stock.push(...missing.map((part) => ({ part, tier: 1 })))
  } else {
    if (typeof k !== 'string' || !Object.hasOwn(CFG.prices, k) || b.stock.some((d) => d.part === k))
      return
    const tier = (c.parts[k] || 0) + 1
    if (m.tier !== undefined && m.tier !== tier) return
    if (tier > (basic.includes(k) ? 3 : 1)) return
    if (!supports(c.shell, k, tier)) return p.notify(limited)
    const cost = market.price(k, tier)
    if (m.cost !== cost) return p.notify('Cena sa zmenila, obnov notebook.')
    if (!paid(p, cost)) return
    market.bought(k)
    b.stock.push({ part: k, tier })
  }
  p.commit()
}
function mount(p, m) {
  const b = p.profile,
    c = p.car,
    source = m.drop ? b.drops : b.stock
  const i = m.index
  if (!Number.isInteger(i) || i < 0 || i >= source.length) return
  const d = source[i]
  if (d.part !== m.part || d.tier !== m.tier) return
  if (m.drop && distance(p.pos, spot(lots[p.lot], i)) > CFG.range)
    return p.notify('Príď bližšie k dielu pred garážou.')
  if ((c.parts[d.part] || 0) >= d.tier) return p.notify('Tento diel už máš namontovaný.')
  if (!supports(c.shell, d.part, d.tier)) return p.notify(limited)
  if (d.part === 'winch') {
    if (!['front', 'rear'].includes(m.side)) return
    if (!c.shell[m.side]) return p.notify('Najskôr nasaď príslušný nárazník.')
    c.mount = m.side
  }
  if (d.part === 'tank') {
    if (m.drop) {
      c.fuel = Math.min(CFG.capacity[d.tier], c.fuel + b.cars[d.from].fuel)
      b.cars[d.from].fuel = 0
    } else if (!c.parts.tank) c.fuel = SHOP.initialFuel
  }
  c.parts[d.part] = d.tier
  if (m.drop) b.cars[d.from].saved = false
  source.splice(i, 1)
  c.saved = false
  p.commit()
}
const parkedAtPump = (p) =>
  p.driving && Math.abs(p.state.speed) < 0.65 && pumps.some((a) => distance(p.state, a) < SHOP.pumpRange)
export function garageAction(p, m, market) {
  const b = p.profile,
    c = p.car,
    lot = lots[p.lot],
    parked = Math.abs(p.state.speed) < 0.65
  if (m.type === 'seat' && !p.driving && (!ready(c) || !c.saved)) {
    p.notify('Dokonči montáž a ulož auto v notebooku.')
    return true
  }
  if (
    m.type === 'sign' &&
    !p.driving &&
    distance(p.pos, { x: lot.x + 4, z: lot.z - 5 }) < SHOP.signRange
  ) {
    if (typeof m.text === 'string' && /^[\p{L}\p{N} ._-]{1,24}$/u.test(m.text) && m.text.trim()) {
      b.sign = m.text.trim()
      p.commit()
    } else p.notify('Použi najviac 24 písmen, číslic, bodiek a pomlčiek.')
    return true
  }
  if (m.type === 'fill') {
    if (!p.busy && parkedAtPump(p) && c.fuel < CFG.capacity[c.parts.tank] && b.cash >= CFG.fuelPrice)
      p.busy = { type: 'fill', left: CFG.fillSeconds }
    else p.notify('Zastav pri stojane s voľnou nádržou a ' + CFG.fuelPrice + ' $.')
    return true
  }
  if (
    ![
      'kit',
      'buy',
      'mount',
      'save',
      'slot',
      'customize',
      'spray',
      'car',
      'style',
      'repair',
      'job',
      'remount',
      'fitAll',
      'panels',
      'tune',
    ].includes(m.type)
  )
    return false
  if (
    p.driving ||
    p.busy ||
    p.rope ||
    !parked ||
    distance(p.state, lot) > SHOP.garageRange ||
    distance(p.pos, lot) > SHOP.garageRange + 4
  )
    return true
  if (m.type === 'tune') {
    if (m.active !== b.active) return true
    const offer = tuningOffer(b, market.list(c), m)
    if (offer.error) return p.notify(offer.error)
    if (offer.cost !== m.cost) return p.notify('Cena sa zmenila, potvrď nový výber.')
    if (!paid(p, offer.cost)) return true
    if (!c.parts.tank && offer.parts.tank) c.fuel = SHOP.initialFuel
    c.parts = offer.parts
    c.rim = offer.rim
    c.mount = offer.mount
    b.stock = offer.stock
    for (const k of offer.purchases) if (m.part !== 'base') market.bought(k)
    c.saved = false
    p.commit()
    p.notify('Tuning osadený • pred jazdou ulož auto.')
    return true
  }
  if (m.type === 'panels') {
    if (m.active !== b.active || !validShell(m.changes)) return true
    const offer = quote(b, m.changes)
    if (!offer.count) return true
    if (offer.locked.length)
      return p.notify('Na túto karosériu potrebuješ všetkých 8 dielov tuningu T' + offer.required + '.')
    if (offer.cost !== m.cost) return p.notify('Cena zostavy sa zmenila.')
    if (!paid(p, offer.cost)) return true
    installPanels(p, offer)
    p.commit()
    p.notify('Karoséria osadená • pred jazdou ulož auto.')
    return true
  }
  if (m.type === 'kit' || m.type === 'buy') {
    purchase(p, m, market)
    return true
  }
  if (m.type === 'mount') {
    mount(p, m)
    return true
  }
  if (m.type === 'fitAll') {
    for (let i = b.stock.length - 1; i >= 0; i--) {
      const d = b.stock[i]
      if (
        basic.includes(d.part) &&
        (c.parts[d.part] || 0) < d.tier &&
        supports(c.shell, d.part, d.tier)
      ) {
        if (d.part === 'tank' && !c.parts.tank) c.fuel = SHOP.initialFuel
        c.parts[d.part] = d.tier
        b.stock.splice(i, 1)
        c.saved = false
      }
    }
  }
  if (m.type === 'save') {
    if (!ready(c)) {
      p.notify(
        !bodyGrade(c.shell)
          ? 'Doplň všetkých šesť dielov karosérie.'
          : 'Skontroluj základné diely a ich úrovne.'
      )
      return true
    }
    c.saved = true
    p.notify('Auto uložené • R nastúpiť')
  }
  if (m.type === 'customize') {
    if (m.field === 'plate' && typeof m.value === 'string' && /^[A-Z0-9-]{0,8}$/.test(m.value))
      c.plate = m.value
    else if (m.field === 'rim' && validRim(m.value) && c.parts.wheels) c.rim = m.value
    else if (m.field === 'paint' && CFG.paint.includes(m.value)) c.paint = m.value
    else return true
    c.saved = false
  }
  if (m.type === 'slot' && Number.isInteger(m.index) && b.cars[m.index] && m.index !== b.active)
    swap(p, m.index)
  if (m.type === 'remount' && c.parts.winch && ['front', 'rear'].includes(m.side)) {
    if (!c.shell[m.side]) return true
    c.mount = m.side
    c.saved = false
  }
  if (m.type === 'spray' && CFG.paint.includes(m.color)) p.hand = { color: m.color }
  if (m.type === 'car' && p.hand?.color && distance(p.pos, p.state) < CFG.range) {
    c.paint = p.hand.color
    c.saved = false
    p.hand = null
  }
  if (m.type === 'style' && Number.isInteger(m.index) && CFG.paint[m.index]) b.style = m.index
  if (m.type === 'repair' && c.wear > 0 && paid(p, CFG.repair)) c.wear = 0
  if (m.type === 'job') {
    const floor = SHOP.reservePrice + (b.cars.some(ready) ? 0 : starterKit(b).cost)
    if (b.cash < floor) p.busy = { type: 'job', left: CFG.jobSeconds }
    else p.notify('Brigáda sa otvorí pri nedostatku peňazí na základnú výbavu a servis.')
  }
  p.commit()
  return true
}
export function service(p) {
  const c = p.car,
    b = p.profile
  if (!p.busy || !['fill', 'job'].includes(p.busy.type)) return
  if (p.busy.type === 'fill' && !parkedAtPump(p)) {
    p.busy = null
    p.notify('Tankovanie prerušené. Zastav pri stojane.')
    return
  }
  // Keep the remaining time on integer tick boundaries to prevent a phantom final tick.
  p.busy.left = (Math.round(p.busy.left * CFG.step) - 1) / CFG.step
  if (p.busy.left > 0) return
  if (p.busy.type === 'fill' && paid(p, CFG.fuelPrice)) {
    c.fuel = CFG.capacity[c.parts.tank]
    p.notify('Plná nádrž')
  }
  if (p.busy.type === 'job') {
    b.cash += CFG.job
    p.notify('Brigáda dokončená • +' + CFG.job + ' $')
  }
  p.busy = null
  p.commit()
}
export function roadTick(p, extra = {}) {
  const c = p.car,
    speed = Math.abs(p.state.speed)
  const power = c.fuel > 0 && c.saved ? bodyPower(c.shell) * (1 - c.wear) : 0
  const keys = p.keys
  if (p.busy) p.keys = {}
  try {
    p.tick({ ...extra, power, lock: extra.lock || !!p.busy || !c.saved })
  } finally {
    p.keys = keys
  }
  if (p.driving && p.keys.gas && power > 0 && !p.busy && p.gear)
    c.fuel = Math.max(0, c.fuel - (CFG.burn * (speed + 1)) / CFG.step)
  const loss = speed - Math.abs(p.state.speed)
  if (loss > SHOP.damageSpeed)
    c.wear = Math.min(
      SHOP.maxWear,
      c.wear +
        (loss * SHOP.wear) /
          (1 + SHOP.impactResistance * ((c.parts.body || 1) + (c.parts.glass || 1) - 2))
    )
  service(p)
}
