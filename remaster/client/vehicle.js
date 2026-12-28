// ADR-0001 • Sculta GLBs have already been converted to Y-up, -Z forward.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DRIVE, CFG, fitment as catalog, rideLift } from '../shared/config.js'

const models = new Map()
const finishes = new Map()
const ghost = new T.MeshBasicMaterial({
  color: 0x5affea,
  transparent: true,
  opacity: 0.48,
  depthWrite: false,
})
let loading

// Batch each removable part separately. Keep paint and lenses independent of trim.
function prepare(scene) {
  const result = new T.Group()
  scene.updateMatrixWorld(true)
  for (const part of scene.children) {
    const batches = new Map()
    part.traverse((obj) => {
      if (!obj.isMesh) return
      const { material: mat } = obj
      const key =
        mat.name === 'paint' || mat.name === 'glass' || mat.emissive.getHex() ? mat.name : 'trim'
      if (!batches.has(key))
        batches.set(key, {
          material:
            key === 'trim'
              ? new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.22, roughness: 0.57 })
              : mat,
          geometries: [],
        })
      const g = obj.geometry.clone().applyMatrix4(obj.matrixWorld)
      if (key === 'trim') {
        const colors = new Float32Array(g.attributes.position.count * 3)
        for (let i = 0; i < colors.length; i += 3) mat.color.toArray(colors, i)
        g.setAttribute('color', new T.BufferAttribute(colors, 3))
      }
      batches.get(key).geometries.push(g)
    })
    const group = new T.Group()
    group.name = part.name
    for (const [key, batch] of batches) {
      const mesh = new T.Mesh(mergeGeometries(batch.geometries), batch.material)
      mesh.name = key
      mesh.castShadow = mesh.receiveShadow = true
      group.add(mesh)
    }
    result.add(group)
  }
  return result
}

/** Decode the fleet once before entering the world. */
export function preloadCars() {
  const loader = new GLTFLoader()
  return (loading ??= Promise.all(
    [...catalog.map((entry) => entry.file), 'tire', 'citytire', 'winch'].map(async (name) => {
      const { scene } = await loader.loadAsync('/client/models/' + name + '.glb')
      models.set(name, prepare(scene))
    })
  ))
}

function install(group, side, preview) {
  const assembly = models.get('winch').clone()
  assembly.position.copy(group.userData[side])
  if (side === 'rear') assembly.rotation.y = Math.PI
  if (preview)
    assembly.traverse((o) => {
      if (o.isMesh) {
        o.material = ghost
        o.castShadow = false
      }
    })
  group.add(assembly)
  return assembly
}

/** Render a semi-transparent winch on the selected bumper. */
export function previewWinch(group, side) {
  return install(group, side, true)
}

/** Rebuild a local or replicated car from its owned parts. Origin at ground level. */
export function makeCar({ model = 0, paint, parts = {}, mount = 'front' }) {
  const spec = catalog[model]
  const group = models.get(spec.file).clone()
  for (const part of group.children) {
    part.visible = part.name === 'frame' || !!parts[part.name]
    part.traverse((o) => {
      if (!o.isMesh || o.name !== 'paint') return
      const color = paint || CFG.paint[0]
      if (!finishes.has(color)) {
        const finish = o.material.clone()
        finish.color.set(color)
        finishes.set(color, finish)
      }
      o.material = finishes.get(color)
    })
  }
  const data = group.userData
  data.radius = spec.radius ?? 0.43
  data.lift = rideLift(parts)
  data.suspension = group.getObjectByName('suspension')
  if (data.suspension) data.suspension.position.y = -data.lift
  data.front = new T.Vector3(0, spec.eye, -spec.mount)
  data.rear = new T.Vector3(0, spec.eye, spec.mount)
  data.sticker = new T.Vector3(...spec.sticker)
  data.wheels = []
  if (parts.wheels)
    for (let i = 0; i < 4; i++) {
      const wheel = new T.Group()
      const tire = models.get(spec.radius ? 'citytire' : 'tire').clone()
      wheel.add(tire)
      const right = i % 2
      wheel.position.set(
        right ? DRIVE.track : -DRIVE.track,
        data.radius - data.lift,
        i < 2 ? -DRIVE.axle : DRIVE.axle
      )
      if (!right) tire.scale.x = -1
      group.add(wheel)
      data.wheels.push(wheel)
    }
  if (parts.winch) {
    data.winch = install(group, mount, false)
    data.hook = data[mount].clone().add(new T.Vector3(0, -0.037, mount === 'rear' ? 0.322 : -0.322))
  }
  return group
}

// Steering rotates the hub around local Y. Only the tyre rolls around its axle.
// Ackermann geometry gives the inner front wheel the tighter turn.
export function poseWheels(car, state, spin) {
  const curvature = Math.tan((state.steer || 0) * 0.56) / (2 * DRIVE.axle)
  const { suspension, radius, lift } = car.userData
  if (suspension?.visible) {
    // Fit the running gear to the average plane through the four wheel contacts.
    const [fl, fr, rl, rr] = state.travel
    suspension.position.y = (fl + fr + rl + rr) * 0.25 - lift
    suspension.rotation.x = Math.atan((fl + fr - rl - rr) / (4 * DRIVE.axle))
    suspension.rotation.z = Math.atan((fr + rr - fl - rl) / (4 * DRIVE.track))
  }
  for (const [i, hub] of car.userData.wheels.entries()) {
    hub.position.y = radius - lift + state.travel[i]
    // Suspension camber follows compression and remains independent of steering.
    hub.rotation.order = 'YXZ'
    hub.rotation.z = (i % 2 ? 1 : -1) * Math.max(-0.04, Math.min(0.065, 0.012 + state.travel[i] * 0.21))
    hub.rotation.y =
      i < 2 ? Math.atan((2 * DRIVE.axle * curvature) / (1 + hub.position.x * curvature)) : 0
    hub.children[0].rotation.x = spin
  }
}
