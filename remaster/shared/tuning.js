import { CFG, basic } from './config.js'
import { engines, supports } from './bodywork.js'

export const equipment = ['awd', 'winch', 'tow']
export const systems = ['engine', 'hood', 'suspension', 'wheels', 'body', 'tank', 'lights', 'glass']
export const upgrades = {
  engine: [
    [engines[1], 'Atmosférický štvorvalec · 100 % výkonu'],
    [engines[2], 'Turbodúchadlo · 148 % výkonu'],
    [engines[3], 'Desaťvalec · 210 % výkonu'],
  ],
  hood: [
    ['Chladič Standard', 'Jednoduchý chladič s ventilátorom'],
    ['Intercooler', 'Dvojitý ventilátor · rýchlejšie chladenie'],
    ['Race Flow', 'Veľký výmenník · najlepší odvod tepla'],
  ],
  suspension: [
    ['Mestské pružiny', 'Sériová svetlá výška'],
    ['Trail Lift', 'Dlhšie pružiny · zdvih 44 mm'],
    ['Rally Pro', 'Zosilnené tlmiče · zdvih 88 mm'],
  ],
  wheels: [
    ['Road', 'Cestné pneumatiky · priľnavosť 100 %'],
    ['All Terrain', 'Zmiešaný dezén · priľnavosť 139 %'],
    ['Mud Terrain', 'Hlboký dezén · priľnavosť 186 %'],
  ],
  body: [
    ['Oceľový rám', 'Základná ochrana karosérie'],
    ['Výstuhy Trail', 'Priečne výstuhy · menšie opotrebovanie'],
    ['Ochrana Rally', 'Kryt podvozka a spevnené prahy'],
  ],
  tank: [
    ['Nádrž 28 l', 'Ľahká nádrž na krátke trasy'],
    ['Nádrž 52 l', 'Zväčšená expedičná nádrž'],
    ['Nádrž 85 l', 'Chránená diaľková nádrž'],
  ],
  lights: [
    ['Halogén', 'Sériové svetlomety'],
    ['LED', 'Prídavné svetlá do hmly'],
    ['LED Matrix', 'Diaľková svetelná rampa'],
  ],
  glass: [
    ['Číre sklo', 'Základné autosklá'],
    ['Laminované sklo', 'Fólia s vyššou odolnosťou'],
    ['Bezpečnostné sklo', 'Viacvrstvové sklá s ochranným tónovaním'],
  ],
  awd: [['Pohon 4×4', 'Pohon oboch náprav · o 24 % vyšší záber']],
  winch: [['Navijak', 'Lano s dosahom 28 m na vyťahovanie auta']],
  tow: [['Ťažné lano', 'Spojí dve autá na spoločný výjazd']],
}

// Spoke count, spoke section, swept angle, face colour, outer lip colour.
export const wheelStyles = [
  ['Orbit', 5, 'blade', 0, 0xabb7c4, 0xe6edf0],
  ['Rally', 5, 'split', 0.08, 0xe7edf1, 0x909da8],
  ['Bronz', 8, 'blade', 0.16, 0xbe7939, 0xeba85a],
  ['Ľad', 10, 'thin', -0.12, 0x7dbad7, 0xcfecfe],
  ['Rotor', 6, 'blade', 0.36, 0x495366, 0xd1dde5],
  ['Kríž', 4, 'split', -0.1, 0x20262d, 0xc0c7ca],
  ['Hrebeň', 7, 'thin', 0, 0xb6b8bf, 0x3c4656],
  ['Vortex', 8, 'fork', 0.26, 0x232b34, 0xd9482c],
  ['Terra', 6, 'bead', 0, 0x4e5658, 0xdaa54e],
  ['Kameň', 5, 'bead', 0.13, 0x292d34, 0xc1ccce],
  ['Turbína', 12, 'blade', 0.32, 0xadbac8, 0x303c49],
  ['Pavúk', 10, 'split', 0.13, 0xc3a470, 0x232a2f],
  ['Sneh', 6, 'fork', 0, 0xf3efe4, 0xafbdc4],
  ['Duna', 8, 'bead', -0.1, 0x997245, 0x3f433d],
  ['Grafit', 5, 'fork', 0.21, 0x343b47, 0x798792],
  ['Kométa', 9, 'blade', -0.26, 0x9a4332, 0xecbea1],
  ['Pulz', 7, 'split', -0.2, 0x304656, 0x7ed7e4],
  ['Reflex', 16, 'thin', 0.05, 0xe0d5bd, 0x9d8457],
  ['Vrchol', 6, 'split', 0.32, 0xd8dfe2, 0x5d6570],
  ['Apex', 10, 'fork', -0.16, 0x23242b, 0xf4af42],
]
export const validRim = (n) => Number.isInteger(n) && n >= 0 && n < wheelStyles.length

// Shared quote. The server recomputes it against its own inventory and market.
export function tuningOffer(profile, prices, selection) {
  const car = profile.cars[profile.active]
  const { part, tier, rim, side } = selection
  const parts = { ...car.parts }
  const stock = [...profile.stock]
  let cost = 0,
    changed = false
  const reject = (error) => ({ error })
  if (part !== 'base' && !systems.includes(part) && !equipment.includes(part))
    return reject('Neznámy diel.')
  if (!Number.isInteger(tier) || tier < 1 || tier > (basic.includes(part) ? 3 : 1))
    return reject('Neplatná úroveň.')
  if (part === 'wheels' && !validRim(rim)) return reject('Zvoľ dizajn kolesa.')
  if (part === 'winch' && (!['front', 'rear'].includes(side) || !car.shell[side]))
    return reject('Najskôr osaď príslušný nárazník.')
  const keys = part === 'base' ? basic.filter((k) => !parts[k]) : [part]
  const purchases = []
  for (const key of keys) {
    const level = parts[key] || 0
    if (tier === level) continue
    if (tier < level) return reject('Vyššia úroveň je už osadená.')
    if (tier > level + 1) return reject('Najskôr namontuj T' + (level + 1) + '.')
    if (!supports(car.shell, key, tier))
      return reject(tier === 3 ? 'Najskôr dokonči karosériu T2.' : 'Najskôr dokonči karosériu T1.')
    const index = stock.findIndex((d) => d.part === key && d.tier === tier)
    if (index >= 0) stock.splice(index, 1)
    else {
      const price = prices[key]
      if (!Number.isSafeInteger(price) || price < 0) return reject('Cena nie je dostupná.')
      cost += price
      purchases.push(key)
    }
    parts[key] = tier
    changed = true
  }
  const nextRim = part === 'wheels' ? rim : (car.rim ?? 0)
  const mount = part === 'winch' ? side : car.mount
  changed ||= nextRim !== (car.rim ?? 0) || mount !== car.mount
  if (!changed) return reject('Už osadené.')
  return { parts, stock, cost, purchases, rim: nextRim, mount }
}
