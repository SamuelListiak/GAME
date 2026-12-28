import { CFG, SHOP, basic } from '../shared/config.js'
const obj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const int = (v, max, min = 0) => Number.isSafeInteger(v) && v >= min && v <= max
const tier = (key, n) => Object.hasOwn(CFG.prices, key) && int(n, basic.includes(key) ? 5 : 1, 1)
const item = (d) => obj(d) && typeof d.part === 'string' && tier(d.part, d.tier)
const peak = (id) => int(id, CFG.rewards.length, 1)
const medal = (n) => int(n, 3, 1)
const unique = (list, valid) =>
  Array.isArray(list) && list.every(valid) && new Set(list).size === list.length
const bin = (list) =>
  Array.isArray(list) &&
  list.every(item) &&
  unique(
    list.map((d) => d.part),
    (k) => typeof k === 'string'
  )
function car(c, bag) {
  return (
    obj(c) &&
    int(c.model, CFG.models.length - 1) &&
    CFG.paint.includes(c.paint) &&
    ['front', 'rear'].includes(c.mount) &&
    typeof c.saved === 'boolean' &&
    obj(c.parts) &&
    Object.entries(c.parts).every(([key, v]) => tier(key, v)) &&
    Number.isFinite(c.fuel) &&
    c.fuel >= 0 &&
    c.fuel <= CFG.capacity[c.parts.tank ?? 5] &&
    Number.isFinite(c.wear) &&
    c.wear >= 0 &&
    c.wear <= SHOP.maxWear &&
    obj(c.stickers) &&
    Object.entries(c.stickers).every(([k, v]) => peak(+k) && medal(v)) &&
    (c.egg === null || bag.includes(c.egg))
  )
}
/** Reject corrupt progress before constructing any physics or rendering state. */
export function validProfile(b) {
  if (
    !obj(b) ||
    !int(b.cash, Number.MAX_SAFE_INTEGER) ||
    !int(b.style, CFG.paint.length - 1) ||
    typeof b.sign !== 'string' ||
    !/^[\p{L}\p{N} ._-]{1,24}$/u.test(b.sign) ||
    typeof b.collisions !== 'boolean' ||
    !unique(b.discovered, peak) ||
    !obj(b.records) ||
    !unique(b.bag, (n) => int(n, CFG.eggs.length - 1)) ||
    !bin(b.stock) ||
    !bin(b.drops)
  )
    return false
  if (
    !Object.entries(b.records).every(
      ([k, r]) => peak(+k) && obj(r) && medal(r.medal) && Number.isFinite(r.seconds) && r.seconds >= 0
    )
  )
    return false
  if (
    !Array.isArray(b.cars) ||
    !int(b.cars.length, SHOP.maxSlots, 1) ||
    !int(b.active, b.cars.length - 1) ||
    !b.cars.every((c) => car(c, b.bag))
  )
    return false
  return b.drops.every(
    (d) => int(d.from, b.cars.length - 1) && d.from !== b.active && !b.cars[d.from].parts[d.part]
  )
}
