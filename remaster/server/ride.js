import './crown.js'
import { CFG, DRIVE, rideLift } from '../shared/config.js'
import { vehicleSpec, runningEngine } from '../shared/bodywork.js'
import { height, beyondBelay, anchors, obstacles, forbidden, lots } from '../shared/world.js'
import { Drive } from '../shared/drive.js'
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export function mountPoint(p) {
  const a = p.state,
    spec = vehicleSpec(p.car),
    k = (p.car.mount === 'rear' ? 1 : -1) * spec.mount
  return {
    x: a.x + k * Math.sin(a.yaw),
    y: a.y + spec.eye + rideLift(p.car.parts),
    z: a.z + k * Math.cos(a.yaw),
  }
}
const length = (a, b) => Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y)
// Same dimensions as the two side panels and rear wall of an occupied bay.
const walls = lots.map(({ x, z }) => {
  const row = []
  for (let i = -5; i <= 5; i++) {
    for (const side of [-1, 1]) row.push({ x: x + 6 * side, z: z + i, r: 0.52 })
    row.push({ x: x + i, z: z + 5, r: 0.52 })
  }
  return row
})
export function workshopBarriers(players, x, z, range) {
  const result = []
  if (Math.abs(z - lots[0].z) > range + 6) return result
  for (const player of players.values()) {
    if (Math.abs(x - lots[player.lot].x) > range + 7) continue
    for (const a of walls[player.lot]) if (Math.hypot(x - a.x, z - a.z) <= range + a.r) result.push(a)
  }
  return result
}
export class Rider {
  constructor(name, lot, profile, notify) {
    Object.assign(this, {
      name,
      lot,
      profile,
      notify,
      keys: {},
      gear: 1,
      driving: true,
      rope: null,
      foot: null,
      run: null,
    })
    const { x, z } = lots[lot]
    this.drive = new Drive(x, z)
    this.state = this.drive.snapshot()
  }
  get car() {
    return this.profile.cars[this.profile.active]
  }
  get pos() {
    return this.driving ? this.state : this.foot
  }
  action(m) {
    if (m.type === 'input') {
      const k = {}
      for (const name of ['left', 'right', 'gas', 'brake', 'park', 'up', 'down', 'reel', 'pay'])
        k[name] = m[name] === true
      if (Number.isFinite(m.angle)) k.angle = m.angle % (2 * Math.PI)
      if (Number.isFinite(m.look)) k.look = Math.max(-1.42, Math.min(1.42, m.look))
      this.keys = k
    }
    if (m.type === 'gear' && this.driving && [1, -1].includes(m.dir))
      this.gear = Math.max(-1, Math.min(5, this.gear + m.dir))
    if (m.type === 'seat') {
      if (this.driving) {
        if (Math.abs(this.state.speed) > 1) return this.notify('Najskôr zastav.')
        const { x, z, yaw } = this.state
        for (const dir of [-1, 1]) {
          const fx = x + dir * 1.95 * Math.cos(yaw),
            fz = z - dir * 1.95 * Math.sin(yaw)
          if (!this.blocked(fx, fz)) {
            this.foot = { x: fx, z: fz, y: height(fx, fz), yaw }
            this.driving = false
            return
          }
        }
        return this.notify('Vedľa auta nie je miesto.')
      }
      if (distance(this.pos, this.state) > CFG.range) return this.notify('Príď bližšie k autu.')
      if (this.rope?.held) return this.notify('Najskôr pripni alebo pusť hák.')
      this.hand = null
      this.driving = true
    }
    if (m.type === 'hook' && !this.driving && this.car.parts.winch && !this.rope) {
      if (distance(this.foot, mountPoint(this)) > CFG.range) return this.notify('Pristúp k navijaku.')
      this.rope = { held: true, side: this.car.mount }
    }
    if (m.type === 'attach' && this.rope?.held) {
      const a = anchors(this.foot.x, this.foot.z, CFG.range).find((p) => distance(p, m) < 0.25)
      if (!a) return this.notify('Pristúp bližšie ku kotve.')
      if (
        forbidden(a.x, a.z) ||
        forbidden(this.state.x, this.state.z) ||
        forbidden(this.pos.x, this.pos.z)
      )
        return this.notify('Tu platí zákaz navijaka.')
      const n = length(mountPoint(this), a)
      if (n > CFG.cable) return this.notify('Nedostatok lana.')
      const spec = vehicleSpec(this.car)
      this.rope = {
        ...a,
        length: n + 0.1,
        side: this.car.mount,
        mount: spec.mount,
        eye: spec.eye + rideLift(this.car.parts),
      }
    }
    if (m.type === 'drop') this.rope = null
  }
  blocked(x, z) {
    return (
      (!this.descending && beyondBelay(x, z)) ||
      (this.players && workshopBarriers(this.players, x, z, 0.28).length > 0) ||
      obstacles(x, z, 2).some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 0.28)
    )
  }
  walk() {
    const k = this.keys,
      a = k.angle ?? this.foot.yaw,
      f = +!!k.up - !!k.down,
      h = +!!k.right - !!k.left
    this.foot.yaw = a
    if (k.look !== undefined) this.foot.look = k.look
    if (!f && !h) return
    const d = CFG.walk / CFG.step / Math.hypot(f, h)
    const x = this.foot.x + (h * Math.cos(a) - f * Math.sin(a)) * d,
      z = this.foot.z - (f * Math.cos(a) + h * Math.sin(a)) * d,
      y = height(x, z)
    if (this.rope?.held && length({ x, y: y + 1, z }, mountPoint(this)) > CFG.cable) return
    if (!this.blocked(x, z) && Math.abs(y - this.foot.y) < 0.42 && distance({ x, z }, this.state) > 1.25)
      this.foot = { x, z, y, yaw: a, look: this.foot.look }
  }
  tick(extra = {}) {
    if (!this.driving) this.walk()
    const k = this.keys,
      p = this.car.parts
    if (this.rope && !this.rope.held) {
      this.rope.length = Math.min(
        CFG.cable,
        Math.max(CFG.minCable, this.rope.length + ((+!!k.pay - !!k.reel) * CFG.reel) / CFG.step)
      )
      if (length(this.rope, mountPoint(this)) > CFG.cable + 1) {
        this.rope = null
        this.notify('Lano sa odpojilo.')
      }
    }
    this.drive.step(
      this.driving && !extra.lock ? { ...k, gear: this.gear } : { park: true, gear: 0 },
      {
        hood: p.hood || 1,
        engine: runningEngine(this.car),
        wheels: p.wheels || 1,
        suspension: p.suspension || 1,
        awd: !!p.awd,
        power: extra.power ?? 1,
        wind: extra.wind || 0,
        weather: this.weather?.safe ? null : this.weather,
      },
      extra.tether ?? (this.rope?.held ? null : this.rope),
      this.players
        ? workshopBarriers(this.players, this.state.x, this.state.z, DRIVE.probeRadius).concat(
            extra.others || []
          )
        : extra.others || []
    )
    this.state = this.drive.snapshot()
  }
  data() {
    return {
      name: this.name,
      lot: this.lot,
      s: this.state,
      foot: this.driving ? null : this.foot,
      gear: this.gear,
      hand: this.hand,
      busy: this.busy,
      drops: this.profile.drops,
      rope: this.rope,
      car: this.car,
      sign: this.profile.sign,
      style: this.profile.style,
      run: this.run,
    }
  }
}
