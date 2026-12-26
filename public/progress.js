import { parts } from './session.js'
import { defaults } from './sim.js'

export function profile(saved = {}) {
  const build = { ...defaults, ...saved }
  if (!build.sets) {
    build.rubber = build.rubber ? 1 : 0
    build.sets = [...new Set([0, build.rubber])]
  }
  build.wear ??= {}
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
