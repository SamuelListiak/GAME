// ADR-0001 • Sculta GLBs have already been converted to Y-up, -Z forward.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DRIVE, CFG, fitment as catalog, rideLift } from '../shared/config.js'
import { installHardware, tunedWheel } from './tuning-mesh.js'
import { grade, vehicleSpec, slots } from '../shared/bodywork.js'
import { assembleBody } from './panel-mesh.js'

const models = new Map()
const finishes = new Map()
let loading

// One soft chassis footprint and four tighter tire contacts in one draw.
// The footprint sits just above the raised steel tracks in the workshop.
export const contactPlane = new T.PlaneGeometry(3.2, 5.5).rotateX(-Math.PI / 2).translate(0, 0.067, 0)
const contacts = new Map()
export function contactMaterial(wheels) {
  if (!contacts.has(wheels))
    contacts.set(
      wheels,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          hub: { value: new T.Vector2(DRIVE.track, DRIVE.axle) },
          tires: { value: wheels ? 1 : 0 },
        },
        vertexShader: `
      varying vec2 ground;
      void main() {
        ground = position.xz;
        vec4 p = vec4(position, 1.);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
        fragmentShader: `
      uniform vec2 hub;
      uniform float tires;
      varying vec2 ground;
      void main() {
        vec2 p = abs(ground);
        vec2 chassis = 1. - smoothstep(vec2(.42, 1.28), vec2(1.48, 2.67), p);
        vec2 footprint = (p - hub) / vec2(.43, .56);
        float r2 = dot(footprint, footprint);
        float rubber = tires * (.48 * exp(-6. * r2) + .28 * exp(-1.9 * r2));
        float occlusion = .52 * chassis.x * chassis.y;
        gl_FragColor = vec4(.016, .012, .009, mix(occlusion, 1., rubber));
      }`,
      })
    )
  return contacts.get(wheels)
}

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
      mesh.castShadow = ['body', 'frame', 'hood', 'wheel'].includes(part.name)
      mesh.receiveShadow = true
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

function install(group, side) {
  const assembly = models.get('winch').clone()
  assembly.position.copy(group.userData[side])
  if (side === 'rear') assembly.rotation.y = Math.PI
  group.add(assembly)
  return assembly
}

// A deliberately translucent fitting preview, separate from the owned winch.
const ghostMaterials = new Map()
export function previewWinch(group, side) {
  const ghost = install(group, side)
  ghost.traverse((mesh) => {
    if (!mesh.isMesh) return
    if (!ghostMaterials.has(mesh.material)) {
      const sample = mesh.material.clone()
      sample.transparent = true
      sample.opacity = 0.77
      sample.depthWrite = false
      ghostMaterials.set(mesh.material, sample)
    }
    mesh.material = ghostMaterials.get(mesh.material)
    mesh.castShadow = false
  })
  return ghost
}

const platePlane = new T.PlaneGeometry(0.53, 0.136)
function addPlate(group, text) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 132
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#10181e'
  ctx.fillRect(0, 0, 512, 132)
  ctx.fillStyle = '#f6f7ed'
  ctx.fillRect(6, 6, 500, 120)
  ctx.fillStyle = '#174aab'
  ctx.fillRect(6, 6, 48, 120)
  ctx.fillStyle = 'white'
  ctx.font = 'bold 26px Arial'
  ctx.fillText('SK', 12, 108)
  ctx.fillStyle = '#11191f'
  ctx.font = 'bold 92px monospace'
  ctx.textAlign = 'center'
  ctx.fillText(text, 280, 98, 424)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const mesh = new T.Mesh(platePlane, new T.MeshBasicMaterial({ map }))
  mesh.position.copy(group.userData.plate)
  group.add(mesh)
  group.userData.release = () => {
    map.dispose()
    mesh.material.dispose()
  }
}
export function makeCar({ model = 0, shell, paint, parts = {}, mount = 'front', rim, plate }, detail) {
  const spec = vehicleSpec({ model, shell })
  const group = shell ? assembleBody(models.get('rys'), shell) : models.get(spec.file).clone()
  if (shell) installHardware(group, parts)
  for (const part of group.children) {
    part.visible = part.name === 'frame' || !!shell?.[part.name] || !!parts[part.name]
    part.traverse((o) => {
      if (!o.isMesh || o.name !== 'paint') return
      const color = paint || CFG.paint[0]
      const key = color + '-' + o.material.side
      if (!finishes.has(key)) {
        const finish = new T.MeshPhysicalMaterial({
          color,
          metalness: 0.68,
          roughness: 0.29,
          clearcoat: 1,
          clearcoatRoughness: 0.095,
          envMapIntensity: 1.55,
          side: o.material.side,
        })
        finishes.set(key, finish)
      }
      o.material = finishes.get(key)
    })
  }
  const data = group.userData
  data.plate = shell
    ? new T.Vector3(...spec.plate)
    : new T.Vector3(0, spec.eye + 0.19, spec.mount + 0.055)
  data.badgeRail = shell ? !!shell.rear : !!parts.body
  if ((!shell || shell.rear) && (plate || detail === 'plate')) addPlate(group, plate || '-------')
  const selected = detail && group.children.find((child) => child.name === detail)
  if (selected && selected.children.length) {
    data.detail = new T.Box3().setFromObject(selected).getCenter(new T.Vector3())
    if (['engine', 'tank', 'awd', 'suspension', 'body', 'hood'].includes(detail)) {
      for (const child of group.children)
        if (
          shell
            ? slots.includes(child.name) || ['lights', 'glass'].includes(child.name)
            : ['body', 'glass', 'hood'].includes(child.name)
        )
          child.visible = false
    }
  }
  const city = shell ? grade(shell.wings) === 1 : !!spec.radius
  data.radius = shell && city ? 0.397 : (spec.radius ?? 0.43)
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
      const tire = shell
        ? tunedWheel(parts.wheels, rim ?? 0, data.radius)
        : models.get(city ? 'citytire' : 'tire').clone()
      wheel.add(tire)
      const right = i % 2
      wheel.position.set(
        right ? DRIVE.track : -DRIVE.track,
        data.radius - data.lift,
        i < 2 ? -DRIVE.axle : DRIVE.axle
      )
      if (!right) tire.scale.x *= -1
      group.add(wheel)
      data.wheels.push(wheel)
    }
  if (parts.winch && (!shell || shell[mount])) {
    data.winch = install(group, mount)
    data.hook = data[mount].clone().add(new T.Vector3(0, -0.037, mount === 'rear' ? 0.322 : -0.322))
  }
  return group
}

// Steering rotates the hub around local Y. Only the tyre rolls around its axle.
// Ackermann geometry gives the inner front wheel the tighter turn.
export function poseWheels(car, state, spin, contact) {
  const curvature = Math.tan((state.steer || 0) * 0.56) / (2 * DRIVE.axle)
  const { suspension, radius, lift } = car.userData
  if (suspension?.visible || contact) {
    // Fit the running gear and its contact shadow to the same support plane.
    const [fl, fr, rl, rr] = state.travel
    const travel = (fl + fr + rl + rr) * 0.25
    const pitch = Math.atan((fl + fr - rl - rr) / (4 * DRIVE.axle))
    const roll = Math.atan((fr + rr - fl - rl) / (4 * DRIVE.track))
    if (suspension?.visible) {
      suspension.position.y = travel - lift
      suspension.rotation.set(pitch, 0, roll)
    }
    if (contact) {
      contact.position.y = travel - lift
      contact.rotation.set(pitch, 0, roll)
      contact.visible = travel > -DRIVE.travel + 0.02
    }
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
