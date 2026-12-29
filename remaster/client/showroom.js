import * as T from 'three'
import { CFG } from '../shared/config.js'
import { starter, series, families, slots } from '../shared/bodywork.js'
import { bodyStudio, standardParts } from './body-studio.js'
import { tuningStudio } from './tuning-studio.js'
import { displayAwards } from './badges.js'
import { makeCar, previewWinch, contactPlane, contactMaterial } from './vehicle.js'

// Reuse the game's GL context and shared, decoded meshes. No second render loop.
export function showroom(renderer, environment) {
  const stage = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.05, 60)
  stage.environment = environment
  stage.environmentIntensity = 0.35
  stage.background = new T.Color(0x162632)
  stage.fog = new T.Fog(0x162632, 8, 15)
  const light = (color, power, x, y, z) => {
    const l = new T.DirectionalLight(color, power)
    l.position.set(x, y, z)
    stage.add(l)
  }
  stage.add(new T.HemisphereLight(0xfff9ef, 0x8495b1, 1.8))
  light(0xffe6c6, 2.4, -5, 7, 3)
  light(0xbce7ff, 3.8, 3, 4, -4)
  light(0xfff6dd, 1, 6, 2, 4)
  const disc = (geo, color, y) => {
    const o = new T.Mesh(geo, new T.MeshBasicMaterial({ color }))
    o.rotation.x = -Math.PI / 2
    o.position.y = y
    stage.add(o)
  }
  disc(new T.CircleGeometry(27, 90), 0x1b2b35, -0.025)
  disc(new T.CircleGeometry(3.55, 120), 0x354752, -0.019)
  disc(new T.RingGeometry(3.48, 3.5, 120), 0xf5b54d, -0.015)
  disc(new T.RingGeometry(3.62, 3.63, 120), 0x647a81, -0.014)
  const shadow = new T.Mesh(contactPlane, contactMaterial(true))
  shadow.position.y = -0.068
  stage.add(shadow)
  const primer = new T.MeshStandardMaterial({
    color: 0x555f66,
    metalness: 0.18,
    roughness: 0.7,
    side: T.DoubleSide,
  })
  const root = document.createElement('dialog')
  root.id = 'showroom'
  document.body.append(root)
  let car, awards, dirty, drag, pad, editor, hinge, shellGroup, frameGroup
  // Yaw, elevation, focal height, longitudinal focus, distance, lateral
  // focus, hood hinge angle, body lift and optional chassis lift.
  const poses = {
    whole: [2.36, 0.27, 0.87, 0, 1],
    front: [2.86, 0.18, 0.82, -1.47, 0.74],
    rear: [0.13, 0.14, 0.88, 1.56, 0.73],
    bonnet: [2.54, 0.59, 1.05, -1, 0.81],
    wings: [2, 0.23, 0.8, -0.4, 0.94],
    doors: [1.49, 0.18, 0.94, 0, 0.91],
    cabin: [1.05, 0.46, 1.33, 0.25, 0.93],
    engine: [2.78, 0.78, 0.999, -1.34, 0.436, 0, 1.16],
    hood: [3.03, 0.81, 0.98, -1.59, 0.429, 0, 1.24],
    wheels: [1.37, 0.102, 0.492, -1.37, 0.31, 0.89],
    suspension: [2.44, 0.32, 0.54, -1.29, 0.5, 0.475, 0, 1.37],
    body: [1.14, 0.42, 0.539, 0, 0.769, 0, 0, 1.57],
    awd: [1.97, 0.49, 0.39, 0, 0.76, 0, 0, 2.38, 2.38],
    tank: [0.45, 0.49, 0.665, 1.295, 0.52, 0, 0, 1.55],
    lights: [2.73, 0.19, 0.834, -1.797, 0.564],
    glass: [2.28, 0.302, 1.38, 0.029, 0.776],
    tow: [0.46, 0.207, 0.599, 1.783, 0.579],
    plate: [0.043, 0.08, 0.829, 1.959, 0.404],
  }
  for (const pose of Object.values(poses)) while (pose.length < 9) pose.push(0)
  let current, target
  function release() {
    awards?.release()
    awards = null
    car?.userData.release?.()
    car?.removeFromParent()
    car = hinge = shellGroup = frameGroup = null
  }
  root.addEventListener('close', () => {
    if (!root.open) {
      release()
      editor = null
    }
  })
  function show(config, pose, missing = [], winch) {
    release()
    car = makeCar(config)
    if (winch) previewWinch(car, winch)
    car.position.y = car.userData.lift
    for (const slot of missing)
      car.getObjectByName(slot)?.traverse((o) => {
        if (o.isMesh && o.name === 'paint') o.material = primer
      })
    awards = displayAwards(car, config.stickers)
    if (root.classList.contains('tuneStudio')) {
      // The 4×4 view also lifts the frame to reveal both differentials.
      // Suspension, drivetrain and wheels stay on their mounts.
      shellGroup = new T.Group()
      frameGroup = new T.Group()
      for (const o of [...car.children]) {
        if (
          slots.includes(o.name) ||
          ['glass', 'lights'].includes(o.name) ||
          o.isMesh ||
          o === car.userData.winch
        )
          shellGroup.add(o)
        else if (['frame', 'body', 'engine', 'hood', 'tank', 'tow'].includes(o.name)) frameGroup.add(o)
      }
      car.add(shellGroup, frameGroup)
      const bonnet = shellGroup.getObjectByName('bonnet')
      if (bonnet) {
        hinge = new T.Group()
        hinge.position.set(0, 1.163, -0.78)
        bonnet.position.copy(hinge.position).negate()
        hinge.add(bonnet)
        shellGroup.add(hinge)
      }
    }
    stage.add(car)
    if (pose) {
      const yaw = current?.[0] ?? 0
      target = [...poses[pose]]
      target[0] += 2 * Math.PI * Math.round((yaw - target[0]) / (2 * Math.PI))
    }
    dirty = true
  }
  function start(animate = false) {
    pad = root.querySelector('.turntable')
    current = [...(animate ? poses.whole : target)]
    drag = null
    pad.onpointerdown = (e) => {
      drag = e.pointerId
      pad.setPointerCapture(drag)
    }
    pad.onpointermove = (e) => {
      if (drag !== e.pointerId) return
      target[0] -= e.movementX * 0.01
      target[1] = T.MathUtils.clamp(target[1] + e.movementY * 0.006, 0.035, 1.35)
    }
    pad.onlostpointercapture = () => (drag = null)
    pad.onwheel = (e) => {
      e.preventDefault()
      target[4] = T.MathUtils.clamp(target[4] * Math.exp(e.deltaY * 0.001), 0.225, 1.45)
    }
    root.onkeydown = (e) => {
      if (['SELECT', 'INPUT'].includes(e.target.tagName)) return
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        target[0] += e.key === 'ArrowRight' ? 0.24 : -0.24
        e.preventDefault()
      }
    }
    root.showModal()
  }
  function open(onPick) {
    let selected
    root.className = ''
    root.innerHTML = `<div class="studioTop"><div><small>PRVÉ AUTO　 /　 ŠTARTOVACÍ NÁVRH</small><h2></h2>
      <p>Univerzálny rám · ukážka hotového hatchbacku</p></div><button class="leave">← Späť</button></div>
      <div class="turntable" aria-label="Otáčanie auta"></div>
      <div class="studioBottom"><small>↔　Ťahaj myšou alebo použi šípky</small><div class="choices">
      ${CFG.starters.map((i) => `<button data-car="${i}"><i style="background:${CFG.paint[i]}"></i>${families[starter(i) - 1]}</button>`).join('')}</div>
      <p>Dostaneš rám a ${CFG.cash} $. V dielni si vyberieš všetkých šesť dielov karosérie aj techniku.</p>
      <button class="primary">Vybrať rám zdarma　→</button></div>`
    const choices = root.querySelectorAll('[data-car]')
    function select(model) {
      selected = model
      choices.forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.car === model)))
      root.querySelector('h2').textContent = families[starter(model) - 1]
      show(
        { model, shell: series(starter(model)), paint: CFG.paint[model], parts: standardParts },
        'whole'
      )
    }
    choices.forEach((b) => (b.onclick = () => select(+b.dataset.car)))
    root.querySelector('.leave').onclick = () => root.close()
    root.querySelector('.primary').onclick = () => {
      root.close()
      onPick(selected)
    }
    select(CFG.starters[0])
    start()
  }
  function configure(profile, send) {
    bodyStudio(root, profile, send, show)
    start()
  }
  function tune(state, send) {
    editor = tuningStudio(root, state, send, show)
    start(true)
  }
  function draw(dt) {
    const w = innerWidth,
      h = innerHeight
    const ease = 1 - Math.exp(-dt * 12)
    for (let i = 0; i < target.length; i++) {
      const delta = target[i] - current[i]
      if (delta === 0) continue
      current[i] = Math.abs(delta) < 0.00015 ? target[i] : current[i] + ease * delta
      dirty = true
    }
    if (!dirty && camera.userData.size === w + 'x' + h) return
    dirty = false
    camera.userData.size = w + 'x' + h
    const bounds = pad.getBoundingClientRect()
    const [angle, tilt, y, z, zoom, x, hoodAngle, lift, frameLift] = current
    if (hinge) hinge.rotation.x = hoodAngle
    if (shellGroup) shellGroup.position.y = lift
    if (frameGroup) frameGroup.position.y = frameLift
    const distance =
      Math.max(6.6, (5.25 * h) / Math.max(1, bounds.height), (9.35 * h) / Math.max(1, bounds.width)) *
      zoom
    stage.fog.near = distance + 2
    stage.fog.far = distance + 9
    camera.setViewOffset(
      w,
      h,
      (w - bounds.width) * 0.5 - bounds.left,
      (h - bounds.height) * 0.5 - bounds.top,
      w,
      h
    )
    camera.position.set(
      x + Math.sin(angle) * Math.cos(tilt) * distance,
      y + Math.sin(tilt) * distance,
      z + Math.cos(angle) * Math.cos(tilt) * distance
    )
    camera.lookAt(x, y, z)
    renderer.render(stage, camera)
  }
  return {
    open,
    configure,
    tune,
    refresh(message) {
      if (root.open) editor?.refresh(message)
    },
    draw,
    get active() {
      return root.open
    },
    close: () => root.close(),
  }
}
