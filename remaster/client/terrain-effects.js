import * as T from 'three'
import { height, noise } from '../shared/world.js'
import { biome } from '../shared/wilderness.js'

// Keep paint and tyre geometry shared. Each actor has one independent dirt
// uniform, including the other drivers in a multiplayer session.
export function grime(car) {
  const wet = { value: 0 },
    clones = new Map()
  car.traverse((o) => {
    if (!o.isMesh) return
    const tyre = o.parent.name.startsWith('tire-')
    if (!tyre && o.name !== 'paint') return
    const original = o.material
    if (!clones.has(original)) {
      const mat = original.clone()
      mat.customProgramCacheKey = () => (tyre ? 'treadDust' : 'panelDust')
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.muck = wet
        shader.vertexShader =
          'varying vec3 localPos;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nlocalPos=position;'
          )
        shader.fragmentShader =
          'varying vec3 localPos;uniform float muck;\n' +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              `
          #include <color_fragment>
          vec2 uvMud=vec2(localPos.x+localPos.z,localPos.y);
          vec2 cell=floor(uvMud*78.);
          float grains=fract(sin(dot(cell,vec2(12.37,57.11)))*47314.);
          float splash=.18*sin(uvMud.x*26.+uvMud.y*13.)+.22*grains+.07*sin(uvMud.x*141.);
          float gate=${tyre ? '0.46+0.42*grains' : 'smoothstep(.0,.3,1.08*muck+splash-localPos.y)'};
          float mask=gate*smoothstep(0.,.29,muck);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.132,.065,.028)*(.55+.92*grains),mask);
        `
            )
            .replace(
              '#include <roughnessmap_fragment>',
              '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.88,mask);'
            )
      }
      clones.set(original, mat)
    }
    o.material = clones.get(original)
  })
  const free = car.userData.release
  car.userData.release = () => {
    free?.()
    for (const mat of clones.values()) mat.dispose()
  }
  return wet
}

function flecks(scene, count, color, size) {
  const pos = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
  const geo = new T.BufferGeometry().setAttribute('position', pos)
  const shape = new T.Points(
    geo,
    new T.PointsMaterial({ color, size, depthWrite: false, transparent: true })
  )
  shape.frustumCulled = false
  shape.visible = false
  scene.add(shape)
  return (amount, alpha, plot) => {
    shape.visible = amount > 0.005
    if (!shape.visible) return
    const n = Math.floor(amount * count)
    shape.material.opacity = alpha
    geo.setDrawRange(0, n)
    for (let i = 0; i < n; i++) plot(pos, i)
    pos.needsUpdate = true
  }
}
export function terrainEffects(scene) {
  const dust = flecks(scene, 1160, '#e5b16a', 0.106)
  const petals = flecks(scene, 410, '#ffb8cb', 0.079)
  const tail = flecks(scene, 165, '#63341d', 0.127)
  const stamp = new T.Object3D()
  const vortex = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshStandardMaterial({
      color: '#a6744b',
      roughness: 1,
      transparent: true,
      opacity: 0.37,
      depthWrite: false,
    }),
    310
  )
  const wave = new T.InstancedMesh(
    new T.DodecahedronGeometry(1, 0),
    new T.MeshStandardMaterial({ roughness: 0.95, flatShading: true }),
    168
  )
  for (const cloud of [vortex, wave]) {
    cloud.frustumCulled = false
    cloud.visible = false
    cloud.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(cloud)
  }
  const frac = (x) => x - Math.floor(x)
  return (me, p, t, event, amount) => {
    const { x, y, z } = p,
      { kind } = event || {}
    const storm = kind === 'sandstorm' || kind === 'tornado'
    dust(storm ? amount : 0, 0.74, (pos, i) => {
      pos.setXYZ(
        i,
        x - 27 + 54 * frac(noise(i, 1) + t * 0.49 - x / 54),
        y - 6 + 18 * noise(i, 5) + Math.sin(i + t * 2),
        z - 25 + 50 * frac(noise(i, 3) - t * 0.07 - z / 50)
      )
    })
    petals(biome(x, z) === 'blossom' ? 1 : 0, 0.87, (pos, i) => {
      pos.setXYZ(
        i,
        x - 21 + 42 * frac(noise(i, 11) + t * 0.028 - x / 42) + 0.4 * Math.sin(i + 3 * t),
        y - 6 + 16 * frac(noise(i, 88) - t * 0.063 - y / 16),
        z - 20 + 40 * frac(noise(i, 7) + t * 0.013 - z / 40)
      )
    })
    const s = me.s
    tail(
      !me.foot && s.surface === 'mud' ? Math.min(1, (Math.abs(s.speed) + (s.slip || 0)) * 0.16) : 0,
      0.86,
      (pos, i) => {
        const age = frac(t * 1.72 + noise(i, 34)),
          width = (i % 2 ? 0.87 : -0.87) * (1 + 0.46 * age)
        const length = (s.speed < 0 ? -1 : 1) * (1.37 + age * 3.3)
        pos.setXYZ(
          i,
          s.x + Math.sin(s.yaw) * length + Math.cos(s.yaw) * width,
          s.y + 0.3 + age * (1 - age) * noise(i, 81) * 4.5,
          s.z + Math.cos(s.yaw) * length - Math.sin(s.yaw) * width
        )
      }
    )
    vortex.visible = kind === 'tornado' && amount > 0.03
    if (vortex.visible) {
      const base = height(event.x, event.z)
      const time = event.elapsed
      for (let i = 0; i < vortex.count; i++) {
        const f = frac(noise(i, 3) + time * 0.165),
          r = 2 + f * f * 19
        const a = i * 2.39 + time * (4 - 0.95 * f)
        stamp.position.set(
          event.x + r * Math.sin(a) + Math.sin(f * 7 + time) * f * 5,
          base + f * 97,
          event.z + r * Math.cos(a) + f * 14
        )
        stamp.rotation.set(f, a, time + i)
        stamp.scale.setScalar(1.7 + r * 0.36)
        stamp.updateMatrix()
        vortex.setMatrixAt(i, stamp.matrix)
      }
      vortex.instanceMatrix.needsUpdate = true
      vortex.material.opacity = 0.29 * Math.sqrt(amount)
    }
    const snow = kind === 'avalanche'
    wave.visible = (snow || kind === 'landslide') && amount > 0.03
    if (wave.visible) {
      wave.material.color.set(snow ? '#e1f3ff' : '#8c5534')
      for (let i = 0; i < wave.count; i++) {
        const u = Math.floor(x / 20) * 20 + noise(i, 2) * 98 - 39
        const v = event.front + noise(i, 32) * 13 - 6
        const r = (0.49 + noise(i, 123) * (snow ? 3.78 : 1.55)) * Math.sqrt(amount)
        const bounce = Math.abs(Math.sin(event.elapsed * 4 + i))
        stamp.position.set(u, height(u, v) + r * (0.45 + bounce * 0.58), v)
        stamp.rotation.set(event.elapsed * 2, i * 0.1, i)
        stamp.scale.set(r * 1.42, r, r)
        stamp.updateMatrix()
        wave.setMatrixAt(i, stamp.matrix)
      }
      wave.instanceMatrix.needsUpdate = true
    }
  }
}
