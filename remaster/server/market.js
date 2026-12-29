import { CFG, basic } from '../shared/config.js'
const clamp = (v) => Math.min(CFG.marketLimit, Math.max(-CFG.marketLimit, v))
/** A single market is shared by all sessions. The introductory kit stays affordable. */
export function createMarket(random = Math.random) {
  const factors = Object.fromEntries(Object.keys(CFG.prices).map((k) => [k, 0]))
  return {
    price(k, tier) {
      if (tier > (basic.includes(k) ? 3 : 1)) return null
      if (basic.includes(k) && tier === 1) return CFG.prices[k]
      const base = tier === 1 ? CFG.prices[k] : CFG.upgrades[tier] / basic.length
      return Math.round(base * (1 + factors[k]))
    },
    bought(k) {
      factors[k] = clamp(factors[k] + CFG.demand)
    },
    update() {
      for (const k in factors)
        factors[k] = clamp(factors[k] * CFG.decay + (random() * 2 - 1) * CFG.noise)
    },
    list(c) {
      return Object.fromEntries(
        Object.keys(factors).map((k) => [k, this.price(k, (c.parts[k] || 0) + 1)])
      )
    },
  }
}
export const market = createMarket()
