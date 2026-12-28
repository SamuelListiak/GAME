import { avatar, animateDriver } from './driver.js'
import { samplePose } from './motion.js'
import { constrainCamera } from './camera.js'
import { effects } from './events.js'
import { badges } from './badges.js'
import { workshops } from './workshop.js'
import * as T from 'three'
import { createLand } from './land.js'
import { makeCar, preloadCars, previewWinch, poseWheels } from './vehicle.js'
import { height, surface, anchors, lots } from '../shared/world.js'
import { CFG } from '../shared/config.js'
const V = T.Vector3,
  vec = ({ x, y, z }) => new V(x, y, z),
  cube = new T.BoxGeometry(),
  mats = new Map()
function box(g, color, x, y, z, w, h, d) {
  if (!mats.has(color)) mats.set(color, new T.MeshStandardMaterial({ color }))
  const b = new T.Mesh(cube, mats.get(color))
  b.position.set(x, y, z)
  b.scale.set(w, h, d)
  b.castShadow = b.receiveShadow = true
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
export async function makeView(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const gl = renderer.getContext(),
    info = gl.getExtension('WEBGL_debug_renderer_info')
  const software =
    !!info && /swiftshader|llvmpipe|software/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  renderer.shadowMap.enabled = !software
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 0.08, 740)
  const resize = () => {
    renderer.setPixelRatio(software ? 0.64 : Math.min(1.5, devicePixelRatio))
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  resize()
  window.addEventListener('resize', resize)
  scene.background = new T.Color(0xc9dce6)
  scene.fog = new T.FogExp2(0xc6d8e4, software ? 0.01 : 0.0049)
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
  const sky = new T.Mesh(
    new T.SphereGeometry(640, 36, 24),
    new T.ShaderMaterial({
      uniforms: { density: { value: skyNoise } },
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        'varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 v; uniform sampler2D density;
 void main(){vec3 n=normalize(v);float y=smoothstep(-.04,.55,n.y);
 vec3 c=mix(vec3(.64,.77,.84),vec3(.11,.35,.64),pow(y,.63));
 vec2 uv=n.xz/max(.04,n.y)*.018;
 float cloud=texture2D(density,uv).r*.52+texture2D(density,uv*2.7).r*.29+texture2D(density,uv*6.2).r*.13+texture2D(density,uv*13.).r*.06;
 c=mix(c,vec3(.99,.901,.789),smoothstep(.48,.82,cloud)*smoothstep(.01,.26,n.y)*.63);
 c+=vec3(.158,.065,.016)*(1.-smoothstep(.0,.21,n.y));
 float sun=max(dot(n,normalize(vec3(-.6,.43,-.66))),0.);
 gl_FragColor=vec4(c+vec3(1.,.72,.35)*(pow(sun,12.)*.36+pow(sun,900.)*2.),1.);
 #include <colorspace_fragment>
 }`,
    })
  )
  scene.add(sky)
  const sun = new T.DirectionalLight(0xffe6bf, 2.38)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -33, right: 33, bottom: -33, top: 33, near: 0.5, far: 150 })
  sun.shadow.normalBias = 0.035
  sun.shadow.bias = -0.0002
  scene.add(sun, sun.target, new T.HemisphereLight(0xe4f1ff, 0xd1b995, 1.66))
  const updateEvents = effects(scene),
    updateBadges = badges(scene),
    updateLots = workshops(scene),
    land = createLand(scene, software),
    actors = new Map(),
    ray = new T.Raycaster(),
    markers = []
  await preloadCars()
  const markerGeo = new T.TorusGeometry(0.35, 0.052, 6, 24),
    markerMat = new T.MeshBasicMaterial({ color: 0xffd26a, depthTest: false })
  // Contact darkening also grounds cars when software WebGL disables shadow maps.
  const contactPlane = new T.PlaneGeometry(3.2, 5.5).rotateX(-Math.PI / 2)
  const contactMaterial = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader:
      'varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 coord;void main(){vec2 v=abs(coord*2.-1.);float d=smoothstep(.33,1.,v.x)*.9;gl_FragColor=vec4(.04,.02,.01,.46*(1.-d)*(1.-smoothstep(.4,1.,v.y))*(1.-smoothstep(.76,1.,v.x)));}',
  })
  const fresh = () => {
    const line = ropeMesh()
    scene.add(line)
    return { line, angle: 0, motion: {} }
  }
  let focus = null,
    angle = 0,
    tilt = 0.34,
    zoom = 8,
    offset = 0,
    carrying = false,
    look = -0.14,
    heading = 0,
    ghost
  function actor(p, dt, now, first) {
    if (!actors.has(p.name)) actors.set(p.name, fresh())
    const a = actors.get(p.name),
      s = samplePose(a.motion, p.s, now, 1000 / CFG.send),
      c = p.car
    a.pose = s
    const key = JSON.stringify([c.parts, c.model, c.paint, c.mount, c.stickers, c.egg])
    if (key !== a.key) {
      if (a.car) scene.remove(a.car)
      a.car = makeCar(c)
      const shadow = new T.Mesh(contactPlane, contactMaterial)
      shadow.position.y = 0.075 - a.car.userData.lift
      a.car.add(shadow)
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
    car.position.copy(s)
    car.position.y += car.userData.lift
    car.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ')
    a.angle -= (s.speed * dt) / car.userData.radius
    poseWheels(car, s, a.angle)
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
        scene.remove(a.car, a.doll, a.line)
        a.line.geometry.dispose()
        a.line.material.dispose()
        actors.delete(name)
      }
    const now = performance.now(),
      book = document.querySelector('dialog.book[open]')
    const first = !!me.foot && !book && !ghost?.parent
    if (carrying !== !!me.foot) {
      carrying = !!me.foot
      heading = me.s.yaw
      look = -0.14
      offset = 0
      focus = null
    }
    for (const p of players) actor(p, dt, now, first && p === me)
    const self = actors.get(me.name)
    if (first) {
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
      if (book) {
        target.x += 2
        angle = me.s.yaw - 0.5
      }
      if (!focus || focus.distanceTo(target) > 20) focus = target
      focus.lerp(target, 1 - Math.exp(-dt * 15))
      if (!focus) return
      if (ghost?.parent) {
        const pivot = ghost.parent
        focus.copy(pivot.position)
        focus.y += 0.9
        angle = me.s.yaw + (ghost.position.z < 0 ? 2.54 : -0.61)
      }
      const d = me.foot ? Math.min(zoom, 5.6) : zoom
      // Lift the view in confined spaces so the chase camera stays above the car.
      let pitch = tilt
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
    const fov = first ? 76 : 54
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    updateLots(players, me)
    updateBadges(players, me, camera, actors)
    updateEvents(me, players, actors, camera, dt)
    mark(me)
    draw(focus)
  }
  function draw(focus) {
    sky.position.copy(focus)
    sun.target.position.copy(focus)
    sun.position.copy(focus).add(new V(-44, 60, -32))
    land.update(focus.x, focus.z)
    renderer.render(scene, camera)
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
      tilt = 0.34
      zoom = 8
    },
    preview(name, side) {
      ghost?.removeFromParent()
      ghost = side ? previewWinch(actors.get(name).car, side) : null
    },
  }
}
