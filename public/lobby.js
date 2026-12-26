import { preferences, guide } from './settings.js'
import { routes } from './sim.js'
import { profile } from './progress.js'
import { $, modal } from './ui.js'

let saved
try {
  saved = JSON.parse(localStorage.getItem('hreben1'))
} catch {}
export const build = profile(saved || {})
export const session = {}
const query = new URLSearchParams(location.search)
const base = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/'
const legacy = '?room=' + encodeURIComponent(query.get('room') || '') + '&map=' + (build.level % 6)
/** Reopen the current session on a fresh WebSocket. */
export function reconnect() {
  return new WebSocket(base)
}
function error(message) {
  $('load').hidden = true
  modal('Connection failed', 'Expedition', '<p id="reason"></p>', [
    ['Back to menu', () => location.assign('/'), true],
  ])
  $('reason').textContent = message
}
let joining = false,
  showroom
function enter(request) {
  if (joining) return
  joining = true
  $('dialog').close()
  $('home').hidden = true
  showroom?.dispose()
  showroom = null
  $('load').hidden = false
  const socket = new WebSocket(base + legacy)
  socket.onopen = () => socket.send(JSON.stringify({ ...request, build, reconnect: true }))
  socket.onclose = () => error('Could not connect to the server.')
  socket.onmessage = async (e) => {
    const data = JSON.parse(e.data)
    if (data.error) {
      socket.onclose = null
      return error(data.error)
    }
    if (!data.id) return
    Object.assign(session, data, { socket })
    socket.onmessage = null
    await import('./main.js')
  }
}
function create() {
  modal(
    'Create Server',
    'Expedition host',
    `
 <label>Server name<input id="roomName" maxlength="32" value="Trail crew"></label>
 <label>Map<select id="map">${routes.map((r, i) => '<option value="' + i + '">' + r + '</option>').join('')}</select></label>
 <label>Player limit<select id="limit">${Array.from({ length: 8 }, (_, i) => '<option>' + (i + 1) + '</option>').join('')}</select></label>
 <label>Private · hide from list<input type="checkbox" id="private"></label>
 <label>Password<input type="password" maxlength="64" id="password" placeholder="Optional"></label>`,
    [
      [
        'Create Server',
        () =>
          enter({
            type: 'create',
            name: $('roomName').value,
            limit: +$('limit').value,
            map: +$('map').value,
            private: $('private').checked,
            password: $('password').value,
          }),
        true,
      ],
      ['Back', home],
    ]
  )
  $('map').value = build.level % 6
  $('limit').value = 8
  $('content').querySelector('.primary').id = 'host'
}
function browse() {
  modal(
    'Join Server',
    'Public expeditions',
    `<div id="list">Searching…</div>
 <label>Invite code<input id="code" maxlength="8" placeholder="8 characters"></label>
 <label>Password<input type="password" id="password" maxlength="64" placeholder="If required"></label>`,
    [
      [
        'Join by code',
        () =>
          enter({
            type: 'join',
            code: $('code').value.trim().toUpperCase(),
            password: $('password').value,
          }),
        true,
      ],
      ['Refresh list', browse],
      ['Back', home],
    ]
  )
  const list = $('list'),
    socket = new WebSocket(base)
  socket.onopen = () => socket.send(JSON.stringify({ type: 'list' }))
  socket.onerror = () => (list.textContent = 'Server unavailable')
  socket.onmessage = (e) => {
    const { rooms } = JSON.parse(e.data)
    list.textContent = rooms.length ? '' : 'No public servers yet.'
    for (const room of rooms) {
      const row = document.createElement('button')
      row.textContent =
        room.name +
        ' · ' +
        routes[room.map] +
        ' · ' +
        room.count +
        '/' +
        room.limit +
        (room.locked ? ' · Password' : '')
      row.disabled = room.count >= room.limit
      row.onclick = () => {
        if (room.locked) {
          $('code').value = room.code
          $('password').focus()
        } else enter({ type: 'join', code: room.code })
      }
      list.append(row)
    }
  }
}
function home() {
  $('dialog').close()
  $('load').hidden = true
  $('home').hidden = false
  $('stage').textContent =
    'Expedition ' + String(build.level + 1).padStart(2, '0') + '  /  ' + build.credits + ' cr'
  $('region').textContent = routes[build.level % 6]
}
$('create').onclick = create
$('join').onclick = browse
$('play').onclick = () => enter({ type: 'join' })
$('settings').onclick = () => preferences(home)
$('controls').onclick = () => guide(home)
if (query.has('room')) enter({ type: 'join' })
else {
  home()
  import('./garage.js').then(({ display, customize }) => {
    if (joining) return
    showroom = display(build)
    $('garage').onclick = () => customize(build, showroom, home)
    $('home').classList.add('ready')
  })
}
