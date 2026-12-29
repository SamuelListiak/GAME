import { CFG, SHOP, basic } from '../shared/config.js'
import { validRim } from '../shared/tuning.js'
import { validShell, validPanel, starter, series, bodyGrade } from '../shared/bodywork.js'
const obj = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const int = (v, max, min = 0) => Number.isSafeInteger(v) && v >= min && v <= max
const tier = (key, n) => Object.hasOwn(CFG.prices, key) && int(n, basic.includes(key) ? 3 : 1, 1)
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
    validShell(c.shell) &&
    CFG.paint.includes(c.paint) &&
    (c.rim === undefined || validRim(c.rim)) &&
    (c.plate === undefined || (typeof c.plate === 'string' && /^[A-Z0-9-]{0,8}$/.test(c.plate))) &&
    ['front', 'rear'].includes(c.mount) &&
    typeof c.saved === 'boolean' &&
    obj(c.parts) &&
    Object.entries(c.parts).every(([key, v]) => tier(key, v)) &&
    (!c.saved || bodyGrade(c.shell) > 0) &&
    (!c.parts.winch || !!c.shell[c.mount]) &&
    Number.isFinite(c.fuel) &&
    c.fuel >= 0 &&
    c.fuel <= CFG.capacity[c.parts.tank ?? 3] &&
    Number.isFinite(c.wear) &&
    c.wear >= 0 &&
    c.wear <= SHOP.maxWear &&
    obj(c.stickers) &&
    Object.entries(c.stickers).every(([k, v]) => peak(+k) && medal(v)) &&
    (c.egg === null || bag.includes(c.egg))
  )
}
// Convert existing saves once, including those that already have a modular body.
export function migrateBodywork(b) {
  if (
    !obj(b) ||
    !Array.isArray(b.cars) ||
    !Array.isArray(b.stock) ||
    !Array.isArray(b.drops) ||
    b.cars.some((c) => !obj(c) || !obj(c.parts)) ||
    b.tuningVersion !== undefined
  )
    return
  const convert = (part, level) =>
    basic.includes(part) && int(level, 5, 1) ? [0, 1, 2, 2, 3, 3][level] : level
  // Build pre-modular shells from the original ratings before compressing
  // the old five mechanical tiers. Keep stock, fuel and balances intact.
  if (b.spares === undefined) legacyShells(b)
  for (const c of b.cars)
    for (const [part, n] of Object.entries(c.parts)) c.parts[part] = convert(part, n)
  for (const d of [...b.stock, ...b.drops]) if (obj(d)) d.tier = convert(d.part, d.tier)
  b.tuningVersion = 1
}
function legacyShells(b) {
  if (
    !obj(b) ||
    !Array.isArray(b.cars) ||
    b.spares !== undefined ||
    !b.drops.every(obj) ||
    !b.stock.every(obj) ||
    b.cars.some((c) => !obj(c) || !obj(c.parts) || c.shell !== undefined)
  )
    return
  b.spares = []
  for (const [index, c] of b.cars.entries()) {
    const stored = b.drops.filter((d) => d.from === index)
    const pending = index === b.active ? b.stock : []
    const highest = Math.max(1, ...Object.values(c.parts), ...stored.concat(pending).map((d) => d.tier))
    const original = starter(c.model)
    const min = highest === 5 ? 9 : highest >= 3 ? 5 : 1
    c.shell =
      c.saved ||
      c.parts.body ||
      c.parts.winch ||
      highest > 1 ||
      stored.length ||
      pending.some((d) => d.part === 'body')
        ? series(Math.max(original, min))
        : {}
  }
}
/** Reject corrupt progress before constructing any physics or rendering state. */
export function validProfile(b) {
  if (
    !obj(b) ||
    b.tuningVersion !== 1 ||
    !int(b.cash, Number.MAX_SAFE_INTEGER) ||
    !int(b.style, CFG.paint.length - 1) ||
    typeof b.sign !== 'string' ||
    !/^[\p{L}\p{N} ._-]{1,24}$/u.test(b.sign) ||
    typeof b.collisions !== 'boolean' ||
    !unique(b.discovered, peak) ||
    !obj(b.records) ||
    !unique(b.bag, (n) => int(n, CFG.eggs.length - 1)) ||
    !bin(b.stock) ||
    !Array.isArray(b.spares) ||
    b.spares.length > 72 * SHOP.maxSlots ||
    !b.spares.every((d) => obj(d) && validPanel(d.slot, d.id)) ||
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
