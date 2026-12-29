import { mountains, lots, pumps, forbiddenZones } from '../shared/world.js'
import { CFG, RACE } from '../shared/config.js'
import { biome, lakes, rivers, roads, noise, meadow } from '../shared/wilderness.js'
import { buildings, fields } from '../shared/village.js'
const atlas = () => mountains.filter((m) => m.id <= 11)
const ink = (id) => (id < 4 ? '#64cf8a' : id < 7 ? '#ffaf50' : id < 10 ? '#ff745d' : '#ebf3ff')
const X = (x) => 500 + x / 11,
  Z = (z) => 928 + z / 11
let base
export function showMap(panel, me, profile, choose) {
  const known = profile.discovered || []
  const pos = me.foot || me.s
  const visible = atlas()
  const rows = visible
    .map((m) => {
      const best = profile.records[m.id]
      const detail = best
        ? RACE.medals[best.medal] + ' · ' + best.seconds.toFixed(1) + ' s'
        : CFG.rewards[m.id - 1] + ' $'
      return `<button data-id="${m.id}" title="Zlato do ${CFG.gold[m.id - 1]} s · ${m.rise} m prevýšenie">
     <span style="color:${ink(m.id)}">${String(m.id).padStart(2, '0')}</span>
     <span>${m.name} ${known.includes(m.id) ? '✓' : ''}</span><small>${detail}</small></button>`
    })
    .join('')
  panel.innerHTML = `<div class="row between"><h2>Mapa pohoria</h2><button id="close">Zavrieť · M</button></div>
  <div class="map"><canvas width="1000" height="1000"></canvas>
  <div class="list"><div class="grid"><button id="home">Moja garáž</button><button id="pump">Benzínka</button></div>${rows}</div></div>
  <p>✓ Objavený chodník　 ⊘ Zákaz navijaka　 ⌂ Dedina　 ▲ Tvoja poloha</p>`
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
        choose(visible[b.dataset.id - 1])
        panel.close()
      })
  )
  const canvas = panel.querySelector('canvas'),
    c = canvas.getContext('2d')
  if (!base) base = paintAtlas(visible)
  c.drawImage(base, 0, 0)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = 'bold 26px barlow, sans-serif'
  for (const m of visible) {
    if (known.includes(m.id)) {
      drawPath(c, m.path, '#162729', 8)
      drawPath(c, m.path, '#f9d377', 4)
      const zone = forbiddenZones[m.id - 1],
        x = X(zone.x),
        z = Z(zone.z)
      circle(c, x, z, 9, '#b2332b')
      drawPath(
        c,
        [
          { x: zone.x - 68, z: zone.z - 68 },
          { x: zone.x + 68, z: zone.z + 68 },
        ],
        '#ffe7ce',
        3
      )
    }
    const x = X(m.x),
      z = Z(m.z)
    circle(c, x, z, 25, '#142527')
    circle(c, x, z, 21, ink(m.id))
    c.fillStyle = '#192725'
    c.fillText(m.id, x, z)
  }
  if (me.run?.id !== 12 && !me.inPass && Math.abs(pos.x) < 5470 && Z(pos.z) > 0 && Z(pos.z) < 1000) {
    c.translate(X(pos.x), Z(pos.z))
    c.rotate(-pos.yaw)
    c.beginPath()
    c.moveTo(0, -22)
    c.lineTo(15, 17)
    c.lineTo(0, 10)
    c.lineTo(-15, 17)
    c.closePath()
    c.strokeStyle = '#142527'
    c.lineWidth = 6
    c.stroke()
    c.fillStyle = '#fff'
    c.fill()
  }
  canvas.onclick = (e) => {
    const b = canvas.getBoundingClientRect(),
      x = ((e.clientX - b.left) / b.width) * 1000,
      z = ((e.clientY - b.top) / b.height) * 1000
    const m = visible.find((m) => Math.hypot(X(m.x) - x, Z(m.z) - z) < 33)
    if (m) {
      choose(m)
      panel.close()
    }
  }
  panel.showModal()
}

// A slightly enlarged village symbol keeps the three rows legible at map scale.
function villageSymbol(c) {
  c.save()
  c.translate(X(0),Z(0))
  c.scale(.72,.58)
  c.fillStyle='#a5a366'
  c.beginPath()
  c.roundRect(-119,-56,238,105,19)
  c.fill()
  for(const {x,z,w,d} of fields){
    c.fillStyle='#b88d4b'
    c.fillRect(x-w/2,z-d/2,w,d)
    c.fillStyle='#e7c475'
    for(let i=1;i<d;i+=4)c.fillRect(x-w/2,z-d/2+i,w,1.8)
  }
  c.fillStyle='#f0daa4'
  c.fillRect(-119,-4,238,8)
  c.fillRect(-69,-31,138,6)
  c.fillRect(-3,-56,6,73)
  for(const x of [-65,66])c.fillRect(x-2,-30,4,30)
  for(const {x,z,w=12,d=11,style=0} of [...buildings,...lots,...pumps]){
    c.fillStyle='#54382a'
    c.fillRect(x-w/2-1,z-d/2-1,w+2,d+4)
    c.fillStyle=style===4?'#5c6872':'#a6422e'
    c.fillRect(x-w/2,z-d/2,w,d)
    c.fillStyle=style===4?'#93a5b1':'#ed8853'
    c.fillRect(x-w/2,z-d/2,w,d*.46)
  }
  c.restore()
}
function circle(c, x, z, r, color) {
  c.beginPath()
  c.arc(x, z, r, 0, 2 * Math.PI)
  c.fillStyle = color
  c.fill()
}
function drawPath(c, line, color, w) {
  c.beginPath()
  for (const p of line) c.lineTo(X(p.x), Z(p.z))
  c.strokeStyle = color
  c.lineWidth = w
  c.stroke()
}
// Cartography is based solely on public trailheads, never streamed terrain.
function paintAtlas(visible) {
  const bg = document.createElement('canvas')
  bg.width = bg.height = 1000
  const c = bg.getContext('2d')
  const palette = {
    alpine: [137, 170, 184],
    desert: [195, 147, 85],
    canyon: [129, 89, 68],
    forest: [40, 83, 68],
    blossom: [126, 73, 81],
  }
  // Paint a shaded relief from public biomes. Do not query terrainAt here,
  // even when a temporary mountain survey happens to be loaded.
  const tile = document.createElement('canvas'),
    n = 500
  tile.width = tile.height = n
  const ctx = tile.getContext('2d'),
    image = ctx.createImageData(n, n)
  const { sin, cos } = Math
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i - 250) * 22,
        z = (j - 464) * 22,
        region = biome(x, z),
        q = noise(i, j)
      const rgb = palette[region],
        k = (i + j * n) * 4
      const hill = sin(x * 0.009 + z * 0.004 + sin(z * 0.006)) * cos(z * 0.011 - x * 0.002)
      const shade = 0.91 + 0.115 * hill + 0.066 * cos(x * 0.021 - z * 0.017) + 0.22 * (q - 0.5)
      const gold = meadow(x, z) && region === 'forest' ? 22 : 0
      const bloom = region === 'blossom' && q > 0.68 ? 83 : 0
      image.data[k] = shade * rgb[0] + gold + bloom
      image.data[k + 1] = shade * rgb[1] + gold * 0.71 + bloom * 0.65
      image.data[k + 2] = shade * rgb[2] + bloom * 0.79
      image.data[k + 3] = 255
    }
  ctx.putImageData(image, 0, 0)
  c.drawImage(tile, 0, 0, 1000, 1000)
  c.save()
  c.filter = 'blur(8px)'
  c.globalAlpha = 0.54
  c.drawImage(tile, 0, 0, 1000, 1000)
  c.restore()
  c.lineJoin = c.lineCap = 'round'
  for (const m of visible) {
    const summit = m.path.at(-1)
    for (let k = 9; k >= 1; k--) {
      c.beginPath()
      for (let j = 0; j <= 96; j++) {
        const a = (j * Math.PI) / 48,
          r = (7 * k + 3) * (1 + 0.12 * Math.sin(a * 7 + m.id) + 0.05 * Math.cos(a * 13))
        c.lineTo(X(summit.x) + Math.cos(a) * r, Z(summit.z) + Math.sin(a) * r * 1.12)
      }
      c.fillStyle = m.id > 9 ? '#f4fcff3d' : '#efdeb312'
      c.fill()
      c.strokeStyle = '#f3f5d834'
      c.lineWidth = 1.5
      c.stroke()
    }
  }
  for (const l of lakes) {
    c.beginPath()
    for (let j = 0; j <= 100; j++) {
      const a = (j * Math.PI) / 50,
        r = 1 + 0.06 * Math.sin(7 * a) + 0.044 * Math.cos(13 * a)
      c.lineTo(X(l.x + l.rx * r * Math.cos(a)), Z(l.z + l.rz * r * Math.sin(a)))
    }
    c.fillStyle = '#165477'
    c.fill()
    c.strokeStyle = '#70b9bc'
    c.stroke()
  }
  for (const { line } of rivers) drawPath(c, line, '#5599b7', 5.5)
  for (const road of roads) {
    drawPath(c, road, '#202d2e', 7)
    drawPath(c, road, '#dfbd8b', 3.3)
  }
  villageSymbol(c)
  c.textAlign = 'center'
  c.fillStyle = '#fbecd4'
  c.font = 'bold 19px barlow, sans-serif'
  c.fillText('RIDGELINE', 500, 976)
  c.fillText('N', 953, 47)
  c.beginPath()
  c.moveTo(953, 56)
  c.lineTo(964, 96)
  c.lineTo(953, 86)
  c.lineTo(942, 96)
  c.fill()
  return bg
}
