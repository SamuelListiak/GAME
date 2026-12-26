import { routes, gears, surfaces, clamp, abs } from './sim.js'
export const $ = (id) => document.getElementById(id)
const icons = {
  flag: 'M5 21V4Q9 1 13 4T21 4V14Q17 17 13 14T5 14',
  car: 'M3 16V10L6 5H18L21 10V17H3ZM3 10H21M6 14H8M16 14H18M5 17V20M19 17V20',
  cloud: 'M7 19A5 5 0 0 1 6 9A7 7 0 0 1 19 11A4 4 0 0 1 18 19Z',
  wind: 'M2 8H12A3 3 0 1 0 9 5M3 12H19A3 3 0 1 0 16 9M6 16H13A3 3 0 1 1 10 19',
  menu: 'M3 5H21M3 12H21M3 19H21',
  heat: 'M7 15V5A3 3 0 0 1 13 5V15A4 4 0 1 1 7 15M10 10V18M16 6H20M16 10H19M16 14H20',
  fuel: 'M3 21H16M5 21V3H15V21M6 10H14M15 13Q18 12 18 15V17A2 2 0 0 0 22 17V9L18 5M22 10H20V8',
  engine: 'M2 10V17M2 13H5M5 8H8L10 6H15L18 9V11H21V9H23V18H21V16H18V20H10L7 17H5ZM9 3H15M12 3V6',
}
for (const i of document.querySelectorAll('i[data-icon]'))
  i.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    icons[i.dataset.icon] +
    '"/></svg>'
let timeout
export function notify(msg) {
  $('toast').textContent = msg
  clearTimeout(timeout)
  timeout = setTimeout(() => ($('toast').textContent = ''), 3200)
}
export function instruments(p, build, route, change) {
  $('title').textContent = routes[route.map]
  $('level').textContent = 'Expedition ' + String(build.level + 1).padStart(2, '0')
  $('mode').textContent = build.auto ? 'Semi-auto' : 'Manual'
  $('rev').innerHTML = '<b></b>'.repeat(35)
  $('scale').innerHTML = Array.from('01234567', (v) => '<b>' + v + '</b>').join('')
  const positions = build.auto
    ? [
        [0, 90, 55],
        [1, 26, 26],
        [2, 154, 26],
        [-1, 154, 84],
      ]
    : [
        [1, 26, 26],
        [2, 26, 84],
        [3, 90, 26],
        [4, 90, 84],
        [5, 154, 26],
        [-1, 154, 84],
        [0, 90, 55],
      ]
  const gearName = (g) => (build.auto && g > 0 ? (g === 1 ? 'L' : 'H') : gears[g + 1])
  const gate = $('gate'),
    stick = $('stick')
  gate
    .querySelector('path')
    .setAttribute(
      'd',
      build.auto ? 'M26 26V55H154V26 M154 55V84' : 'M26 26V84 M90 26V84 M154 26V84 M26 55H154'
    )
  const move = (x, y) => {
    stick.style.left = x + 'px'
    stick.style.top = y + 'px'
  }
  positions.forEach(([g, x, y]) => {
    const b = document.createElement('b')
    b.style.left = x + 'px'
    b.style.top = y + 'px'
    b.textContent = gearName(g)
    $('positions').append(b)
  })
  let drag = false,
    last
  let leverX,
    leverY,
    choice,
    relative = false
  function select(e) {
    const r = gate.getBoundingClientRect(),
      x = clamp(((e.clientX - r.left) * 180) / r.width, 26, 154),
      y = clamp(((e.clientY - r.top) * 110) / r.height, 26, 84)
    return choose(x, y)
  }
  function choose(x, y) {
    const col = Math.round((x - 26) / 64) * 64 + 26
    const mid = abs(y - 55) < 13 || abs(x - col) > 23
    move(mid ? x : col, mid ? 55 : y)
    return positions.find(([, cx, cy]) => !mid && cx === col && abs(cy - y) < 19)?.[0] ?? 0
  }
  gate.onpointerdown = (e) => {
    if (relative) return
    gate.setPointerCapture(e.pointerId)
    drag = true
    p.leverHeld = true
    stick.style.transition = 'none'
    select(e)
  }
  gate.onpointermove = (e) => {
    if (drag && !relative) select(e)
  }
  gate.onpointerup = (e) => {
    if (relative || !drag) return
    drag = false
    p.leverHeld = false
    stick.style.transition = ''
    last = null
    change(select(e))
  }
  gate.onpointercancel = () => {
    drag = false
    p.leverHeld = false
    last = null
    stick.style.transition = ''
  }
  const revBars = Array.from($('rev').children)
  const speedDigits = document.createTextNode('')
  const padding = document.createElement('b'),
    rpmNumber = document.createElement('b')
  $('speed').replaceChildren(padding, speedDigits)
  $('rpm').replaceChildren(rpmNumber, 'RPM')
  let lastSpeed = -1,
    lastRpm = -1,
    lastBand = -1
  function write(el, text) {
    if (el.textContent !== text) el.textContent = text
  }
  function stat(id, value, unit, warn) {
    const target = $(id)
    write(target.lastElementChild, Math.round(value) + unit)
    target.classList.toggle('hot', warn)
  }
  function render(air, action, warning) {
    if (!drag && last !== p.gear) {
      last = p.gear
      positions.forEach(([g, x, y], i) => {
        $('positions').children[i].classList.toggle('selected', g === last)
        if (g === last) move(x, y)
      })
    }
    write($('remaining'), Math.round(Math.hypot(route.end - p.s, route.center(route.end) - p.x)) + ' m')
    $('progress').style.width = 100 * clamp(p.s / route.end) + '%'
    write($('gear'), gearName(p.gear))
    const km = Math.round(abs(p.speed) * 3.6),
      rpm = Math.round(p.rpm / 10) * 10,
      band = Math.ceil(p.rpm / 200)
    if (lastSpeed !== km) {
      lastSpeed = km
      speedDigits.data = String(km)
      padding.textContent = km < 10 ? '00' : km < 100 ? '0' : ''
    }
    if (lastRpm !== rpm) {
      lastRpm = rpm
      rpmNumber.textContent = rpm
    }
    if (lastBand !== band) {
      for (let i = 0; i < revBars.length; i++) {
        const bar = revBars[i],
          name = (i >= 26 ? 'danger ' : '') + (i < band ? 'on' : '')
        if (bar.className !== name) bar.className = name
      }
      lastBand = band
    }
    stat('heat', p.temp, ' °C', p.temp > 100)
    stat(
      'health',
      Math.min(
        p.engine,
        p.frame,
        p.tank,
        p.gearbox,
        p.steering,
        p.suspension,
        p.drive,
        p.radiator,
        p.battery,
        p.lamps,
        ...p.tires
      ),
      ' %',
      p.engine < 45 || p.frame < 45 || p.tires.includes(0)
    )
    stat('fuel', p.fuel, ' %', p.fuel < 20)
    $('clutch').style.width = p.clutch * 100 + '%'
    write($('surface'), surfaces[p.contacts[0]?.type || 'road'][0])
    $('action').hidden = !action
    write($('action').lastElementChild, action?.[1] || '')
    write($('alert'), warning)
  }
  render.begin = () => {
    if (drag) return
    const slot = positions.find((q) => q[0] === p.gear) || positions.at(-1)
    leverX = slot[1]
    leverY = slot[2]
    choice = slot[0]
    drag = relative = p.leverHeld = true
    stick.style.transition = 'none'
    gate.classList.add('shifting')
  }
  render.drag = (dx, dy) => {
    if (!relative) return
    leverX = clamp(leverX + dx, 26, 154)
    leverY = clamp(leverY + dy, 26, 84)
    choice = choose(leverX, leverY)
  }
  render.end = (commit) => {
    if (!relative && commit) return
    const shifting = relative
    relative = false
    gate.classList.remove('shifting')
    gate.onpointercancel()
    if (commit && shifting) change(choice)
  }
  return render
}
export function modal(title, tag, description, options) {
  const dialog = $('dialog')
  $('content').innerHTML = '<small>' + tag + '</small><h2>' + title + '</h2>' + description
  for (const [name, fn, primary] of options) {
    const button = document.createElement('button')
    button.innerHTML = name
    if (primary) button.className = 'primary'
    if (!fn) button.disabled = true
    else button.onclick = fn
    $('content').append(button)
  }
  if (!dialog.open) dialog.showModal()
}
