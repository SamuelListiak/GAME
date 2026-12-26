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

import { profile, equip, complete } from './progress.js'
const build = profile(JSON.parse(localStorage.getItem('hreben1') || '{}'))
const save = () => localStorage.setItem('hreben1', JSON.stringify(build))
const route = mountain(build.level, [build]),
  scene = new T.Scene(),
  camera = new T.PerspectiveCamera(55, 1, 0.05, 525)
scene.add(camera)
const renderer = new T.WebGLRenderer({
  canvas: $('view'),
  antialias: true,
  powerPreference: 'high-performance',
})
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
let quality = min(devicePixelRatio, 1.3)
function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(quality)
  renderer.setSize(innerWidth, innerHeight, false)
}
onresize = resize
resize()
const world = landscape(scene, route),
  supplies = camp(scene, route, world)
const rig = cameraRig(camera, $('view'), route),
  effects = particles(scene),
  sound = audio()
let paused = false,
  finished = false,
  mute = false,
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
  send({ type: 'input', keys, paused, yaw: footYaw, lever: view.leverHeld })
}
function disengage() {
  keys = {}
  input()
}
function pause() {
  paused = true
  disengage()
  sound.update(p, air, true)
}
function resume() {
  paused = false
  $('dialog').close()
  disengage()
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
    if (!models.has(q.id)) {
      const model = car(scene, q.build.suv, q.id !== id, q.build.rubber)
      models.set(q.id, { model, pose: { ...q }, line: rope() })
    }
  }
  const activeModel = models.get(u.seat || id).model
  for (const [key, o] of models) {
    if (o.model !== activeModel && o.model.lights.length) o.model.transferLights(activeModel)
    if (!cars.has(key)) {
      scene.remove(o.model.g, o.line)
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
  $('players').textContent = (room ? 'Skupina' : 'Online') + ' · ' + cars.size
  $('load')?.remove()
  if (own.result) result()
}
function connect() {
  net = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') +
      location.host +
      '/?map=' +
      route.map +
      '&room=' +
      encodeURIComponent(room)
  )
  net.onopen = () => send({ type: 'join', build })
  net.onmessage = (e) => {
    const data = JSON.parse(e.data)
    if (data.replay) return world.field.applyTracks(data.replay, world.stamp)
    if (data.id) {
      id = data.id
      world.field.applyTracks(data.tracks, world.stamp)
      input()
    } else if (data.notice) notify(data.notice)
    else snapshot(data)
  }
  net.onclose = (e) => {
    if (finished) return
    $('players').textContent = 'Odpojené'
    notify(e.code === 1013 ? 'Miestnosť je plná' : 'Spojenie prerušené · nový štart v tábore')
    setTimeout(connect, 3200)
  }
}
connect()
setInterval(input, 120)
const upgrades = [
  ['susp', 'Zosilnený podvozok', 'Odolnejšie pruženie', 170, 4],
  ['power', 'Úprava motora', '+16 % výkonu', 230, 4],
  ['diff', 'Uzávierka diferenciálu', 'Záber pri preklze', 260, 1],
  ['auto', 'Prevodovka Low / High', 'Ochrana motora', 350, 1],
  ['winch', 'Navijak', 'Kotvenie a odťah', 240, 1],
  ['suv', 'Tatrail 4×4', 'Pohon oboch náprav', 720, 1],
]
const credits = () => build.credits + ' kr.'
function tireChoices(reward) {
  return tireNames
    .map((name, i) => {
      const price = [0, 190, 290, 290][i],
        owned = build.sets.includes(i)
      if (reward && owned) return null
      return [
        name +
          '<strong>' +
          (i === build.rubber
            ? 'Obuté'
            : reward
              ? ['', 'Skaly a šotolina', 'Hlboké blato', 'Sneh a ľad'][i]
              : owned
                ? 'Obuť'
                : price + ' kr.') +
          '</strong>',
        i === build.rubber || (!reward && !owned && price > build.credits)
          ? null
          : () => {
              if (reward) advance(i)
              else {
                equip(build, i)
                if (!owned) build.credits -= price
                save()
                location.reload()
              }
            },
      ]
    })
    .filter(Boolean)
}
function shop() {
  modal('Dielňa', credits(), '<p>Nákup sa uloží a vozidlo sa pripraví v tábore.</p>', [
    ...tireChoices(false),
    ...upgrades.map(([key, title, desc, cost, limit]) => [
      title + '<strong>' + (build[key] >= limit ? 'MAX' : cost + ' kr.') + '</strong>',
      build[key] < limit && build.credits >= cost
        ? () => {
            build.credits -= cost
            build[key]++
            if (key === 'suv') build.damage = { tires: build.damage?.tires }
            save()
            location.reload()
          }
        : null,
    ]),
    ['Späť', menu],
  ])
}
function menu() {
  if (!me || finished || p.fall) return
  pause()
  const atCamp = hypot(own.x, own.s) < 10 && me.seat === id
  modal(
    'Expedícia',
    'Hrebeň • ' + credits(),
    '<p>' + routes[route.map] + ' · ' + (room ? 'Skupinová jazda' : 'Verejná jazda') + '</p>',
    [
      ['Pokračovať <span>Esc</span>', resume, true],
      ['Stav vozidla a výbava', statusPanel],
      ['Dielňa ' + (atCamp ? '' : '· iba v tábore'), atCamp ? shop : null],
      ['Ovládanie a pomoc', controls],
      [
        'Zvuk · ' + (mute ? 'vypnutý' : 'zapnutý'),
        () => {
          mute = !mute
          menu()
        },
      ],
      ['Začať výstup odznova', restart],
    ]
  )
}
function restart() {
  pause()
  modal(
    'Návrat do tábora',
    'Opustiť výstup',
    '<p>Stratíš prejdenú vzdialenosť a výbavu z tejto jazdy. Získané vylepšenia a kredity zostanú.</p>',
    [
      ['Začať znova', () => location.reload(), true],
      ['Späť', menu],
    ]
  )
}
function controls() {
  if (finished || !me) return
  pause()
  const commands = [
    ['W / W + F', 'Plyn / polovičný plyn. V R cúvaš.'],
    ['A D / S / Space', 'Riadenie, brzda, ručná brzda'],
    ['Shift / Ctrl / Q', 'Vyšší stupeň, nižší stupeň, spojka. Pákou môžeš radiť aj myšou.'],
    ['N + E', 'Po zhasnutí zaraď neutrál a naštartuj.'],
    ['C / myš / koliesko', 'Kamera, rozhľad ťahaním, vzdialenosť. L prepína svetlá.'],
    ['R', 'Zastav a vystúp. Pri voľnom aute nastúp. Pešo máš iba pohľad z očí.'],
    ['WASD / Shift', 'Pešo sa pohybuj, podrž Shift na beh. Rozhliadni sa myšou alebo šípkami.'],
    [
      'E',
      'Zdvihni predmet zo stojana. Pri aute ho použi na doplnenie, opravu alebo výmenu. Na rezervu treba uložený zdvihák.',
    ],
    ['X', 'Polož nesený predmet na zem. Môže ho zobrať aj spoluhráč.'],
    [
      'G / I',
      'Ulož do najbližšieho auta / skontroluj ho a vyber náklad. Pomôcť môžeš aj inému vodičovi.',
    ],
    [
      'H / B',
      'SOS pre vlastné auto / pripoj či odpoj lano. Pri vozidle s popruhom alebo navijakom hľadaj SOS do 21 m. Navijak sa chytá aj o kotvy vpredu.',
    ],
    [
      'Esc',
      'Menu a dielňa v tábore. Na vrchole si vyber jednu úpravu alebo opravu. Zelené šípky ukazujú obchádzky.',
    ],
  ]
  modal(
    'Ovládanie',
    'Príručka jazdca',
    commands.map(([key, text]) => '<p><strong>' + key + '</strong>　' + text + '</p>').join(''),
    [['Pokračovať', resume, true]]
  )
}
const stats = (q) => [
  ...Object.entries(parts).map(([k, name]) => [name, q[k], k]),
  ...q.tires.map((v, i) => [['Ľavá predná', 'Pravá predná', 'Ľavá zadná', 'Pravá zadná'][i], v, i]),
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
    notify(me.carry ? itemNames[me.carry] : 'Pristúp k autu')
    return
  }
  pause()
  const cargo = inventory.filter((k) => q[k])
  modal(
    'Diagnostika',
    q.id === id ? 'Moje vozidlo' : 'Vozidlo ' + q.id,
    '<p>' +
      tireNames[q.build.rubber] +
      ' · ' +
      Math.round(q.fuel) +
      ' % paliva</p>' +
      stats(q)
        .map(
          ([name, value]) =>
            '<div class="row between">' + name + '<strong>' + Math.round(value) + ' %</strong></div>'
        )
        .join('') +
      '<p>Výbava · ' +
      (cargo.map((k) => itemNames[k]).join(', ') || 'žiadna') +
      '</p>',
    [
      ...(!me.seat && !me.carry
        ? cargo.map((key) => [
            'Vziať · ' + itemNames[key],
            () => {
              resume()
              send({ type: 'take', key })
            },
          ])
        : []),
      ['Späť', resume, true],
    ]
  )
}
function advance(compound = build.rubber) {
  complete(build, own, compound)
  save()
  location.reload()
}
function result() {
  finished = true
  pause()
  if (own.result !== 'win') {
    modal(own.result, 'Výstup nedokončený', '<p>Prejdené ' + Math.floor(own.travel) + ' m.</p>', [
      ['Späť do tábora', () => location.reload(), true],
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
      'Opraviť · ' + name + '<strong>' + Math.floor(v) + ' %</strong>',
      () => {
        if (typeof k === 'number') own.tires[k] = 100
        else own[k] = 100
        advance()
      },
    ])
  const options = [...tireChoices(true), ...rewards, ...fixes]
  modal(
    'Vrchol dosiahnutý',
    '+260 kr. • ' + routes[route.map],
    '<p>Vyber odmenu alebo opravu pred trasou ' + routes[(route.map + 1) % 6] + '.</p>',
    options.length ? options : [['Ďalej', () => advance(), true]]
  )
}
function hint() {
  if (me.seat) {
    if (p.stalled) return p.gear === 0 ? ['E', 'Naštartovať'] : ['N', 'Zaraď neutrál']
    if (p.hook) return ['B', 'Odpojiť lano']
    if (
      !route.caution(p.s) &&
      (p.strap || p.build.winch) &&
      [...cars.values()].some(
        (q) => q !== p && q.help && !q.hook && dist(p, q) < 21 && !route.caution(q.s)
      )
    )
      return ['B', 'Pripojiť vozidlo so SOS']
    if (abs(p.speed) < 0.5 && p.s < 8) return ['R', 'Vystúpiť · výbava']
    return null
  }
  const near = nearby()
  if (me.carry)
    return near
      ? ['G', 'Uložiť · E použiť · ' + itemNames[me.carry]]
      : ['X', 'Položiť · ' + itemNames[me.carry]]
  const drop = closestDrop(me, drops)
  if (drop) return ['E', 'Zdvihnúť · ' + itemNames[drop.key]]
  let closest = 2.45,
    found
  supplies.forEach((o, i) => {
    const d = dist(me, supply(i))
    if (o.visible && d < closest) {
      found = itemNames[inventory[i]]
      closest = d
    }
  })
  if (found) return ['E', 'Vziať · ' + found]
  if (near) return near.driver ? ['I', 'Obsadené · servis'] : ['R', 'Nastúpiť · I výbava']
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
  if (key === 'KeyC' && seat) rig.next()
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
  delete keys[e.code]
  if (e.key === 'Shift') keys.run = false
  input()
})
addEventListener('blur', disengage)
addEventListener('pointerdown', sound.start)
$('view').addEventListener('pointermove', (e) => {
  if (!me || seat || paused) return
  footYaw += e.movementX * 0.004
  footPitch = clamp(footPitch - e.movementY * 0.004, -1.34, 1.15)
})
const carryGroup = new T.Group()
camera.add(carryGroup)
carryGroup.position.set(0.32, -0.29, -0.68)
carryGroup.scale.setScalar(0.66)
const held = inventory.map((_, i) => equipment(carryGroup, i))
function warning() {
  if (!seat) return ''
  if (!p.engine) return 'Motor zničený · H pre SOS'
  if (!p.fuel) return 'Prázdna nádrž'
  if (p.stalled) return 'Motor zhasol'
  if (p.temp > 100) return 'Prehrievanie · zníž otáčky'
  if (p.tires.includes(0)) return 'Defekt · zastav'
  if (p.water > 0.42) return 'Hlboká voda · ohrozenie motora'
  if (p.help) return 'SOS · H zruší pomoc'
  const sos = [...cars.values()].find((q) => q !== p && q.help)
  if (sos) return 'SOS · ' + Math.round(dist(p, sos)) + ' m ' + (sos.s > p.s ? 'pred tebou' : 'za tebou')
  if (route.map === 0 && p.s > 565 && p.s < 622) return 'Tenký ľad · drž sa stredu alebo obíď sprava'
  const danger = world.field.hazards.find(
    (h) => h.s > p.s - 4 && h.s < p.s + 38 && (h.warning || h.active)
  )
  if (danger)
    return (
      {
        slide: 'Padajúce skaly',
        tree: 'Padajúce stromy',
        trap: 'Prepad pôdy',
        dune: 'Pohyblivý piesok',
        drift: 'Snehový závej',
        flood: 'Prívalová voda',
      }[danger.kind] + ' · obchádzka vpravo'
    )
  if (route.caution(p.s) && p.build.winch) return 'Úsek bez kotvenia'
  return ''
}
let uiTime = 0,
  frames = 0,
  total = 0
function frame(now) {
  requestAnimationFrame(frame)
  const dt = clamp((now - lastFrame) * 0.001, 0, 0.1)
  lastFrame = now
  if (!me || paused) return
  const focus = seat ? p : me
  air = localWeather(time, focus.s, route.map)
  const lead = clamp((now - arrival) * 0.001, 0, 0.065)
  for (const [key, q] of cars) {
    const { pose, model, line } = models.get(key)
    const x = pose.x,
      s = pose.s,
      y = pose.y,
      yaw = pose.yaw,
      r = 1 - Math.exp(-dt * 26)
    Object.assign(pose, q)
    pose.x = x + (q.x + q.vx * lead - x) * r
    pose.s = s + (q.s + q.vs * lead - s) * r
    pose.y = y + (q.y - y) * r
    pose.yaw = yaw + (q.yaw + q.spin * lead - yaw) * r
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
      if (door) g.position.lerp(new V(door.x, door.y, -door.s), f)
      g.rotation.y = -user.yaw
    }
  }
  const pose = models.get(p.id).pose
  world.update(
    seat ? pose : { ...me, speed: 0, y: route.height(me.x, me.s) + 1.62 },
    air,
    dt,
    time,
    cars
  )
  if (seat) rig.update(pose, dt, time)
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
  sound.update(p, air, mute, camera, seat ? (rig.inside ? 'inside' : 'outside') : 'foot', route.map)
  if (now > uiTime) {
    const heldLever = view.leverHeld
    Object.assign(view, p, { leverHeld: heldLever })
    const action = hint()
    $('action').firstElementChild.textContent = action?.[0] || ''
    document.body.classList.toggle('walking', !seat)
    hud(air, action ? { name: action[1] } : null, warning())
    uiTime = now + 75
  }
  renderer.render(scene, camera)
  total += dt
  frames++
  if (frames >= 60) {
    if (total > 1.82 && quality > 0.68) {
      quality = max(0.68, quality - 0.15)
      resize()
    }
    frames = total = 0
  }
}
requestAnimationFrame(frame)
