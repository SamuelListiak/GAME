// ADR-0001 • TR-ride-001 / TR-handling-001. Metres, seconds, +Y up, local -Z forward.
import RAPIER from '@dimforge/rapier3d-compat'
import * as terrain from './world.js'
import { DRIVE as D } from './config.js'

await RAPIER.init()
const dt = 1 / D.hz
const clamp = (x, max) => Math.min(max, Math.max(-max, x))
const approach = (x, target, rate) => x + (target - x) * (1 - Math.exp(-rate * dt))
const vector = () => ({ x: 0, y: 0, z: 0 })
const zero = vector()
const none = []

/** One isolated collision world per player. Example: const car = new Drive(0, 0). */
export class Drive {
  constructor(x, z, yaw = 0, ground = terrain) {
    this.ground = ground
    this.world = new RAPIER.World({ x: 0, y: -D.gravity, z: 0 })
    this.world.timestep = dt
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .enabledRotations(false, true, false)
        .setCanSleep(false)
        .setCcdEnabled(true)
    )
    this.world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(...D.chassis)
        .setMass(D.mass)
        .setFriction(D.bodyFriction),
      this.body
    )
    this.pool = []
    this.p = vector()
    this.v = vector()
    this.impulse = vector()
    this.spin = vector()
    this.rotation = { x: 0, y: 0, z: 0, w: 1 }
    this.groundY = new Float64Array(4)
    this.travel = [0, 0, 0, 0]
    this.reset(x, z, yaw)
  }
  /** Reset pose and motion after recovery, e.g. car.reset(x,z,heading). */
  reset(x, z, yaw = 0) {
    this.pitchRate = this.rollRate = 0
    this.sink = this.dirt = 0
    this.surface = null
    this.yaw = yaw
    this.heat = this.slip = this.steer = this.speed = this.pitch = this.roll = 0
    this.p.x = x
    this.p.z = z
    this.probe()
    this.p.y = this.floor
    this.floorRate = 0
    this.pitch = Math.atan(this.grade)
    this.roll = Math.atan(this.bank)
    this.travel.fill(0)
    this.body.setTranslation(this.p, true)
    this.body.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true)
    this.body.setLinvel(zero, true)
    this.body.setAngvel(zero, true)
  }
  // Estimate the support plane from FL, FR, RL, RR contact patches.
  probe() {
    const { x, z } = this.p
    const s = (this.s = Math.sin(this.yaw)),
      c = (this.c = Math.cos(this.yaw))
    const y = this.groundY
    for (let i = 0; i < 4; i++) {
      const left = i % 2 ? D.track : -D.track
      const rear = i < 2 ? -D.axle : D.axle
      y[i] = this.ground.height(x + left * c + rear * s, z - left * s + rear * c)
    }
    this.floor = (y[0] + y[1] + y[2] + y[3]) / 4
    this.grade = (y[0] + y[1] - y[2] - y[3]) / (4 * D.axle)
    this.bank = (y[1] + y[3] - y[0] - y[2]) / (4 * D.track)
  }
  // Pooled Rapier colliders keep contact response active across chunk boundaries.
  blockers(others) {
    let count = 0
    const near = this.ground.obstacles(this.p.x, this.p.z, D.probeRadius)
    for (let i = 0; i < near.length + others.length; i++) {
      const o = i < near.length ? near[i] : others[i - near.length]
      if (Math.hypot(o.x - this.p.x, o.z - this.p.z) > D.probeRadius + (o.r ?? D.carRadius)) continue
      const collider = (this.pool[count] ??= this.world.createCollider(
        RAPIER.ColliderDesc.cylinder(D.barrierHeight, D.carRadius)
      ))
      collider.setEnabled(true)
      if (collider.radius() !== Math.fround(o.r ?? D.carRadius)) collider.setRadius(o.r ?? D.carRadius)
      this.impulse.x = o.x
      this.impulse.y = this.p.y
      this.impulse.z = o.z
      collider.setTranslation(this.impulse)
      count++
    }
    for (; count < this.pool.length; count++) this.pool[count].setEnabled(false)
  }
  // A cable only pulls in extension, with damping along the stretched line.
  cable(rope) {
    const mount = (rope.side === 'rear' ? -1 : 1) * (rope.mount ?? D.mount)
    const dx = rope.x - this.p.x + mount * this.s
    const dz = rope.z - this.p.z + mount * this.c
    const dy = rope.y - this.p.y - (rope.eye ?? D.eye)
    const dist = Math.hypot(dx, dy, dz)
    if (dist <= rope.length || !dist) return 0
    const along = (this.v.x * dx + this.v.y * dy + this.v.z * dz) / dist
    const force = Math.max(
      0,
      Math.min(D.winchMax, (dist - rope.length) * D.cableRate - along * D.cableDamping)
    )
    if (force > 1.3) this.sink = Math.max(0, this.sink - dt * force * 0.37)
    this.impulse.x += (force * dx) / dist
    this.impulse.z += (force * dz) / dist
    this.impulse.y += clamp((force * dy) / dist, D.lift)
    return (-mount * (this.c * dx - this.s * dz) * force * D.twist) / dist
  }
  engine(input, stats, grounded, grip) {
    const gear =
      Number.isInteger(input.gear) && input.gear >= -1 && input.gear < D.limits.length ? input.gear : 0
    const index = gear === -1 ? 0 : gear
    const vmax = D.limits[index]
    const throttle = Math.max(0, Math.min(stats.power ?? 1, 1))
    const open = throttle > 0 && grounded && input.gas && !input.park && !input.brake && gear && vmax
    const rpm = open ? Math.max(0, (this.speed * Math.sign(gear)) / vmax) : 0
    const torque = open
      ? throttle * D.accel[index] * D.power[(stats.engine || 1) - 1] * Math.sign(gear)
      : 0
    const drive = torque * clamp((1 - rpm) * D.cutoff, 1)
    this.slip = Math.max(0, Math.abs(drive) - grip)
    const load = open
      ? D.baseHeat + Math.min(D.slipHeat, this.slip * D.heatPerSlip) + rpm * D.rpmHeat
      : 0
    this.heat = Math.max(
      0,
      Math.min(
        D.maxHeat,
        this.heat +
          dt *
            (load -
              D.cooling -
              D.hoodCooling * ((stats.hood || 1) - 1) -
              Math.abs(this.speed) * D.airCool)
      )
    )
    return clamp(drive, grip) * (1 - Math.max(0, this.heat - D.hot) * D.loss)
  }
  tires(input, stats) {
    const { s, c, p, v } = this
    const field = this.ground.terrainAt?.(p.x, p.z)
    const type = (this.surface = field?.type ?? this.ground.surface(p.x, p.z))
    const { kind, strength = 0, impact = 0 } = stats.weather || {}
    const wet = kind === 'storm' || kind === 'rain' ? strength : 0
    const powder = kind === 'blizzard' || kind === 'sandstorm' ? strength : 0
    const speed = Math.hypot(v.x, v.z)
    if (type === 'mud')
      this.dirt = Math.min(1, this.dirt + dt * (0.036 * speed + 0.08 * Number(!!input.gas)))
    else if (type === 'water' || wet)
      this.dirt = Math.max(0, this.dirt - dt * (type === 'water' ? 0.33 : 0.018 * wet))
    const deep = field?.deep
    const resistance = (stats.awd ? 0.54 : 1) * (stats.wheels === 3 ? 0.67 : 1)
    if (!deep) this.sink = Math.max(0, this.sink - 2 * dt)
    else if (speed < 2.5 && input.gas)
      this.sink = Math.min(1, this.sink + dt * resistance * (0.7 + wet * 0.43))
    else if (speed > 3) this.sink = Math.max(0, this.sink - dt * 0.72)
    const contact =
      (deep ? 0.62 : 1) * (1 - 0.18 * wet - 0.12 * powder - 0.37 * impact) * (1 - this.sink * 0.91)
    const [traction, rolling] = D.surfaces[type] ?? D.surfaces.grass
    const compression = this.floor - p.y
    const grounded = compression >= -D.droop
    const grip = grounded ? contact * traction * D.tires[(stats.wheels || 1) - 1] : 0
    const forward = (this.speed = -s * v.x - c * v.z),
      side = c * v.x - s * v.z
    const assist = stats.awd ? D.awd : 1
    const power = this.engine(input, stats, grounded, grip * assist)
    const gravity = grounded ? D.gravity / Math.hypot(1, this.grade, this.bank) : 0
    const drag = forward * Math.abs(forward) * D.airDrag
    const resist =
      rolling +
      (deep ? 1.48 * resistance + speed * 0.43 : 0) +
      (input.park ? D.park : input.brake ? D.brakes : 0)
    const downhill = power - gravity * this.grade - drag
    const along =
      downhill - clamp(forward / dt + downhill, Math.min(resist, grip * D.brakeGrip) + this.sink * 3.1)
    const across = -gravity * this.bank - clamp(side / dt - gravity * this.bank, grip * D.lateral)
    this.impulse.x = across * c - along * s + (stats.wind || 0)
    this.impulse.z = -across * s - along * c + impact * (kind === 'avalanche' ? 5.8 : 3.1)
    const spring = D.spring[(stats.suspension || 1) - 1]
    // Damper velocity is relative to the contact plane, so a steady climb
    // doesn't consume suspension travel even when world Y changes rapidly.
    const relativeY = v.y - this.floorRate
    this.impulse.y = grounded
      ? Math.max(
          0,
          Math.min(
            D.bumpMax,
            D.gravity + spring * compression - relativeY * Math.sqrt(spring) * D.damping
          )
        )
      : 0
    this.steer = approach(this.steer, Number(!!input.left) - Number(!!input.right), D.steerRate)
    return (
      clamp(forward * D.turn, D.turnMax / (1 + Math.abs(forward) * D.steerFade)) *
      this.steer *
      (grounded ? 1 : 0)
    )
  }
  suspension(stats) {
    const settle = D.attitude[(stats.suspension || 1) - 1]
    const squat = clamp(
      ((-this.s * this.impulse.x - this.c * this.impulse.z) * D.squat) / (D.mass * dt),
      D.maxTilt
    )
    // Damped pitch and roll use independent angular velocities at fixed 60 Hz.
    const stiffness = settle * settle,
      damping = 2 * D.attitudeDamping * settle
    const pitchTarget = Math.atan(this.grade) + squat
    this.pitchRate += ((pitchTarget - this.pitch) * stiffness - damping * this.pitchRate) * dt
    this.pitch += dt * this.pitchRate
    const lean = clamp(-this.spin.y * this.speed * D.lean, D.maxTilt)
    this.rollRate +=
      ((Math.atan(this.bank) + lean - this.roll) * stiffness - damping * this.rollRate) * dt
    this.roll += dt * this.rollRate
    const pitch = Math.sin(this.pitch) * D.axle,
      bank = Math.sin(this.roll) * D.track
    for (let i = 0; i < 4; i++) {
      const wheelY = this.p.y + (i < 2 ? pitch : -pitch) + (i % 2 ? bank : -bank)
      this.travel[i] = clamp(this.groundY[i] - wheelY, D.travel)
    }
  }
  /** Advance exactly one 60 Hz simulation tick. Example: car.step(keys, parts, cable, peers). */
  step(input, stats, rope = null, others = none) {
    this.body.linvel(this.v)
    this.blockers(others)
    let target = this.tires(input, stats)
    if (rope) target += this.cable(rope)
    const j = this.impulse
    j.x *= D.mass * dt
    j.y *= D.mass * dt
    j.z *= D.mass * dt
    this.body.applyImpulse(j, true)
    this.body.angvel(this.spin)
    this.spin.y = approach(this.spin.y, target, D.yawRate)
    this.body.setAngvel(this.spin, true)
    this.world.step()
    this.body.translation(this.p)
    this.body.rotation(this.rotation)
    this.yaw = 2 * Math.atan2(this.rotation.y, this.rotation.w)
    const previousFloor = this.floor
    this.probe()
    this.floorRate = clamp((this.floor - previousFloor) / dt, D.floorLimit)
    this.body.linvel(this.v)
    if (this.p.y < this.floor - D.travel) {
      this.p.y = this.floor - D.travel
      this.body.setTranslation(this.p, true)
      this.v.y = Math.max(0, this.v.y)
      this.body.setLinvel(this.v, true)
    }
    this.speed = -this.s * this.v.x - this.c * this.v.z
    this.suspension(stats)
  }
  /** Return a detached pose for network or rendering, e.g. JSON.stringify(car.snapshot()). */
  snapshot() {
    const { x, y, z } = this.p
    const { yaw, pitch, roll, speed, heat, slip } = this
    return {
      x,
      y,
      z,
      yaw,
      pitch,
      roll,
      speed,
      heat,
      slip,
      dirt: Math.round(this.dirt * 100) / 100,
      sink: Math.round(this.sink * 100) / 100,
      surface: this.surface,
      steer: this.steer,
      travel: this.travel.slice(),
    }
  }
  /** Release WASM memory on disconnect with car.free(). */
  free() {
    this.world.free()
  }
}
