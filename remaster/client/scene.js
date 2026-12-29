import { grime } from './terrain-effects.js'
import { atmosphere } from './atmosphere.js'
import { avatar, animateDriver } from './driver.js'
import { samplePose } from './motion.js'
import { constrainCamera, outdoorView } from './camera.js'
import { localLights, mountainSky, postProcessing } from './lighting.js'
import { effects } from './events.js'
import { badges } from './badges.js'
import { workshops } from './workshop.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { createLand } from './land.js'
import { makeCar, preloadCars, poseWheels, contactPlane, contactMaterial } from './vehicle.js'
import { height, surface, anchors, lots } from '../shared/world.js'
import { CFG } from '../shared/config.js'
const V = T.Vector3,
  vec = ({ x, y, z }) => new V(x, y, z),
  cube = new T.BoxGeometry(),
  mats = new Map()
const angles = {
  wheels: [1.32, 0.32, -0.5],
  plate: [0.09, 0.12, 1.05],
  engine: [1.25, 1.68, -1.12],
  hood: [1.5, 1.7, -1.9],
  glass: [2.4, 1.1, -2.6],
  lights: [0.95, 0.55, -2.7],
  tank: [1.65, 1.5, 1.45],
  suspension: [2.8, 1.7, -1.8],
  awd: [2.3, 1.55, 1.1],
  tow: [1.1, 0.65, 1.6],
}
function detailShot(car, part) {
  const { rear, front, wheels, plate, detail } = car.userData
  const target = new V(0, 0.9, 0)
  let offset = new V(...(angles[part] || [3.7, 1.9, -3.2]))
  if (part === 'wheels') target.copy(wheels[1].position)
  else if (part === 'plate') target.copy(plate)
  else if (part === 'winch') {
    const back = car.userData.winch.position.z > 0
    target.copy(back ? rear : front)
    offset.set(1.05, 0.58, back ? 1.65 : -1.65)
  } else if (detail) target.copy(detail)
  return [target, offset.multiplyScalar(Math.max(1, 1.38 / (innerWidth / innerHeight)))]
}
function box(g, color, x, y, z, w, h, d) {
  if (!mats.has(color)) mats.set(color, new T.MeshStandardMaterial({ color }))
  const b = new T.Mesh(cube, mats.get(color))
  b.position.set(x, y, z)
  b.scale.set(w, h, d)
  b.receiveShadow = true
  g.add(b)
  return b
}
function ropeMesh() {
  const g = new T.BufferGeometry().setAttribute(
    'position',
    new T.BufferAttribute(new Float32Array(39), 3)
  )
  const line = new T.Line(g, new T.LineBasicMaterial({ color: 0xffba39 }))
  line.frustumCulled = false
  return line
}
function drawRope(line, start, end, len) {
  const p = line.geometry.attributes.position
  const slack = Math.min(2, Math.max(0, len - start.distanceTo(end)) * 0.45)
  for (let i = 0; i < 13; i++) {
    const t = i / 12
    p.setXYZ(
      i,
      start.x * (1 - t) + end.x * t,
      start.y * (1 - t) + end.y * t - slack * 4 * t * (1 - t),
      start.z * (1 - t) + end.z * t
    )
  }
  p.needsUpdate = true
}
async function loadScenery(renderer) {
  const loader = new GLTFLoader()
  // Embedded textures are blob images. Load through img-src so the game
  // works with the server's same-origin fetch policy, including over HTTP.
  loader.register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager)
    return { name: 'EmbeddedImages' }
  })
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  return Promise.all(
    ['service-bay', 'street-tree'].map(async (name) => {
      const { scene } = await loader.loadAsync('/client/models/' + name + '.glb')
      for (const { material } of scene.children) {
        if (material.map) material.map.anisotropy = anisotropy
        if (material.normalMap) material.normalMap.anisotropy = Math.min(2, anisotropy)
      }
      return scene
    })
  )
}

export async function makeView(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const gl = renderer.getContext(),
    info = gl.getExtension('WEBGL_debug_renderer_info')
  const software =
    !!info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  const hdr = !software && !!gl.getExtension('EXT_color_buffer_float')
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.97
  renderer.shadowMap.enabled = !software
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 0.11, 9000)
  let pipeline
  const resize = () => {
    const pixelBudget = Math.sqrt(3200000 / (innerWidth * innerHeight))
    renderer.setPixelRatio(software ? 0.64 : Math.min(1.5, devicePixelRatio, pixelBudget))
    renderer.setSize(innerWidth, innerHeight, false)
    pipeline?.resize()
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  scene.fog = new T.FogExp2(0xc8d8e1, software ? 0.01 : 0.0046)
  // Tiled density field for high cloud banks. Sampling the sky direction
  // holds them at infinity as the camera moves between city and peaks.
  const pixels = new Uint8Array(128 * 128)
  let seed = 53
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    pixels[i] = seed >>> 24
  }
  const skyNoise = new T.DataTexture(pixels, 128, 128, T.RedFormat)
  skyNoise.wrapS = skyNoise.wrapT = T.RepeatWrapping
  skyNoise.magFilter = skyNoise.minFilter = T.LinearFilter
  skyNoise.needsUpdate = true
  const sunlight = new V(-48, 47, -36)
  const sky = mountainSky(renderer, scene, sunlight, skyNoise, hdr)
  const sun = new T.DirectionalLight(0xffe1b5, 3.05)
  sun.castShadow = !software
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -33, right: 33, bottom: -33, top: 33, near: 0.5, far: 150 })
  sun.shadow.normalBias = 0.022
  sun.shadow.bias = -0.0001
  const sunRight = new V().crossVectors(sun.up, sunlight).normalize()
  const sunUp = new V().crossVectors(sunlight, sunRight).normalize()
  const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x
  const ambient = new T.HemisphereLight(0xcce5ff, 0xd6ac83, 1.32)
  scene.add(sun, sun.target, ambient)
  scene.userData.air = {
    color: scene.fog.color.clone(),
    density: scene.fog.density,
    power: sun.intensity,
  }
  const atmosphereAt = atmosphere(scene, sky, skyNoise, sun, sunlight, ambient, software)
  const [[bay, tree]] = await Promise.all([loadScenery(renderer), preloadCars()])
  const lights = localLights(scene, software)
  const updateEvents = effects(scene),
    updateBadges = badges(scene),
    updateLots = workshops(scene, bay, lights.add),
    land = createLand(scene, software, tree, lights.add),
    actors = new Map(),
    ray = new T.Raycaster(),
    markers = []
  if (hdr) {
    pipeline = postProcessing(renderer, scene, camera)
    pipeline.resize()
  }
  const markerGeo = new T.TorusGeometry(0.35, 0.052, 6, 24),
    markerMat = new T.MeshBasicMaterial({ color: 0xffd26a, depthTest: false })
  const fresh = () => {
    const line = ropeMesh()
    scene.add(line)
    return { line, angle: 0, motion: {} }
  }
  let focus = null,
    angle = 0,
    tilt = 0.235,
    zoom = 8,
    offset = 0,
    carrying = false,
    look = -0.14,
    heading = 0,
    inspection,
    returning = 0
  function actor(p, dt, now, first) {
    if (!actors.has(p.name)) actors.set(p.name, fresh())
    const a = actors.get(p.name),
      s = samplePose(a.motion, p.s, now, 1000 / CFG.send),
      c = (inspection?.name === p.name && inspection.car) || p.car
    a.pose = s
    const part = inspection?.car === c ? inspection.part : null
    const key = JSON.stringify([
      c.parts,
      c.shell,
      c.model,
      c.paint,
      c.mount,
      c.rim,
      c.plate,
      c.stickers,
      c.egg,
      part,
    ])
    if (key !== a.key) {
      if (a.car) {
        a.car.userData.release?.()
        scene.remove(a.car)
      }
      a.car = makeCar(c, part)
      a.grime = grime(a.car)
      a.contact = new T.Mesh(contactPlane, contactMaterial(a.car.userData.wheels.length > 0))
      a.contact.raycast = () => {}
      a.car.add(a.contact)
      a.car.position.copy(s)
      a.key = key
      scene.add(a.car)
    }
    if (!a.doll || p.style !== a.style) {
      if (a.doll) scene.remove(a.doll)
      a.doll = avatar(p.style)
      a.can = null
      a.show = false
      a.style = p.style
      scene.add(a.doll)
    }
    const car = a.car,
      alpha = 1 - Math.exp(-dt * 21)
    a.grime.value = p.s.dirt || 0
    car.position.copy(s)
    car.position.y += car.userData.lift - 0.185 * (p.s.sink || 0)
    car.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ')
    a.angle -= (s.speed * dt) / car.userData.radius
    poseWheels(car, s, a.angle, a.contact)
    if (Math.abs(s.speed) > 0.5 && surface(s.x, s.z) === 'mud')
      for (const dir of [-1, 1])
        land.rut(s.x + 0.87 * dir * Math.cos(s.yaw), s.z - 0.87 * dir * Math.sin(s.yaw))
    if (!a.can) {
      a.can = box(a.doll.userData.grip, 0xeeeeee, 0, 0.03, -0.052, 0.08, 0.235, 0.08)
      box(a.can, 0x151515, 0, 0.57, 0, 0.4, 0.14, 0.42)
    }
    a.can.visible = !!p.hand?.color
    if (a.can.visible) {
      const col = p.hand.color
      if (!mats.has(col)) mats.set(col, new T.MeshStandardMaterial({ color: col }))
      a.can.material = mats.get(col)
    }
    a.doll.visible = !!p.foot
    if (p.foot) {
      if (!a.show) a.doll.position.copy(p.foot)
      const moving = a.doll.position.distanceTo(p.foot) > 0.03
      a.doll.position.lerp(p.foot, alpha)
      const yawDelta = p.foot.yaw - a.doll.rotation.y
      const blend = a.show ? alpha : 1
      a.doll.rotation.y = first
        ? heading
        : a.doll.rotation.y + blend * Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta))
      a.look = first ? look : T.MathUtils.lerp(a.look ?? 0, p.foot.look ?? 0, blend)
      animateDriver(a.doll, a.look, moving, !!p.hand || !!p.rope?.held, first, dt)
    }
    a.show = !!p.foot
    a.line.visible = !!p.rope || !!p.tow
    if (p.tow) drawRope(a.line, vec(p.tow.from), vec(p.tow.to), p.tow.length - 4.24)
    if (p.rope) {
      const start = car.localToWorld((car.userData.hook || car.userData[p.rope.side]).clone())
      const end = p.rope.held ? a.doll.userData.grip.localToWorld(new V()) : vec(p.rope)
      drawRope(a.line, start, end, p.rope.length || 0)
    }
    return p.foot ? a.doll.position : car.position
  }
  function render(players, me, dt) {
    for (const [name, a] of actors)
      if (!players.some((p) => p.name === name)) {
        a.car.userData.release?.()
        scene.remove(a.car, a.doll, a.line)
        a.line.geometry.dispose()
        a.line.material.dispose()
        actors.delete(name)
      }
    const now = performance.now()
    const first = !!me.foot && !inspection
    const previousPosition = camera.position.clone()
    const previousRotation = camera.quaternion.clone()
    if (carrying !== !!me.foot) {
      carrying = !!me.foot
      heading = me.s.yaw
      look = -0.14
      offset = 0
      focus = null
    }
    for (const p of players) actor(p, dt, now, first && p === me)
    const self = actors.get(me.name)
    if (inspection) {
      self.doll.visible = false
      const { part } = inspection
      if (part === 'desk') {
        const lot = lots[me.lot]
        const normal = new V(Math.sin(0.87), 0, Math.cos(0.87))
        focus = new V(lot.x - 3.38, 1.48, lot.z).addScaledVector(normal, -0.25)
        camera.position.copy(focus).addScaledVector(normal, Math.max(0.77, 1.11 / camera.aspect))
      } else {
        const [target, offset] = detailShot(self.car, part)
        focus = self.car.localToWorld(target)
        camera.position.copy(focus).add(offset.applyQuaternion(self.car.quaternion))
        focus.y -= offset.length() * 0.095
      }
      camera.lookAt(focus)
    } else if (first) {
      angle = heading
      // Keep the eye ahead of the collar as the torso bends forward.
      const bend = Math.max(0, -Math.sin(self.doll.userData.waist.rotation.x))
      focus = self.doll.localToWorld(new V(0, 1.64, -0.21 - 0.49 * bend))
      constrainCamera(self.doll.position.clone().setY(focus.y), focus, players)
      camera.position.copy(focus)
      camera.rotation.set(look, heading, 0, 'YXZ')
    } else {
      const target = self.car.position.clone()
      target.y += 1.04
      angle = self.pose.yaw + offset
      if (!focus || focus.distanceTo(target) > 20) focus = target
      focus.lerp(target, 1 - Math.exp(-dt * 15))
      if (!focus) return
      const d = me.foot ? Math.min(zoom, 5.6) : zoom
      // Lift the view in confined spaces so the chase camera stays above the car.
      const vista = T.MathUtils.smoothstep(target.y, 295, 475)
      let pitch = Math.max(0.03, tilt - 0.45 * (self.pose.pitch || 0) - 0.107 * vista)
      for (const { lot } of players) {
        const dx = Math.abs(focus.x - lots[lot].x),
          dz = Math.abs(focus.z - lots[lot].z)
        const fade = 1 - T.MathUtils.smoothstep(Math.max(dx - 6, dz - 5), 0, 3)
        pitch = Math.max(pitch, tilt + (0.55 - tilt) * fade)
      }
      camera.position
        .set(
          Math.sin(angle) * Math.cos(pitch) * d,
          Math.sin(pitch) * d,
          Math.cos(angle) * Math.cos(pitch) * d
        )
        .add(focus)
      camera.position.y = Math.max(camera.position.y, height(camera.position.x, camera.position.z) + 0.6)
      constrainCamera(focus, camera.position, players)
      // When reversing against a wall, look down from above the chassis.
      const shortfall = (me.foot ? 1.6 : 3.8) - camera.position.distanceTo(focus)
      if (shortfall > 0) {
        camera.position.y += shortfall * 0.84
        constrainCamera(focus, camera.position, players)
      }
      camera.lookAt(focus)
    }
    const blend = inspection || returning > 0 ? 1 - Math.exp(-dt * 8) : 1
    returning = Math.max(0, returning - dt)
    if (blend < 1) {
      camera.position.lerp(previousPosition, 1 - blend)
      camera.quaternion.slerp(previousRotation, 1 - blend)
    }
    const fov = T.MathUtils.lerp(camera.fov, first ? 76 : 54, blend)
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    updateBadges(players, me, camera, actors)
    updateEvents(me, players, actors, camera, dt)
    mark(me)
    draw(focus, players, me, dt)
  }
  const viewFrustum = new T.Frustum()
  const clipMatrix = new T.Matrix4()
  function draw(focus, players, me, dt) {
    atmosphereAt(camera, me, me?.sunTime ?? (Date.now() / 1000) % 10800)
    sunRight.crossVectors(sun.up, sunlight).normalize()
    sunUp.crossVectors(sunlight, sunRight).normalize()
    sun.target.position.copy(focus)
    // Keep the sun's projection on whole shadow texels as the camera moves.
    for (const axis of [sunRight, sunUp]) {
      const d = focus.dot(axis)
      sun.target.position.addScaledVector(axis, Math.round(d / texel) * texel - d)
    }
    sun.position.copy(sun.target.position).add(sunlight)
    camera.updateMatrixWorld()
    viewFrustum.setFromProjectionMatrix(
      clipMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    )
    if (sun.castShadow) {
      sun.target.updateMatrixWorld()
      sun.updateMatrixWorld()
      sun.shadow.updateMatrices(sun)
    }
    const shadow = sun.castShadow ? sun.shadow.getFrustum() : null
    if (me) updateLots(players, me, viewFrustum, shadow)
    lights.update(focus.x, focus.z)
    land.update(
      focus.x,
      focus.z,
      outdoorView(viewFrustum, camera.position, players),
      shadow,
      camera.position
    )
    if (pipeline) pipeline.draw(dt)
    else renderer.render(scene, camera)
  }
  function mark(me) {
    const list = me.rope?.held ? anchors(me.foot.x, me.foot.z, CFG.range) : []
    while (markers.length < list.length) {
      const m = new T.Mesh(markerGeo, markerMat)
      scene.add(m)
      markers.push(m)
    }
    markers.forEach((m, i) => {
      m.visible = !!list[i]
      if (m.visible) {
        m.position.copy(list[i])
        m.quaternion.copy(camera.quaternion)
        m.userData.anchor = list[i]
      }
    })
  }
  function pick(x, y, p) {
    ray.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, camera)
    const a = actors.get(p.name)
    if (!a) return
    const car = a.car
    if (p.rope?.held) {
      const match = markers.find((m) => m.visible && ray.ray.distanceToPoint(m.position) < 0.86)
      if (match) return { type: 'attach', x: match.position.x, z: match.position.z }
    }
    if (!p.hand && car.userData.winch) {
      const hook = car.localToWorld(car.userData.hook.clone())
      if (ray.ray.distanceToPoint(hook) < 0.54 || ray.intersectObject(car.userData.winch).length)
        return { type: 'hook' }
    }
    if (p.hand?.color && ray.intersectObject(car).length) return { type: 'car' }
  }
  return {
    broken: (ids) => land.breakPlanks?.(ids),
    draw,
    render,
    pick,
    actors,
    scene,
    camera,
    renderer,
    software,
    get look() {
      return look
    },
    get angle() {
      return carrying ? heading : angle
    },
    orbit(dx, dy) {
      if (carrying) {
        heading -= dx * 0.0035
        look = T.MathUtils.clamp(look - dy * 0.0035, -1.42, 1.42)
        return
      }
      offset -= dx * 0.006
      tilt = T.MathUtils.clamp(tilt + dy * 0.004, 0.02, 1.24)
    },
    zoom(n) {
      zoom = T.MathUtils.clamp(zoom + n * 0.007, 3, 14)
    },
    reset() {
      look = 0
      heading = angle
      offset = 0
      tilt = 0.235
      zoom = 8
    },
    inspect(name, part, car) {
      if (!name && inspection) returning = 0.75
      inspection = name ? { name, part, car } : null
    },
  }
}
