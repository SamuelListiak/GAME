import { showroom } from './showroom.js'
import { notebook, surroundings } from './notebook.js'
import { login } from './login.js'
import { makeView } from './scene.js'
import { showMap } from './map.js'
import { mountains, forbidden, huts, localSurvey } from '../shared/world.js'
import { CFG, TEAM, EVENTS } from '../shared/config.js'
const $ = (id) => document.getElementById(id),
  canvas = $('view'),
  panel = $('panel')
let players = [],
  me,
  profile,
  name,
  goal = mountains[0],
  last = 0,
  timer,
  drag
const down = new Set()
function note(msg) {
  if (panel.open && $('feedback')) $('feedback').textContent = msg
  clearTimeout(timer)
  $('notice').textContent = msg
  timer = setTimeout(() => ($('notice').textContent = ''), 3600)
}
const view = await makeView(canvas)
view.studio = showroom(view.renderer, view.scene.environment)
const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host)
function send(type, data = {}) {
  if (ws.readyState === 1) ws.send(JSON.stringify({ ...data, type }))
}
let prices = {}
const book = notebook(panel, view, send, () => ({ me, profile, prices }))
const start = login(view, send)
const submit = document.querySelector('#login [type=submit]')
submit.disabled = ws.readyState !== WebSocket.OPEN
ws.onopen = () => {
  submit.disabled = false
}
$('notice').textContent = ''
ws.onclose = () => {
  view.studio.close()
  submit.disabled = true
  panel.close()
  clearTimeout(timer)
  $('notice').textContent = 'Spojenie sa prerušilo. Obnov stránku.'
}
ws.onmessage = ({ data }) => {
  const msg = JSON.parse(data)
  if (msg.error) {
    if ($('error')) $('error').textContent = msg.error
    else note(msg.error)
  }
  if (msg.welcome) {
    start.end()
    name = msg.welcome
    $('hud').hidden = false
    note('Vitaj v dielni • B otvorí notebook')
  }
  if (msg.prices) {
    prices = msg.prices
    if (!msg.profile && profile) book.draw()
  }
  if (msg.profile) {
    profile = msg.profile
    book.draw()
  }
  if (msg.note) note(msg.note)
  if (msg.profile || msg.prices || msg.note || msg.error) view.studio.refresh(msg)
  if ('survey' in msg) localSurvey(msg.survey)
  if (msg.broken) view.broken(msg.broken)
  if (msg.players) {
    players = msg.players
    me = players.find((p) => p.name === name)
    if (!me?.foot && document.pointerLockElement === canvas) document.exitPointerLock()
    if (me) hud()
  }
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
// Do not rebuild keyboard hints and instruments at the network tick rate.
function markup(id, html) {
  const el = $(id)
  if (el.lastHTML === html) return
  el.innerHTML = html
  el.lastHTML = html
}
function hud() {
  const { s, foot, gear, rope, car } = me,
    pos = foot || s
  const secret = me.run?.id === 12
  const dest = me.run && !secret ? mountains[me.run.id - 1].path[me.run.next] : goal,
    dir = Math.atan2(pos.x - dest.x, pos.z - dest.z) - view.angle
  $('place').textContent = me.run
    ? (secret ? 'White Crown' : mountains[me.run.id - 1].name) +
      ' · ' +
      Math.max(0, me.elapsed / 1000).toFixed(1) +
      ' s'
    : goal.name
  $('target').hidden = secret
  $('target').innerHTML = secret
    ? ''
    : `<span style="display:inline-block;transform:rotate(${-dir}rad)">↑</span> ${Math.round(dist(pos, dest))} m`
  $('money').textContent = (profile.cash ?? CFG.cash) + ' $'
  markup(
    'dash',
    foot
      ? ''
      : `<i>${gear === -1 ? 'R' : gear || 'N'}</i><b>${Math.round(Math.abs(s.speed) * 3.6)}</b> km/h<br>⛽ ${car.fuel.toFixed(1)} l　 ${Math.round(s.heat)} % teplo`
  )
  markup(
    'keys',
    foot
      ? '<kbd>WASD</kbd> Chôdza　<kbd>Klik</kbd> Rozhliadnuť sa　<kbd>Esc</kbd> Kurzor<br><kbd>R</kbd> Nastúpiť　<kbd>M</kbd> Mapa　<kbd>H</kbd> Pomoc　<kbd>T</kbd> Tím'
      : '<kbd>W</kbd> Plyn　<kbd>S</kbd> Brzda　<kbd>A D</kbd> Riadenie　<kbd>Medzera</kbd> Ručná brzda<br><kbd>Q E</kbd> Radenie　<kbd>R</kbd> Vystúpiť　<kbd>M</kbd> Mapa　<kbd>H</kbd> Pomoc　<kbd>T</kbd> Tím'
  )
  $('hint').textContent = forbidden(pos.x, pos.z)
    ? '⊘ Zákaz navijaka'
    : rope?.held
      ? 'Klikni na označený strom alebo kameň · X zahodiť'
      : foot && car.parts.winch && !rope
        ? 'Klikni na navijak pri nárazníku · Ťahaním myšou otočíš kameru'
        : ''
  const near = surroundings(me)
  if (near.garage && !rope)
    $('hint').textContent = me.hand
      ? 'Klikni na auto so sprejom v ruke'
      : near.sign
        ? 'G • Upraviť ceduľu'
        : 'B • Notebook　 /　 Karoséria a tuning'
  if (near.pump) $('hint').textContent = 'F • Natankovať za ' + CFG.fuelPrice + ' $'
  if (!foot && !near.pump && !me.run && car.fuel <= 1)
    $('hint').textContent = 'Málo paliva • M → Benzínka'
  if (!foot && s.sink > 0.66)
    $('hint').textContent = 'Zapadol si • R vystúpiť a pripnúť navijak · I pritiahnuť · H pomoc'
  else if (!foot && s.sink > 0.18) $('hint').textContent = 'Hlboké blato • udržuj rýchlosť alebo vycúvaj'
  if (me.busy)
    $('hint').textContent =
      { fill: 'Tankovanie', rescue: 'Núdzový odťah', fall: 'Záchrana', job: 'Brigáda' }[me.busy.type] +
      ' · ' +
      Math.ceil(me.busy.left) +
      ' s'
  const hut = huts.findIndex((h) => dist(h, pos) < EVENTS.lootRange)
  if (foot && hut >= 0 && !rope)
    $('hint').textContent = profile.bag.includes(hut % CFG.eggs.length)
      ? 'Útulňa • predmet už máš v batohu'
      : 'F • Zodvihnúť predmet'
  else if (me.hand?.egg != null) $('hint').textContent = 'X • Odložiť do batoha'
  const weather = me.weather
  $('weather').textContent = me.crack
    ? 'Dosky praskajú! Nezastavuj.'
    : me.busy?.type === 'fall'
      ? 'Pád • záchrana'
      : weather
        ? weather.safe
          ? 'Úkryt • v bezpečí'
          : {
              rockfall: 'Padanie skál',
              storm: 'Búrka',
              rain: 'Lejak',
              blizzard: 'Snehová víchrica',
              avalanche: 'Lavína',
              landslide: 'Zosuv pôdy',
              tornado: 'Tornádo',
              sandstorm: 'Piesočná búrka',
            }[weather.kind] + (weather.warning ? ' o ' + weather.warning + ' s' : ' • hľadaj úkryt')
        : ''
  if (me.warning && me.run) $('hint').textContent = me.warning
  if (me.invite) $('hint').textContent = 'T • Prijať lano od ' + me.invite.by
  markup(
    'cable',
    me.tow
      ? `<strong>${me.tow.name} · ${me.tow.length.toFixed(1)} m</strong><br>I / K　Dĺžka<br>X　Odpojiť`
      : rope && !rope.held
        ? `<strong>Navijak · ${rope.length.toFixed(1)} m</strong><br><kbd>I</kbd> Pritiahnuť<br><kbd>K</kbd> Povoliť<br><kbd>X</kbd> Odpojiť`
        : ''
  )
}
function input() {
  if (!me) return
  const has = (k) => down.has(k) && !panel.open
  send('input', {
    up: has('KeyW'),
    down: has('KeyS'),
    gas: has('KeyW'),
    brake: has('KeyS'),
    left: has('KeyA'),
    right: has('KeyD'),
    park: has('Space') || panel.open,
    reel: has('KeyI'),
    pay: has('KeyK'),
    angle: view.angle,
    look: view.look,
  })
}
addEventListener('keydown', (e) => {
  if (view.studio.active || !me || e.repeat) return
  const key = e.code
  if (panel.open) {
    if (key === 'KeyM' && panel.querySelector('.map')) panel.close()
    return
  }
  down.add(key)
  const near = surroundings(me)
  if (key === 'KeyB' && near.garage && !me.rope) book.open()
  if (key === 'KeyG' && near.sign) book.sign()
  if (key === 'KeyT') {
    const nearby = players.filter((p) => p !== me && dist(p.s, me.s) <= TEAM.range)
    panel.innerHTML =
      '<div class="row between"><h2>Spolupráca</h2><button id="leave">Zavrieť ×</button></div><p>Obaja potrebujete výbavu 4×4 a ťažné lano. Sadnite si do áut do 15 m od seba.</p><div class="list">' +
      (me.tow
        ? '<button id="unlink">Odpojiť lano</button>'
        : nearby
            .map(
              (p, i) =>
                '<button data-peer="' +
                i +
                '">' +
                (me.invite?.by === p.name ? 'Prijať lano od ' : 'Pozvať ') +
                p.name +
                '</button>'
            )
            .join('') || '<p>Nikto nablízku</p>') +
      '<button id="contacts">Kolízie áut · ' +
      (profile.collisions ? 'zapnuté' : 'vypnuté') +
      '</button></div>'
    $('leave').onclick = () => panel.close()
    $('contacts').onclick = () => {
      send('collision')
      panel.close()
    }
    if ($('unlink'))
      $('unlink').onclick = () => {
        send('drop')
        panel.close()
      }
    panel.querySelectorAll('[data-peer]').forEach(
      (el) =>
        (el.onclick = () => {
          send('link', { name: nearby[el.dataset.peer].name })
          panel.close()
        })
    )
    panel.showModal()
  }
  if (key === 'KeyH' && !me.busy) {
    panel.innerHTML =
      '<h2>Pomoc na ceste</h2><p>Pešo klikni do voľného priestoru a rozhliadaj sa myšou. Esc uvoľní kurzor. V aute ťahaj myšou, kolieskom priblíž pohľad a klávesom C ho vycentruj.</p><p>Q / E radí postupne od spiatočky cez neutrál po päťku. Plyn je vždy W.</p><p>Pre navijak zastav, vystúp cez R a klikni na hák. Prejdi ku kotve a klikni na ňu.</p><p>Odťah do dielne sleduje prejdenú trasu a ukončí pokus.</p><div class="row"><button id="recover">Odťah do dielne</button>' +
      (me.run?.checkpoint && !me.tow ? '<button id="retry">Istiaci bod</button>' : '') +
      '<button id="back">Zrušiť</button></div>'
    $('recover').onclick = () => {
      send('rescue')
      panel.close()
    }
    if ($('retry'))
      $('retry').onclick = () => {
        send('rescue', { checkpoint: true })
        panel.close()
      }
    $('back').onclick = () => panel.close()
    panel.showModal()
  }
  if (key === 'KeyF') send(me.foot ? 'loot' : 'fill')
  if (key === 'KeyR') send('seat')
  if (key === 'KeyX') send(me.hand && !me.rope ? 'stow' : 'drop')
  if (key === 'KeyC') view.reset()
  if (key === 'KeyQ' || key === 'KeyE') send('gear', { dir: key === 'KeyQ' ? -1 : 1 })
  if (key === 'KeyM') showMap(panel, me, profile, (m) => (goal = m))
  // The dialog close event is deferred and can arrive after new driving input.
  if (panel.open) {
    down.clear()
    if (document.pointerLockElement) document.exitPointerLock()
  }
  input()
})
addEventListener('keyup', (e) => {
  down.delete(e.code)
  input()
})
panel.addEventListener('close', input)
addEventListener('blur', () => {
  down.clear()
  input()
})
canvas.onpointerdown = (e) => {
  if (document.pointerLockElement) return
  drag = { x: e.clientX, y: e.clientY, moved: false }
  canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove = (e) => {
  if (!drag || document.pointerLockElement) return
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 3) drag.moved = true
  if (drag.moved) {
    view.orbit(e.movementX, e.movementY)
    if (me?.foot && e.timeStamp - (drag.sent || 0) > 40) {
      input()
      drag.sent = e.timeStamp
    }
  }
}
canvas.onpointerup = (e) => {
  if (!drag?.moved && me?.foot) {
    const locked = document.pointerLockElement === canvas
    const cmd = view.pick(locked ? innerWidth / 2 : e.clientX, locked ? innerHeight / 2 : e.clientY, me)
    if (cmd) send(cmd.type, cmd)
    if (!locked && !cmd) canvas.requestPointerLock?.()?.catch(() => {})
  }
  if (drag?.moved && me?.foot) input()
  drag = null
}
let lastLook = 0,
  lookTimer
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas || panel.open || !me?.foot) return
  view.orbit(e.movementX, e.movementY)
  clearTimeout(lookTimer)
  if (e.timeStamp - lastLook > 45) {
    input()
    lastLook = e.timeStamp
  } else
    lookTimer = setTimeout(() => {
      if (me?.foot) input()
    }, 46)
})
document.addEventListener('pointerlockchange', () =>
  document.body.classList.toggle('aim', document.pointerLockElement === canvas)
)
canvas.onwheel = (e) => view.zoom(e.deltaY)
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (view.studio.active) view.studio.draw(dt)
  else if (me) view.render(players, me, dt)
  else if (!name && (!start.frame || now - start.frame > 80)) {
    start.draw(now)
    start.frame = now
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
