import { upgrades, tirePrices } from './tuning.js'
import { settings, preferences, presets, guide } from './settings.js'
import { receive, interpolate } from './interpolation.js'
import * as T from '/three.js'
import {
  localWeather,
  vehicle,
  mountain,
  weather,
  clamp,
  sin,
  cos,
  hypot,
  abs,
  max,
  min,
  routes,
  tireNames,
} from './sim.js'
import { closestDrop, dist, supply, inventory, itemNames, parts } from './session.js'
import { landscape, V, box, mat } from './world.js'
import { car, camp, equipment } from './models.js'
import { particles, cameraRig, audio } from './effects.js'
import { $, notify, instruments, modal } from './ui.js'

import { build, session, reconnect } from './lobby.js'
import { equip, complete } from './progress.js'
$('hud').hidden = false
const save = () => localStorage.setItem('hreben1', JSON.stringify(build))
const route = mountain(session.map, [build]),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(55, 1, 0.05, 525)
scene.add(camera)
const renderer = new T.WebGLRenderer({
  canvas: $('view'),
  antialias: true,
  powerPreference: 'high-performance',
})
const quality = { ...presets[settings.preset] }
let resolution = min(devicePixelRatio, quality.scale),
  slowFrames = 0
renderer.shadowMap.enabled = !!quality.shadow
renderer.shadowMap.type = T.PCFSoftShadowMap

function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(resolution)
  renderer.setSize(innerWidth, innerHeight, false)
}
onresize = resize
resize()
const world = landscape(scene, route, quality),
  supplies = camp(scene, route, world)
const rig = cameraRig(camera, $('view'), route),
  effects = particles(scene, quality),
  sound = audio()
let ready = false,
  warming = false,
  paused = false,
  finished = false,
  me,
  own,
  id,
  net,
  time = 0,
  keys = {},
  p = vehicle(),
  view = vehicle(),
  hud,
  seat,
  air = weather(0, 0),
  lastFrame = performance.now(),
  arrival = 0
let drops = [],
  footYaw = 0,
  footPitch = 0,
  transition = 0
const groundItems = new Map()
const fromPos = new V(),
  fromRot = new T.Quaternion(),
  cars = new Map(),
  models = new Map(),
  people = new Map(),
  room = new URLSearchParams(location.search).get('room') || ''
const send = (data) => {
  if (net?.readyState === 1) net.send(JSON.stringify(data))
}
function input() {
  keys.assist = settings.assist
  send({ type: 'input', keys, paused, yaw: footYaw, lever: view.leverHeld })
}
function disengage() {
  keys = {}
  hud?.end(false)
  input()
}
function pause() {
  paused = true
  if (document.pointerLockElement) document.exitPointerLock()
  disengage()
  sound.update(p, air, true)
}
function lock() {
  if (!me || paused || finished || document.pointerLockElement) return
  try {
    $('view')
      .requestPointerLock()
      ?.catch(() => notify('Click the trail to capture the mouse'))
  } catch {
    notify('Pointer lock unavailable')
  }
}
function resume() {
  paused = false
  $('dialog').close()
  lastFrame = performance.now()
  frames = total = 0
  disengage()
  lock()
}
function setupHud() {
  $('positions').replaceChildren()
  hud = instruments(view, { ...p.build, level: build.level }, route, (gear) =>
    send({ type: 'shift', gear })
  )
}
function rope() {
  const line = new T.Line(
    new T.BufferGeometry().setFromPoints([new V(), new V(), new V()]),
    new T.LineBasicMaterial({ color: 0xf9aa35 })
  )
  line.frustumCulled = false
  line.visible = false
  scene.add(line)
  return line
}
function snapshot(data) {
  const u = data.players.find((q) => q.id === id)
  if (!u || finished) return
  time = data.time
  arrival = performance.now()
  Object.assign(route.profile, data.profile)
  world.field.climate(time + data.seed, weather(time, 0, route.map), 0, data)
  for (const i of data.broken) world.field.broken.add(i)
  world.field.applyTracks(data.tracks, world.stamp)
  cars.clear()
  for (const q of data.cars) {
    cars.set(q.id, q)
    const prior = models.get(q.id)
    if (prior && prior.version !== q.version) {
      prior.model.dispose()
      scene.remove(prior.line)
      prior.line.geometry.dispose()
      prior.line.material.dispose()
      models.delete(q.id)
    }
    if (!models.has(q.id)) {
      const model = car(scene, q.build.suv, q.id !== id, q.build.rubber, q.build.style)
      models.set(q.id, { model, version: q.version, pose: { ...q }, display: { ...q }, line: rope() })
    }
    receive(models.get(q.id), q, time)
  }
  const activeModel = models.get(u.seat || id).model
  for (const [key, o] of models) {
    if (o.model !== activeModel && o.model.lights.length) o.model.transferLights(activeModel)
    if (!cars.has(key)) {
      o.model.dispose()
      scene.remove(o.line)
      o.line.geometry.dispose()
      o.line.material.dispose()
      models.delete(key)
    }
  }
  own = cars.get(id)
  p = cars.get(u.seat) || own
  if (!me || seat !== u.seat) {
    if (me) {
      transition = 0.34
      fromPos.copy(camera.position)
      fromRot.copy(camera.quaternion)
    }
    footYaw = u.yaw
    footPitch = 0
    seat = u.seat
    keys = {}
    view.leverHeld = false
    setupHud()
  }
  me = u
  drops = data.drops
  for (const pool of groundItems.values()) for (const item of pool) item.visible = false
  for (const drop of drops) {
    if (dist(seat ? p : me, drop) > 55) continue
    const index = inventory.indexOf(drop.key)
    if (!groundItems.has(index)) groundItems.set(index, [])
    const pool = groundItems.get(index)
    let item = pool.find((o) => !o.visible)
    if (!item) {
      item = equipment(scene, index)
      pool.push(item)
    }
    item.visible = true
    item.position.set(
      drop.x,
      route.height(drop.x, drop.s) + [0.175, 0.23, 0.12, 0.05, 0.04, 0.14][index],
      -drop.s
    )
  }
  for (const [i, o] of supplies.entries()) o.visible = !me.used.includes(i)
  for (const user of data.players) {
    if (user.id === id) continue
    if (!people.has(user.id)) {
      const g = new T.Group()
      scene.add(g)
      box(g, mat(0xce7926), 0, 1.09, 0, 0.49, 0.79, 0.29)
      box(g, mat(0x382f25), 0, 1.66, 0, 0.29, 0.34, 0.28)
      for (const side of [-1, 1]) box(g, mat(0x293644), side * 0.14, 0.38, 0, 0.19, 0.76, 0.22)
      people.set(user.id, { g })
    }
    const o = people.get(user.id)
    o.user = user
  }
  for (const [key, o] of people)
    if (!cars.has(key)) {
      scene.remove(o.g)
      people.delete(key)
    }
  session.host = data.host
  const label =
    (session.host === id ? 'Host' : 'Online') +
    ' · ' +
    data.online +
    '/' +
    session.limit +
    ' · ' +
    session.code
  if ($('players').textContent !== label) $('players').textContent = label
  if (!warming) {
    warming = true
    renderer.compileAsync(scene, camera).then(() => {
      ready = true
      lastFrame = performance.now()
    })
  }
  if (own.result) result()
}
function accept(data) {
  id = data.id
  session.host = data.host
  world.field.applyTracks(data.tracks, world.stamp)
  input()
}
function connect(socket) {
  net = socket
  socket.onopen = () => send({ type: 'resume', token: session.token })
  socket.onmessage = (e) => {
    const data = JSON.parse(e.data)
    if (data.restarted) {
      finished = false
      const old = models.get(id)
      if (old) {
        old.model.dispose()
        scene.remove(old.line)
        old.line.geometry.dispose()
        old.line.material.dispose()
        models.delete(id)
      }
      me = null
      paused = false
      $('dialog').close()
      disengage()
      return
    }
    if (data.error) {
      socket.onclose = null
      finished = true
      pause()
      modal('Session ended', 'Disconnected', '<p>Return to the menu to join a new expedition.</p>', [
        ['Main menu', quit, true],
      ])
      return
    }
    if (data.replay) return world.field.applyTracks(data.replay, world.stamp)
    if (data.id) accept(data)
    else if (data.notice) notify(data.notice)
    else snapshot(data)
  }
  socket.onclose = () => {
    if (finished) return
    disengage()
    $('players').textContent = 'Reconnecting…'
    setTimeout(() => connect(reconnect()), 900)
  }
}
function leave() {
  net.onclose = null
  send({ type: 'leave' })
  net.close()
}
function resetRun() {
  send({ type: 'restart', build })
}
function quit() {
  leave()
  location.assign('/')
}
addEventListener('pagehide', leave)
connect(session.socket)
accept(session)
setInterval(input, 120)
const credits = () => build.credits + ' cr'
function tireChoices(reward) {
  return tireNames
    .map((name, i) => {
      const price = tirePrices[i],
        owned = build.sets.includes(i)
      if (reward && owned) return null
      return [
        name +
          '<strong>' +
          (i === build.rubber
            ? 'Fitted'
            : reward
              ? ['', 'Rock and gravel', 'Deep mud', 'Snow and ice'][i]
              : owned
                ? 'Fit'
                : price + ' cr') +
          '</strong>',
        i === build.rubber || (!reward && !owned && price > build.credits)
          ? null
          : () => {
              if (reward) advance(i)
              else {
                equip(build, i)
                if (!owned) build.credits -= price
                save()
                resetRun()
              }
            },
      ]
    })
    .filter(Boolean)
}
function shop() {
  modal('Workshop', credits(), '<p>Purchases are saved and your vehicle returns to camp.</p>', [
    ...tireChoices(false),
    ...upgrades.map(([key, title, desc, cost, limit]) => [
      title + '<strong>' + (build[key] >= limit ? 'MAX' : cost + ' cr') + '</strong>',
      build[key] < limit && build.credits >= cost
        ? () => {
            build.credits -= cost
            build[key]++
            if (key === 'suv') build.damage = { tires: build.damage?.tires }
            save()
            resetRun()
          }
        : null,
    ]),
    ['Back', menu],
  ])
}
function menu() {
  if (!me || finished) return
  pause()
  const atCamp = hypot(own.x, own.s) < 10 && me.seat === id
  modal(
    'Paused',
    'Ridgeline • ' + credits(),
    '<p>' + routes[route.map] + ' · ' + 'Invite code ' + session.code + '</p>',
    [
      ['Resume <span>Esc</span>', resume, true],
      ['Diagnostics & cargo', statusPanel],
      [
        'Settings',
        () =>
          preferences(menu, () => {
            Object.assign(quality, presets[settings.preset])
            renderer.shadowMap.enabled = !!quality.shadow
            resolution = min(devicePixelRatio, quality.scale)
            slowFrames = 0
            world.shadows()
            resize()
          }),
      ],
      ['Workshop ' + (atCamp ? '' : '· at camp only'), atCamp ? shop : null],
      ['Controls', controls],
      ['Restart expedition', restart],
      ['Quit to Menu', quit],
    ]
  )
}
function restart() {
  pause()
  modal(
    'Return to camp',
    'Restart expedition',
    '<p>This clears the current distance and cargo. Your credits and upgrades stay with you.</p>',
    [
      ['Restart', () => resetRun(), true],
      ['Back', menu],
    ]
  )
}
function controls() {
  if (finished || !me) return
  pause()
  guide(resume, 'Resume')
}
const stats = (q) => [
  ...Object.entries(parts).map(([k, name]) => [name, q[k], k]),
  ...q.tires.map((v, i) => [['Front left', 'Front right', 'Rear left', 'Rear right'][i], v, i]),
]
function nearby() {
  if (me.seat) return cars.get(me.seat)
  return [...cars.values()]
    .filter((q) => dist(me, q) < 3.25)
    .sort((a, b) => dist(me, a) - dist(me, b))[0]
}
function statusPanel() {
  if (!me || finished) return
  const q = nearby()
  if (!q) {
    notify(me.carry ? itemNames[me.carry] : 'Move closer to a vehicle')
    return
  }
  pause()
  const cargo = inventory.filter((k) => q[k])
  modal(
    'Diagnostics',
    q.id === id ? 'My vehicle' : 'Vehicle ' + q.id,
    '<p>' +
      tireNames[q.build.rubber] +
      ' · ' +
      Math.round(q.fuel) +
      ' % fuel</p>' +
      stats(q)
        .map(
          ([name, value]) =>
            '<div class="row between">' + name + '<strong>' + Math.round(value) + ' %</strong></div>'
        )
        .join('') +
      '<p>Equipment · ' +
      (cargo.map((k) => itemNames[k]).join(', ') || 'none') +
      '</p>',
    [
      ...(!me.seat && !me.carry
        ? cargo.map((key) => [
            'Take · ' + itemNames[key],
            () => {
              resume()
              send({ type: 'take', key })
            },
          ])
        : []),
      ['Back', resume, true],
    ]
  )
}
function advance(compound = build.rubber) {
  complete(build, own, compound)
  save()
  leave()
  location.assign('/?room=' + encodeURIComponent(room))
}
function result() {
  finished = true
  pause()
  if (own.result !== 'win') {
    modal(own.result, 'Expedition failed', '<p>Distance ' + Math.floor(own.travel) + ' m.</p>', [
      ['Return to camp', () => resetRun(), true],
    ])
    return
  }
  const rewards = upgrades
    .filter(([key, , , cost, limit]) => build[key] < limit && cost <= 350)
    .map(([key, title, desc]) => [
      title + '<strong>' + desc + '</strong>',
      () => {
        build[key]++
        advance()
      },
    ])
  const fixes = stats(own)
    .filter(([, v]) => v < 99.99)
    .map(([name, v, k]) => [
      'Repair · ' + name + '<strong>' + Math.floor(v) + ' %</strong>',
      () => {
        if (typeof k === 'number') own.tires[k] = 100
        else own[k] = 100
        advance()
      },
    ])
  const options = [...tireChoices(true), ...rewards, ...fixes]
  modal(
    'Summit reached',
    '+260 cr • ' + routes[route.map],
    '<p>Choose a reward or repair before ' + routes[(route.map + 1) % 6] + '.</p>',
    options.length ? options : [['Continue', () => advance(), true]]
  )
}
function hint() {
  if (me.seat) {
    if (p.stalled) return ['E', 'Restart engine']
    if (p.hook) return ['B', 'Detach line']
    if (
      !route.caution(p.s) &&
      (p.strap || p.build.winch) &&
      [...cars.values()].some(
        (q) => q !== p && q.help && !q.hook && dist(p, q) < 21 && !route.caution(q.s)
      )
    )
      return ['B', 'Tow vehicle calling for help']
    if (abs(p.speed) < 0.5 && p.s < 8) return ['R', 'Exit · collect equipment']
    return null
  }
  const near = nearby()
  if (me.carry)
    return near
      ? ['G', 'Stow · E to use · ' + itemNames[me.carry]]
      : ['X', 'Drop · ' + itemNames[me.carry]]
  const drop = closestDrop(me, drops)
  if (drop) return ['E', 'Pick up · ' + itemNames[drop.key]]
  let closest = 2.45,
    found
  supplies.forEach((o, i) => {
    const d = dist(me, supply(i))
    if (o.visible && d < closest) {
      found = itemNames[inventory[i]]
      closest = d
    }
  })
  if (found) return ['E', 'Take · ' + found]
  if (near) return near.driver ? ['I', 'Occupied · service'] : ['R', 'Enter · I for cargo']
  return null
}
function command(key) {
  if (key === 'Escape') {
    if (!finished) {
      if (paused) resume()
      else menu()
    }
    return
  }
  if (!me || paused) return
  if (key === 'KeyV' && seat) {
    hud.begin()
    input()
    return
  }
  const type = {
    KeyX: 'drop',
    KeyR: 'seat',
    KeyE: 'use',
    KeyG: 'stow',
    KeyB: 'rope',
    KeyH: 'help',
    KeyL: 'light',
  }[key]
  if (type) send({ type })
  if (key === 'KeyN' && seat) send({ type: 'shift', gear: 0 })
  if (key === 'KeyI') statusPanel()
  if (key === 'F1') controls()
  if (key === 'KeyC' && seat && !view.leverHeld) rig.next()
  if (seat && (key.startsWith('Shift') || key.startsWith('Control')))
    send({ type: 'shift', delta: key.startsWith('Shift') ? 1 : -1 })
}
$('menu').onclick = menu
$('guide').onclick = controls
$('action').onclick = () => command('Key' + hint()?.[0])
$('dialog').oncancel = (e) => {
  e.preventDefault()
  if (!finished) resume()
}
addEventListener('keydown', (e) => {
  if (
    e.code === 'Escape' ||
    e.code === 'F1' ||
    (!paused && /^(Key[WASDEQFRGIBCHLNX]|Arrow|Space|Control|Shift)/.test(e.code))
  )
    e.preventDefault()
  if (e.repeat) return
  sound.start()
  if (!paused) {
    keys[e.code] = true
    if (e.key === 'Shift') keys.run = true
    input()
  }
  command(e.code)
})
addEventListener('keyup', (e) => {
  if (e.code === 'KeyV' && seat && !paused) hud.end(true)
  delete keys[e.code]
  if (e.key === 'Shift') keys.run = false
  input()
})
addEventListener('blur', disengage)
addEventListener('pointerdown', sound.start)
$('view').addEventListener('click', lock)
let firstMotion = true
document.addEventListener('pointerlockchange', () => {
  firstMotion = true
  if (!document.pointerLockElement && !paused && me && !finished) menu()
})
document.addEventListener('mousemove', (e) => {
  if (paused || !me) return
  // A new lock can report the browser recentering the pointer as the first delta.
  if (e.isTrusted && firstMotion && document.pointerLockElement) {
    firstMotion = false
    if (abs(e.movementX) > innerWidth * 0.4 || abs(e.movementY) > innerHeight * 0.4) return
  }
  if (seat && keys.KeyV) {
    hud.drag(e.movementX, e.movementY)
    return
  }
  if (document.pointerLockElement !== $('view')) return
  const dx = e.movementX * settings.sensitivity,
    dy = e.movementY * settings.sensitivity * (settings.invert ? -1 : 1)
  if (seat) {
    rig.rotate(dx, dy)
    return
  }
  footYaw += dx * 0.004
  footPitch = clamp(footPitch - dy * 0.004, -1.34, 1.15)
})
const carryGroup = new T.Group()
camera.add(carryGroup)
carryGroup.position.set(0.32, -0.29, -0.68)
carryGroup.scale.setScalar(0.66)
const held = inventory.map((_, i) => equipment(carryGroup, i))
function warning() {
  if (!seat) return ''
  if (!p.engine) return 'Engine destroyed · H for SOS'
  if (!p.fuel) return 'Out of fuel'
  if (p.stalled) return 'Engine stalled'
  if (p.temp > 100) return 'Overheating · reduce RPM'
  if (p.tires.includes(0)) return 'Flat tire · stop'
  if (p.water > 0.42) return 'Deep water · engine at risk'
  if (p.help) return 'SOS · H to cancel'
  const sos = [...cars.values()].find((q) => q !== p && q.help)
  if (sos) return 'SOS · ' + Math.round(dist(p, sos)) + ' m ' + (sos.s > p.s ? 'ahead' : 'behind')
  if (route.map === 0 && p.s > 565 && p.s < 622) return 'Thin ice · stay centered or detour right'
  const danger = world.field.hazards.find(
    (h) => h.s > p.s - 4 && h.s < p.s + 38 && (h.warning || h.active)
  )
  if (danger)
    return (
      {
        slide: 'Falling rocks',
        tree: 'Falling trees',
        trap: 'Sinkhole',
        dune: 'Shifting sand',
        drift: 'Snowdrift',
        flood: 'Flash flood',
      }[danger.kind] + ' · detour right'
    )
  if (route.caution(p.s) && p.build.winch) return 'No anchors here'
  return ''
}
let uiTime = 0,
  frames = 0,
  total = 0
const footFocus = {},
  doorPosition = new V()
function frame(now) {
  requestAnimationFrame(frame)
  const dt = clamp((now - lastFrame) * 0.001, 0, 0.1)
  lastFrame = now
  if (!me || paused || !ready) return
  const focus = seat ? p : me
  air = localWeather(time, focus.s, route.map, air)
  const age = max(0, (now - arrival) * 0.001)
  for (const [key, q] of cars) {
    const { pose, model, line } = models.get(key)
    interpolate(models.get(key), age, dt, key === seat)
    const distance = dist(q, focus)
    model.g.visible = distance < 105
    if (model.g.visible) model.update(pose, dt, seat === key && rig.inside, q.brake, air, distance > 31)
    const target = q.hook?.id ? cars.get(q.hook.id) : q.hook
    line.visible = !!target
    if (target) {
      const attr = line.geometry.attributes.position,
        y2 = target.y ?? route.height(target.x, target.s) + 0.65
      attr.setXYZ(0, pose.x, pose.y + 0.12, -pose.s)
      attr.setXYZ(1, (pose.x + target.x) / 2, (pose.y + y2) / 2 - 0.12, -(pose.s + target.s) / 2)
      attr.setXYZ(2, target.x, y2, -target.s)
      attr.needsUpdate = true
    }
  }
  for (const { user, g } of people.values()) {
    const door = cars.get(user.seat),
      f = clamp((time - (user.transition ?? -1)) / 0.34)
    g.visible = !door || f < 1
    if (g.visible) {
      const x = user.x ?? door?.x,
        s = user.s ?? door?.s
      g.position.set(x, route.height(x, s), -s)
      if (door) g.position.lerp(doorPosition.set(door.x, door.y, -door.s), f)
      g.rotation.y = -user.yaw
    }
  }
  const pose = models.get(p.id).pose
  if (!seat) {
    footFocus.x = me.x
    footFocus.s = me.s
    footFocus.speed = 0
    footFocus.y = route.height(me.x, me.s) + 1.62
  }
  world.update(seat ? pose : footFocus, air, dt, time + min(age, 0.065), cars)
  if (seat) rig.update(pose, dt, time + min(age, 0.065), view.leverHeld)
  else {
    footYaw += (+!!keys.ArrowRight - !!keys.ArrowLeft) * dt * 2.35
    footPitch = clamp(footPitch + (+!!keys.ArrowUp - !!keys.ArrowDown) * dt * 1.6, -1.34, 1.15)
    const bob = keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD ? sin(now * 0.011) * 0.031 : 0
    camera.position.set(me.x, route.height(me.x, me.s) + 1.62 + bob, -me.s)
    camera.rotation.set(footPitch, -footYaw, 0, 'YXZ')
    camera.fov = 73
    camera.updateProjectionMatrix()
  }
  if (transition > 0) {
    transition = max(0, transition - dt)
    const f = transition / 0.34
    camera.position.lerp(fromPos, f)
    camera.quaternion.slerp(fromRot, f)
  }
  held.forEach((o, i) => (o.visible = !seat && me.carry === inventory[i]))
  effects(pose, air, dt, p.lights && p.lamps > 15, seat ? null : camera.position)
  sound.update(
    p,
    air,
    settings.mute,
    camera,
    seat ? (rig.inside ? 'inside' : 'outside') : 'foot',
    route.map
  )
  if (now > uiTime) {
    const heldLever = view.leverHeld
    Object.assign(view, p)
    view.leverHeld = heldLever
    const action = hint()
    $('action').firstElementChild.textContent = action?.[0] || ''
    document.body.classList.toggle('walking', !seat)
    hud(air, action, warning())
    uiTime = now + 75
  }
  renderer.render(scene, camera)
  if ($('load')) $('load').remove()
  if (!total) total = now
  else frames++
  if (now - total >= 500) {
    $('fps').hidden = !settings.fps
    if (settings.fps) $('fps').textContent = Math.round((1000 * frames) / (now - total)) + ' FPS'
    // Keep adaptive downscaling as a fallback within the selected preset.
    slowFrames = (frames * 1000) / (now - total) < 44 ? slowFrames + 1 : 0
    if (slowFrames >= 4 && resolution > 0.68) {
      resolution = max(0.68, resolution - 0.12)
      slowFrames = 0
      resize()
    }
    frames = 0
    total = now
  }
}
requestAnimationFrame(frame)
