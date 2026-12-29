import { terrainEffects } from './terrain-effects.js'
// TR-peaks-001. Local weather presentation only. The server owns effects on driving.
import * as T from 'three'
import { height, noise } from '../shared/world.js'
import { EVENTS } from '../shared/config.js'
import { props } from './props.js'

const { sin, cos, PI, max, min } = Math
const wrap = (v, n) => v - n * Math.floor(v / n)
const tint = {
  rain: new T.Color(0x899aab),
  tornado: new T.Color(0xb28b63),
  sandstorm: new T.Color(0xd19c68),
  landslide: new T.Color(0xb5987b),
  avalanche: new T.Color(0xd0e2eb),
  storm: new T.Color(0x768ba5),
  rockfall: new T.Color(0xaf967d),
  blizzard: new T.Color(0xdce9f3),
}

// Wrap particles in world coordinates. Rotating the camera doesn't rotate rain.
function precipitation(scene, snow) {
  const count = snow ? 890 : 580
  const position = new T.BufferAttribute(new Float32Array(count * (snow ? 3 : 6)), 3)
  position.setUsage(T.DynamicDrawUsage)
  const geometry = new T.BufferGeometry().setAttribute('position', position)
  const base = { color: snow ? 0xf9fcff : 0xbeddf9, depthWrite: false, transparent: true }
  const cloud = snow
    ? new T.Points(geometry, new T.PointsMaterial({ ...base, size: 0.108 }))
    : new T.LineSegments(geometry, new T.LineBasicMaterial(base))
  const seeds = Array.from({ length: count }, (_, i) => [
    noise(i, 5) * 48,
    noise(i, 7) * 26,
    noise(i, 9) * 48,
    noise(i, 11),
  ])
  cloud.visible = false
  cloud.frustumCulled = false
  scene.add(cloud)
  return (pos, t, strength) => {
    cloud.visible = strength > 0.02
    if (!cloud.visible) return
    cloud.material.opacity = (snow ? 0.94 : 0.48) * min(1, strength * 2)
    const n = Math.floor(count * strength)
    geometry.setDrawRange(0, snow ? n : n * 2)
    for (let i = 0; i < n; i++) {
      const [a, b, c, k] = seeds[i]
      const drift = snow ? sin(t * 1.35 + c) * 0.8 : 0
      const x = pos.x - 24 + wrap(a + t * (snow ? 8 + k * 3 : 4) - pos.x + drift, 48)
      const y = pos.y - 10 + wrap(b - t * (snow ? 2.3 + k * 1.3 : 19 + k * 6) - pos.y, 26)
      const z = pos.z - 24 + wrap(c + t * 1.55 - pos.z + drift, 48)
      if (snow) position.setXYZ(i, x, y, z)
      else {
        position.setXYZ(i * 2, x, y, z)
        position.setXYZ(i * 2 + 1, x - 0.144, y + 0.72 + k * 0.25, z - 0.054)
      }
    }
    position.needsUpdate = true
  }
}

function rockfall(scene) {
  const count = 21
  const rocks = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    new T.MeshStandardMaterial({ flatShading: true }),
    count
  )
  const dust = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshBasicMaterial({ color: 0xb69b77, transparent: true, opacity: 0.25, depthWrite: false }),
    count
  )
  const pose = new T.Object3D()
  const particles = Array.from({ length: count }, (_, i) => {
    rocks.setColorAt(i, new T.Color().setHSL(0.07, 0.12, 0.19 + noise(i, 21) * 0.21))
    return { cycle: -1, size: 0.155 + noise(i, 59) * 0.459 }
  })
  for (const obj of [rocks, dust]) {
    obj.instanceMatrix.setUsage(T.DynamicDrawUsage)
    obj.frustumCulled = false
    obj.visible = false
    scene.add(obj)
  }
  return (pos, time, strength) => {
    rocks.visible = dust.visible = strength > 0.02
    if (!rocks.visible) return
    const n = Math.ceil(count * strength)
    rocks.count = dust.count = n
    for (let i = 0; i < n; i++) {
      const p = particles[i],
        phase = time + i * 1.441,
        cycle = Math.floor(phase / 3.5),
        age = phase - 3.5 * cycle
      if (p.cycle !== cycle) {
        p.cycle = cycle
        const angle = 2 * PI * noise(i, cycle, 41),
          radius = 6 + noise(i, cycle, 13) * 24
        p.x = pos.x + sin(angle) * radius
        p.z = pos.z + cos(angle) * radius
        const dx = height(p.x - 1, p.z) - height(p.x + 1, p.z)
        const dz = height(p.x, p.z - 1) - height(p.x, p.z + 1)
        const speed = 4.4 / max(0.15, Math.hypot(dx, dz))
        p.vx = dx * speed
        p.vz = dz * speed
      }
      const x = p.x + p.vx * age,
        z = p.z + p.vz * age,
        ground = height(x, z)
      const r = p.size * min(1, (3.5 - age) * 2.5)
      const lift = age < 2 ? 19.62 - 4.905 * age * age : max(0, 4.905 * (age - 2) * (3.1 - age))
      pose.position.set(x, ground + r + lift, z)
      pose.rotation.set(age * 3, i * 2.7, age * 2.24)
      pose.scale.set(r * 1.21, r, r * 0.89)
      pose.updateMatrix()
      rocks.setMatrixAt(i, pose.matrix)
      const plume = age > 2 ? 1.9 * r * sin(((age - 2) * PI) / 1.5) : 0
      pose.position.y = ground + 0.47 * plume
      pose.scale.set(plume * 1.6, plume * 0.71, plume)
      pose.updateMatrix()
      dust.setMatrixAt(i, pose.matrix)
    }
    rocks.instanceMatrix.needsUpdate = dust.instanceMatrix.needsUpdate = true
  }
}

// One distant fork per thunderclap, no repeated flashes.
function lightning(scene) {
  const points = []
  let x = 0
  for (let i = 0; i < 15; i++) {
    const y = 105 - i * 7,
      dx = (noise(i, 99) - 0.5) * 12
    points.push(new T.Vector3(x, y, 0), new T.Vector3(x + dx, y - 7, 1))
    if (i % 4 === 2) points.push(new T.Vector3(x, y, 0), new T.Vector3(x - dx * 2, y - 13, -3))
    x += dx
  }
  const bolt = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({ color: 0xdaeeff, transparent: true, depthWrite: false })
  )
  bolt.visible = false
  scene.add(bolt)
  let next = 1
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  return (pos, camera, t, strength) => {
    if (strength < 0.5 || reduced) {
      bolt.visible = false
      return 0
    }
    if (t >= next) {
      const x = pos.x - camera.position.x,
        z = pos.z - camera.position.z
      const angle = Math.atan2(x, z) + 0.91 * (noise(Math.floor(t), 61) - 0.5)
      const sx = pos.x + sin(angle) * 88,
        sz = pos.z + cos(angle) * 88
      bolt.position.set(sx, height(sx, sz), sz)
      bolt.rotation.y = angle
      next = t + 8
    }
    const flash = max(0, 1 - (t - next + 8) * 2.8)
    bolt.visible = flash > 0
    bolt.material.opacity = flash
    return flash
  }
}

/** Update local atmospheric effects and the visible equipment of all connected players. */
export function effects(scene) {
  const outdoors = terrainEffects(scene)
  const rain = precipitation(scene, false),
    snow = precipitation(scene, true),
    stones = rockfall(scene)
  const strike = lightning(scene),
    updateProps = props(scene)
  const fog = scene.fog,
    sky = scene.userData.air
  const sun = scene.children.find((o) => o.isDirectionalLight)
  let t = 0
  return function update(me, players, actors, camera, dt) {
    t += dt
    updateProps(me, players, actors, t)
    const pos = me.foot || me.s,
      weather = me.weather,
      kind = weather?.kind
    const strength = weather ? min(1, max(0, weather.strength)) : 0
    const outside = weather?.safe ? 0 : strength
    const storm = kind === 'storm' ? outside : 0
    outdoors(me, pos, t, weather, outside)
    rain(pos, t, kind === 'rain' ? outside : storm)
    snow(pos, t, kind === 'blizzard' || kind === 'avalanche' ? outside : 0)
    stones(pos, t, kind === 'rockfall' || kind === 'landslide' ? outside : 0)
    const flash = strike(pos, camera, t, storm)
    const air = (weather?.safe ? 0.42 : 1) * strength
    const blend = 1 - Math.exp(-dt * 3)
    fog.color.lerp(tint[kind] || sky.color, blend)
    const visibility = me.foot ? 1 : 1 - EVENTS.lightBonus * ((me.car.parts.lights || 1) - 1)
    const density =
      sky.density +
      air *
        visibility *
        (kind === 'blizzard' || kind === 'avalanche'
          ? 0.029
          : kind === 'sandstorm'
            ? 0.022
            : kind === 'storm' || kind === 'rain'
              ? 0.012
              : 0.006)
    fog.density += (density - fog.density) * blend
    if (sun) {
      const target = sky.power * (1 - air * (kind === 'storm' ? 0.74 : 0.38))
      sun.intensity += (target - sun.intensity) * blend + dt * flash * 4
    }
  }
}
