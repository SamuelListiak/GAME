import { basic, SHOP } from '../shared/config.js'
import { bodyTitle, bodyGrade, unlockedClass } from '../shared/bodywork.js'
import { lots, pumps } from '../shared/world.js'
const near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r
export function surroundings(me) {
  const lot = lots[me.lot],
    foot = me.foot
  return {
    garage: foot && near(foot, lot, SHOP.garageRange + 4) && near(me.s, lot, SHOP.garageRange),
    sign: foot && near(foot, { x: lot.x + 4, z: lot.z - 5 }, SHOP.signRange),
    pump: !foot && pumps.some((p) => near(me.s, p, SHOP.pumpRange)),
  }
}
// The laptop only launches the two 3D workspaces. Purchases and fitting
// happen together inside the selected workspace.
const icons = [
  '<path d="M4 35l4-13 13-3 15-12h31l16 13 12 3 6 12v8H89a10 10 0 1 0-20 0H35a10 10 0 1 0-20 0H4z M27 19l11-9h12v9zm27-9h12l11 9H54z M40 24h7m9 0h7 M23 29H8m76-1h12"/><circle cx="25" cy="43" r="6"/><circle cx="79" cy="43" r="6"/>',
  '<path d="M32 6h32M48 6v8M17 15h55l6 7v7h7v-8h8v24h-8v-8h-7v9H39l-9-9H17V15zm-9 5v15m0-7h9m21-6h5v7h-5zm13 0h5v7h-5zm13 0h5v7h-5zM42 37h22"/>',
]
const icon = (i) =>
  '<svg width="106" height="56" viewBox="0 0 106 56" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  icons[i] +
  '</svg>'
export function notebook(panel, view, send, state) {
  let active = false
  function draw() {
    if (!active) return
    const { profile: b } = state(),
      car = b.cars[b.active]
    const body = Object.keys(car.shell).length
    const tech = basic.filter((k) => car.parts[k]).length
    const unlocked = unlockedClass(car.parts)
    const needsBody = bodyGrade(car.shell) < unlocked
    const target = tech < 8 ? 1 : needsBody ? unlocked : Math.min(3, unlocked + 1)
    const fitted = basic.filter((k) => car.parts[k] >= target).length
    const complete = body === 6 && tech === 8
    const meter = (count, total) =>
      '<div class="buildMeter">' +
      Array.from(
        { length: total },
        (_, i) => '<i class="' + (i < count ? 'filled' : '') + '"></i>'
      ).join('') +
      '</div>'
    const project = bodyTitle(car.shell)
    const select =
      b.cars.length > 1
        ? '<select aria-label="Projekt auta" id="project">' +
          b.cars
            .map(
              (c, i) =>
                `<option value="${i}" ${i === b.active ? 'selected' : ''}>${i + 1} · ${bodyTitle(c.shell)}</option>`
            )
            .join('') +
          '</select>'
        : ''
    const hint = !body
      ? 'Vyber šesť dielov karosérie. V Tuningu si potom dokúp techniku.'
      : !complete
        ? 'Na jazdu potrebuješ 6 dielov karosérie a 8 dielov tuningu.'
        : unlocked === 3
          ? 'Všetky triedy karosérií sú odomknuté.'
          : needsBody
            ? 'Offroad T2 je odomknutý. Na montáž tuningu T3 dokonči všetkých šesť dielov karosérie T2.'
            : 'Na odomknutie karosérie T' +
              target +
              ' potrebuješ všetkých 8 dielov tuningu T' +
              target +
              '.'
    panel.innerHTML = `
      <div class="deskBar row between"><small>RIDGELINE　 /　 DIELŇA</small>${select}<strong class="gold">${b.cash.toLocaleString('sk-SK')} $</strong><button id="leaveBook">Zavrieť ×</button></div>
      <h2>${project}</h2>
      <div class="buildApps">
        <button id="bodyApp">${icon(0)}<b>Karoséria</b><span>72 dielov　/　72 návrhov</span>
        ${meter(body, 6)}<small>Osadené　${body} / 6</small></button>
        <button id="tuneApp">${icon(1)}<b>Tuning</b><span>Motor, podvozok, kolesá a výbava</span>
        ${meter(fitted, 8)}<small>T${target} a vyššie　${fitted} / 8</small></button>
      </div>
      <p>${hint}</p>
      <div class="row between"><small id="feedback">${car.saved ? 'Uložené · R nastúpiť' : complete ? 'Pred jazdou ulož auto.' : 'Technika ' + tech + ' / 8'}</small>
      <button class="primary" id="saveBuild" ${complete ? '' : 'disabled'}>Uložiť auto</button></div>`
    panel.querySelector('#bodyApp').onclick = () => view.studio.configure(b, send)
    panel.querySelector('#tuneApp').onclick = () =>
      view.studio.tune(state, (type, data) => {
        if (type === 'job') panel.close()
        send(type, data)
      })
    panel.querySelector('#leaveBook').onclick = () => panel.close()
    panel.querySelector('#saveBuild').onclick = () => send('save')
    if (select)
      panel.querySelector('#project').onchange = (e) => send('slot', { index: +e.target.value })
  }
  panel.addEventListener('close', () => {
    if (panel.open) return
    active = false
    panel.className = ''
    view.inspect(null)
  })
  return {
    draw,
    open() {
      active = true
      document.exitPointerLock?.()
      panel.className = 'book boot'
      view.inspect(state().me.name, 'desk')
      draw()
      panel.showModal()
    },
    sign() {
      panel.innerHTML =
        '<form class="list"><h2>Ceduľa dielne</h2><input maxlength="24" required><button class="primary">Uložiť</button></form>'
      panel.querySelector('input').value = state().profile.sign
      panel.querySelector('form').onsubmit = (e) => {
        e.preventDefault()
        send('sign', { text: panel.querySelector('input').value })
        panel.close()
      }
      panel.showModal()
    },
  }
}
