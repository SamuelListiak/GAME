import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import * as T from 'three'
import { vehicle } from '../public/sim.js'
registerHooks({
  resolve(name, context, next) {
    return next(name === '/three.js' ? 'three' : name, context)
  },
})
// Geometry only. Plate labels and contact shadows do not need a rasterizer in this test.
globalThis.document = {
  createElement() {
    return {
      getContext() {
        return {
          fillRect() {},
          fillText() {},
          createRadialGradient() {
            return { addColorStop() {} }
          },
        }
      },
    }
  },
}
const { car } = await import('../public/models.js')
test('tire and tread vertices clear the tunnel and arch lip at both travel limits and full lock', () => {
  const v = new T.Vector3(),
    instance = new T.Matrix4(),
    transform = new T.Matrix4()
  let clearance = 1,
    tested = 0
  for (const suv of [false, true])
    for (const compound of [0, 1, 2, 3]) {
      const model = car(new T.Scene(), suv, false, compound)
      const p = { ...vehicle(), lights: true, y: 0, speed: 13 }
      const shell = model.bottom.children.find((o) => o.geometry?.type === 'ExtrudeGeometry')
      assert(shell)
      for (const steer of [-0.61, 0, 0.61])
        for (const height of [-2, 2])
          for (const load of [0.25, 1.9]) {
            p.steer = steer
            p.contacts = Array.from({ length: 4 }, (_, i) => ({ h: i % 2 ? height : -height, load }))
            model.update(p, 1 / 60, false, false)
            model.g.updateMatrixWorld(true)
            for (const { mount, wheel } of model.tires) {
              assert(mount.position.y >= -0.147 && mount.position.y <= 0.094)
              for (const o of wheel.children) {
                const positions = o.geometry.attributes.position
                for (let i = 0; i < (o.isInstancedMesh ? o.count : 1); i++) {
                  transform.copy(o.matrixWorld)
                  if (o.isInstancedMesh) {
                    o.getMatrixAt(i, instance)
                    transform.multiply(instance)
                  }
                  for (let j = 0; j < positions.count; j++) {
                    v.fromBufferAttribute(positions, j).applyMatrix4(transform)
                    const gap = Math.min(
                      Math.abs(v.x) - 0.518,
                      0.498 - Math.hypot(Math.max(0, v.y), v.z - mount.position.z)
                    )
                    clearance = Math.min(clearance, gap)
                    tested++
                  }
                }
              }
            }
          }
    }
  console.log('Checked', tested, 'wheel vertices. Minimum clearance', Math.floor(clearance * 1000), 'mm')
  assert(clearance > 0.008)
})
const { particles } = await import('../public/effects.js')
test('snow, spray and rain share bounded buffers through 900 storm frames', () => {
  const scene = new T.Scene(),
    effects = particles(scene),
    original = scene.children.map((obj) => obj.geometry)
  const p = { ...vehicle(), vs: 14, speed: 14, slip: 0.95, skid: 0.7, water: 0.7, temp: 109 }
  const air = { snow: 1, rain: 0, wind: 1 }
  p.contacts = Array.from({ length: 4 }, () => ({ x: 0, s: 0, h: 0, type: 'snow', water: 0 }))
  for (let i = 0; i < 900; i++) {
    if (i === 450) {
      air.snow = 0
      air.rain = 1
      for (const c of p.contacts) {
        c.type = 'water'
        c.water = 0.7
      }
    }
    effects(p, air, 1 / 60, true)
    assert(scene.children[3].count <= 250)
  }
  assert.equal(scene.children.length, original.length)
  for (const [i, obj] of scene.children.entries()) {
    assert.equal(original[i], obj.geometry)
    assert(obj.geometry.attributes.position.array.every(Number.isFinite))
  }
  assert.equal(original[1].drawRange.count, 7800)
})
