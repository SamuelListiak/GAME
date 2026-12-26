import { parts, normalize } from './session.js'
import { defaults } from './sim.js'

export function profile(saved = {}) {
  const build = { ...defaults, ...saved, ...normalize(saved) }
  build.credits = Number.isSafeInteger(saved.credits) && saved.credits >= 0 ? saved.credits : 0
  if (!Array.isArray(build.sets)) build.sets = null
  else
    build.sets = [
      ...new Set([
        0,
        build.rubber,
        ...build.sets.filter((i) => Number.isInteger(i) && i >= 0 && i <= 3),
      ]),
    ]
  if (!build.sets) {
    build.rubber = build.rubber ? 1 : 0
    build.sets = [...new Set([0, build.rubber])]
  }
  if (!build.wear || typeof build.wear !== 'object') build.wear = {}
  if (!build.damage || typeof build.damage !== 'object') build.damage = {}
  if (!Array.isArray(build.damage.tires)) delete build.damage.tires
  return build
}

// Each owned set keeps its own wear, including punctures, while it is off the car.
export function equip(build, compound) {
  if (build.damage?.tires) build.wear[build.rubber] = [...build.damage.tires]
  if (!build.sets.includes(compound)) build.sets.push(compound)
  build.rubber = compound
  build.damage ??= {}
  build.damage.tires = [...(build.wear[compound] ?? [100, 100, 100, 100])]
}

export function complete(build, car, compound = build.rubber) {
  build.level++
  build.credits += 260
  build.damage = Object.fromEntries(Object.keys(parts).map((k) => [k, car[k]]))
  build.damage.tires = [...car.tires]
  equip(build, compound)
}
