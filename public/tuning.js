/** SI units except engine speeds (RPM). Times are in seconds. */
export const driving = {
  idle: 900,
  stall: 490,
  lugTime: 0.36,
  clutchRelease: 0.36,
  biteStart: 0.12,
  biteEnd: 0.88,
  hillHold: 0.7,
  springDamping: 0.84,
  transferRate: 10,
  rollLimit: 0.88,
  rollTime: 0.6,
  rearBrake: 6.7,
  serviceBrake: 9.5,
  wetIce: 0.29,
}
/** Cosmetic choices are shared between the garage, rendering and server validation. */
export const appearance = {
  finish: ['Gloss', 'Matte', 'Metallic'],
  wheels: ['Alloy', 'Graphite', 'Bronze'],
  rack: ['Off', 'Basket', 'Expedition'],
  bumper: ['Standard', 'Brush guard', 'Painted'],
  lamps: ['Standard', 'Light bar', 'Amber lamps'],
  extra: ['None', 'Snorkel', 'Trail flags'],
}
/** Whitelist compact style data before rendering or broadcasting it. */
export function styleFor(style, suv) {
  const valid = typeof style?.paint === 'string' && /^#[a-f0-9]{6}$/i.test(style.paint)
  const out = { paint: valid ? style.paint : suv ? '#788774' : '#f7a523' }
  for (const key in appearance) {
    const value = style?.[key]
    out[key] =
      Number.isInteger(value) && value >= 0 && value < appearance[key].length
        ? value
        : key === 'rack'
          ? 1
          : 0
  }
  return out
}
export const tirePrices = [0, 190, 290, 290]
export const upgrades = [
  ['susp', 'Heavy-duty suspension', 'Stronger springs', 170, 4],
  ['power', 'Engine tuning', '+16% power', 230, 4],
  ['diff', 'Differential lock', 'Improved traction', 260, 1],
  ['auto', 'Low / High transmission', 'Rev protection', 350, 1],
  ['winch', 'Winch', 'Anchor and tow', 240, 1],
  ['suv', 'Tatrail 4×4', 'All-wheel drive', 720, 1],
]
