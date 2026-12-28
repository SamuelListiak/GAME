import { mountains, lots, pumps, forbiddenZones } from '../shared/world.js'
import { WORLD, CFG, RACE } from '../shared/config.js'
export function showMap(panel, me, profile, choose) {
  const known = profile.discovered || []
  const pos = me.foot || me.s
  const rows = mountains
    .map((m) => {
      const best = profile.records[m.id]
      const detail = best
        ? RACE.medals[best.medal] + ' · ' + best.seconds.toFixed(1) + ' s'
        : CFG.rewards[m.id - 1] + ' $'
      return `<button data-id="${m.id}" title="Zlato do ${CFG.gold[m.id - 1]} s · ${m.rise} m prevýšenie">
     <span class="gold">${String(m.id).padStart(2, '0')}</span>
     <span>${m.name} ${known.includes(m.id) ? '✓' : ''}</span><small>${detail}</small></button>`
    })
    .join('')
  panel.innerHTML = `<div class="row between"><h2>Mapa pohoria</h2><button id="close">Zavrieť · M</button></div>
  <div class="map"><canvas width="1000" height="1000"></canvas>
  <div class="list"><div class="grid"><button id="home">Moja garáž</button><button id="pump">Benzínka</button></div>${rows}</div></div>
  <p>✓ Objavený chodník　 ⊘ Zákaz navijaka　 • Benzínka　 ▲ Tvoja poloha</p>`
  panel.querySelector('#home').onclick = () => {
    choose({ ...lots[me.lot], name: 'Moja garáž' })
    panel.close()
  }
  panel.querySelector('#pump').onclick = () => {
    const dist = (p) => Math.hypot(p.x - pos.x, p.z - pos.z)
    choose({ ...pumps.reduce((a, b) => (dist(a) < dist(b) ? a : b)), name: 'Benzínka' })
    panel.close()
  }
  panel.querySelector('#close').onclick = () => panel.close()
  panel.querySelectorAll('[data-id]').forEach(
    (b) =>
      (b.onclick = () => {
        choose(mountains[b.dataset.id - 1])
        panel.close()
      })
  )
  const canvas = panel.querySelector('canvas'),
    c = canvas.getContext('2d')
  c.translate(500, 500)
  c.scale(0.21, 0.21)
  function line(a, b, color, w) {
    c.strokeStyle = color
    c.lineWidth = w
    c.beginPath()
    c.moveTo(a.x, a.z)
    c.lineTo(b.x, b.z)
    c.stroke()
  }
  function dot(a, r, color, fill = true) {
    c.beginPath()
    c.arc(a.x, a.z, r, 0, Math.PI * 2)
    c.fillStyle = c.strokeStyle = color
    c.lineWidth = 9
    fill ? c.fill() : c.stroke()
  }
  const center = { x: 0, z: 0 }
  for (let i = -2000; i <= 2000; i += 250) {
    line({ x: i, z: -2400 }, { x: i, z: 2400 }, '#385049', 3)
    line({ x: -2400, z: i }, { x: 2400, z: i }, '#385049', 3)
  }
  dot(center, WORLD.highway, '#829895', false)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  for (const m of mountains) {
    for (let i = 1; i < 6; i++) dot(m.path.at(-1), i * 68, '#304b43', false)
    line(center, m, '#93aba7', 11)
    if (known.includes(m.id)) m.path.slice(1).forEach((a, i) => line(a, m.path[i], '#ffc146', 13))
    dot(m, 85, '#111f25')
    c.font = 'bold 92px barlow'
    c.fillStyle = '#ffcb5c'
    c.fillText(m.id, m.x, m.z)
  }
  for (const a of forbiddenZones) {
    dot(a, a.r, '#ff815e', false)
    line({ x: a.x - 27, z: a.z - 27 }, { x: a.x + 27, z: a.z + 27 }, '#ff815e', 9)
  }
  for (const p of pumps) dot(p, 25, '#4ef5bd')
  dot(lots[me.lot], 20, '#fff')
  c.translate(pos.x, pos.z)
  c.rotate(-pos.yaw)
  c.beginPath()
  c.moveTo(0, -65)
  c.lineTo(39, 44)
  c.lineTo(0, 23)
  c.lineTo(-39, 44)
  c.closePath()
  c.fillStyle = 'white'
  c.fill()
  canvas.onclick = (e) => {
    const b = canvas.getBoundingClientRect(),
      x = (((e.clientX - b.left) / b.width - 0.5) * 1000) / 0.21,
      z = (((e.clientY - b.top) / b.height - 0.5) * 1000) / 0.21
    const m = mountains.find((m) => Math.hypot(m.x - x, m.z - z) < 140)
    if (m) {
      choose(m)
      panel.close()
    }
  }
  panel.showModal()
}
