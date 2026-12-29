import { CFG, basic, fitment } from './config.js'

// Positions on the common jig. A pair of left/right panels is one purchase.
export const slots = ['front', 'bonnet', 'wings', 'doors', 'cabin', 'rear']
export const slotNames = {
  front: 'Predný nárazník',
  bonnet: 'Kapota',
  wings: 'Blatníky',
  doors: 'Dvere a prahy',
  cabin: 'Kabína a strecha',
  rear: 'Zadný nárazník',
}
export const classes = ['Hatchback', 'Offroad', 'Šport 4×4']
export const families = [
  'Lipa',
  'Iskra',
  'Vánok',
  'Šíp',
  'Horal',
  'Javor',
  'Bralo',
  'Štít',
  'Vektor',
  'Puls',
  'Zenit',
  'Vír',
]
export const limits = [1, 2, 3, 3]
const bases = [145, 115, 160, 165, 180, 135]
const rates = [1, 1, 1.18, 1.4, 3.2, 3.6, 4.1, 4.8, 9, 10.5, 12, 14]
export const grade = (id) => (id ? Math.ceil(id / 4) : 0)
export const panels = Object.fromEntries(
  slots.map((slot, i) => [
    slot,
    rates.map((rate, j) => ({
      slot,
      id: j + 1,
      family: families[j],
      grade: grade(j + 1),
      price: Math.round(bases[i] * rate),
    })),
  ])
)
export const validPanel = (key, id) => slots.includes(key) && Number.isInteger(id) && id >= 1 && id <= 12
export const validShell = (shell) =>
  !!shell &&
  typeof shell === 'object' &&
  !Array.isArray(shell) &&
  Object.entries(shell).every(([key, id]) => validPanel(key, id))
export const series = (id) => Object.fromEntries(slots.map((k) => [k, id]))
export const starter = (model) => [5, 6, 9, 1, 2][model]
export const bodyGrade = (shell) => Math.min(...slots.map((k) => grade(shell[k])))
export const tierLimit = (shell) => limits[bodyGrade(shell)]
export const bodyPower = (shell) =>
  // Each stronger panel adds 1.5 percentage points. Complete classes deliver 82%, 91% and 100%.
  (73 + slots.reduce((sum, k) => sum + grade(shell[k]), 0) * 1.5) / 100
export const bodyTitle = (shell) => {
  const count = Object.keys(shell).length
  if (count < 6) return 'Projekt · ' + count + '/6'
  const design = blueprints.find((bp) => slots.every((k) => bp.shell[k] === shell[k]))
  return design
    ? design.name + ' · ' + classes[grade(shell.cabin) - 1]
    : families[shell.cabin - 1] + ' · Vlastná zostava'
}
export const supports = (shell, key, tier) => !basic.includes(key) || tier <= tierLimit(shell)
// A smaller body never destroys paid hardware. It runs the engine at its safe limit.
export const runningEngine = (car) => Math.min(car.parts.engine || 1, tierLimit(car.shell ?? {}))
export const engines = ['', '1.4 MPI', '2.5 Turbo', '5.2 V10']
export const missingTuning = (parts, tier) =>
  tier <= 1 ? [] : basic.filter((key) => (parts[key] || 0) < tier)
export const unlockedClass = (parts) => Math.max(1, Math.min(...basic.map((k) => parts[k] || 0)))

// Six curated builds per family. Presets never restrict free mixing.
const patterns = [
  [0, 0, 0, 0, 0, 0],
  [1, 1, 0, 0, 0, 2],
  [0, 2, 1, 2, 0, 1],
  [3, 0, 2, 1, 0, 3],
  [2, 3, 1, 3, 0, 0],
  [1, 2, 3, 0, 0, 3],
]
const editions = ['Séria', 'Sprint', 'Cross', 'Tour', 'Trek', 'Rally']
export const blueprints = families.flatMap((name, i) =>
  patterns.map((offsets, j) => ({
    name: name + ' ' + editions[j],
    shell: Object.fromEntries(
      slots.map((slot, n) => [slot, 1 + 4 * Math.floor(i / 4) + ((i + offsets[n]) % 4)])
    ),
  }))
)

// Removed panels belong to the garage. They are never charged a second time.
export function quote(profile, changes) {
  const car = profile.cars[profile.active]
  const shell = { ...car.shell }
  const spares = [...profile.spares]
  let cost = 0,
    count = 0,
    required = 1
  for (const [slot, id] of Object.entries(changes)) {
    if (shell[slot] === id) continue
    count++
    required = Math.max(required, grade(id))
    const index = spares.findIndex((p) => p.slot === slot && p.id === id)
    if (index >= 0) spares.splice(index, 1)
    else cost += panels[slot][id - 1].price
    if (shell[slot]) spares.push({ slot, id: shell[slot] })
    shell[slot] = id
  }
  return { shell, spares, cost, count, required, locked: missingTuning(car.parts, required) }
}
export function starterKit(profile, mechanicalOnly = false) {
  const c = profile.cars[profile.active],
    changes = {}
  if (!mechanicalOnly)
    for (const slot of slots)
      if (!c.shell[slot])
        changes[slot] =
          profile.spares.find((p) => p.slot === slot && grade(p.id) === 1)?.id ?? (c.model === 4 ? 2 : 1)
  const offer = quote(profile, changes)
  const missing = basic.filter((k) => !c.parts[k] && !profile.stock.some((d) => d.part === k))
  const cost = missing.reduce((total, k) => total + CFG.prices[k], offer.cost)
  return { ...offer, missing, cost }
}

// Both bumpers use this receiver and the same axle datum on every build.
export const jig = { mount: 2.16, eye: 0.575, plate: [0, 0.799, 2.172], sticker: [0, 0.999, 2.172] }
export function vehicleSpec(c) {
  return c.shell ? jig : fitment[c.model]
}
