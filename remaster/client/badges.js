// TR-economy-001 / TR-crew-001 • a shared insignia for the medal screen and both world labels.
import * as T from 'three'

const ink = '#0c1c25',
  cream = '#fff8e2'
const palette = [
  '#ffda28',
  '#94d972',
  '#59dafa',
  '#ef8951',
  '#ff6158',
  '#ce9eff',
  '#f79d43',
  '#84e4ad',
  '#ff7969',
  '#8bb7ff',
  '#b3f5ff',
  '#ffdb62',
]
const metal = [
  null,
  ['#ffdbab', '#d88e50', '#693718'],
  ['#ffffff', '#cce3f2', '#677784'],
  ['#fff6b8', '#ffcb3d', '#99600f'],
]
const sprites = new Map()
const shield = 'M50 2 89 16 93 47 82 77 50 98 18 77 7 47 11 16Z'
const glyphs = [
  // Maple, roots, three streams
  'M50 17 58 31 66 27 63 44 76 35 74 43 82 45 67 57 70 63 53 60 52 68 48 68 47 60 30 63 33 57 18 45 26 43 24 35 37 44 34 27 42 31Z',
  'M50 17 65 34 59 34 72 49 55 49 55 53 69 57 77 66 62 60 59 65 50 58 41 65 38 60 23 66 31 57 45 53 45 49 28 49 41 34 35 34Z',
  'M21 39 38 24 48 32 59 20 79 39 59 30 49 40 38 34Z M23 44Q31 38 42 44T62 44Q69 40 77 43L77 50Q70 47 62 51T42 51Q32 46 23 51Z M27 55Q36 51 44 55T62 55L73 54 68 61Q54 66 44 62T31 62Z',
  // Basalt cliffs, the spire, winding pass
  'M22 61 24 44 36 34 36 61Z M40 61 40 27 58 19 58 61Z M62 61 62 31 74 38 78 61Z',
  'M20 61 38 37 42 41 55 17 80 61 63 52 55 31 51 46 56 50 46 61 38 51 31 61Z',
  'M42 20 64 20 68 27 38 37Q37 39 42 39H66Q79 40 72 50L50 64H26L60 47H38Q19 45 30 34L56 25H38Z',
  // Switchback, caldera, stonefall
  'M18 45 39 21 51 21 30 45 44 61 32 61Z M43 45 64 21 76 21 55 45 69 61 57 61Z',
  'M20 28 33 34 39 48 50 54 61 48 67 34 80 28 73 49 61 61 50 65 39 61 27 49Z M50 20 61 34 50 47 39 34Z',
  'M23 33 36 21 52 27 50 42 31 48Z M56 33 70 30 81 42 74 53 54 49Z M44 54 58 51 68 60 46 65 33 59Z',
  // Suspension bridge, ice
  'M22 28H28V34Q50 56 72 34V28H78V61H72V54H28V61H22Z M28 39V49H38V46Z M41 47V49H59V47Z M62 46V49H72V39Z',
  'M50 16 55 26 50 33 45 26Z M48 30H52V51H48Z',
  // Twin summit wings
  'M7 25 36 33 44 46 28 40 40 54 18 44 35 62 17 53 8 40 22 44Z M93 25 64 33 56 46 72 40 60 54 82 44 65 62 83 53 92 40 78 44Z M50 15 62 35 50 61 38 35Z',
]

function canvas(w, h = w) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function alloy(ctx, medal) {
  const g = ctx.createLinearGradient(0, 8, 66, 100)
  const [hi, mid, lo] = metal[medal]
  for (const [t, color] of [
    [0, mid],
    [0.2, hi],
    [0.46, mid],
    [0.53, lo],
    [0.77, hi],
    [1, mid],
  ])
    g.addColorStop(t, color)
  return g
}

function emblem(ctx, id) {
  const icon = new Path2D(glyphs[id - 1])
  ctx.fillStyle = palette[id - 1]
  if (id === 11) {
    ctx.save()
    ctx.translate(50, 41)
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3)
      ctx.translate(-50, -41)
      ctx.fill(icon)
      ctx.translate(50, 41)
    }
    ctx.restore()
  } else ctx.fill(icon, 'evenodd')
}

function crown(ctx) {
  const g = ctx.createLinearGradient(16, 25, 78, 56)
  ;['#68f3ff', '#888dff', '#ff81cf', '#fffcc1', '#ffbf24', '#f56f30'].forEach((col, i) =>
    g.addColorStop(i / 5, col)
  )
  const shape = new Path2D(glyphs[11])
  ctx.strokeStyle = '#ffdd70'
  ctx.lineWidth = 2
  ctx.stroke(shape)
  ctx.fillStyle = g
  ctx.fill(shape)
  ctx.fillStyle = ink
  ctx.fill(new Path2D('M50 26 56 36 50 48 44 36Z'))
  ctx.fillStyle = cream
  ctx.fill(
    new Path2D(
      'M50 28 53 35 50 43 47 35Z M70 14 72 19 77 21 72 23 70 28 68 23 63 21 68 19Z M30 14 32 19 37 21 32 23 30 28 28 23 23 21 28 19Z'
    )
  )
}

function icon(id, medal) {
  const key = id * 4 + medal
  if (sprites.has(key)) return sprites.get(key)
  const c = canvas(256),
    ctx = c.getContext('2d')
  ctx.scale(2.56, 2.56)
  ctx.lineJoin = 'round'
  const border = new Path2D(shield)
  ctx.strokeStyle = ink
  ctx.lineWidth = 3
  ctx.stroke(border)
  ctx.fillStyle = alloy(ctx, medal)
  ctx.fill(border)
  ctx.save()
  ctx.translate(50, 50)
  ctx.scale(0.86, 0.86)
  ctx.translate(-50, -50)
  ctx.fillStyle = ink
  ctx.fill(border)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = cream
  ctx.stroke(border)
  ctx.restore()
  if (id === 12) crown(ctx)
  else emblem(ctx, id)
  ctx.fillStyle = cream
  ctx.font = '900 15px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(String(id).padStart(2, '0'), 50, 81)
  for (let i = 0; i < medal; i++) {
    const x = 50 + (i - (medal - 1) / 2) * 5
    ctx.fillRect(x - 1.6, 84, 3.2, 2)
  }
  sprites.set(key, c)
  return c
}

/** A fresh DOM element, so mounting the same award twice cannot move another UI's image. */
export function badgeCanvas(id, medal) {
  const c = canvas(256)
  c.getContext('2d').drawImage(icon(Number(id), Number(medal)), 0, 0)
  return c
}

function materialMap(c) {
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function strip(awards) {
  const size = Math.min(192, Math.floor(1024 / awards.length))
  const c = canvas(size * awards.length, size),
    ctx = c.getContext('2d')
  awards.forEach(([id, m], i) => ctx.drawImage(icon(Number(id), m), i * size, 0, size, size))
  return c
}

function decal(car, row, count) {
  const size = Math.min(0.15, 1.39 / count)
  const print = new T.Mesh(
    new T.PlaneGeometry(size * count, size),
    new T.MeshBasicMaterial({
      map: materialMap(row),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  )
  print.position.copy(car.userData.sticker)
  car.add(print)
  return print
}

function nameplate(name, row, count, me) {
  const badgeSize = Math.min(76, Math.floor(624 / count))
  const height = row ? badgeSize + 68 : 64
  const w = Math.min(600, Math.max(164, 48 + name.length * 26))
  const c = canvas(Math.max(w, row ? badgeSize * count : 0), height),
    ctx = c.getContext('2d')
  const x = (c.width - w) / 2,
    y = height - 60
  ctx.fillStyle = 'rgba(9,24,27,.85)'
  ctx.beginPath()
  ctx.roundRect(x, y, w, 56, 11)
  ctx.fill()
  ctx.fillStyle = me ? '#ffc146' : '#c3eeed'
  ctx.fillRect(x + 5, y + 11, 6, 34)
  ctx.fillStyle = 'white'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.font = '700 36px barlow, sans-serif'
  ctx.fillText(name, c.width * 0.5 + 4, y + 29, w - 35)
  if (row) ctx.drawImage(row, (c.width - count * badgeSize) / 2, 0, count * badgeSize, badgeSize)
  const tag = new T.Sprite(
    new T.SpriteMaterial({ map: materialMap(c), sizeAttenuation: false, depthWrite: false })
  )
  tag.center.set(0.5, 0)
  tag.scale.set(c.width / 2550, height / 2550, 1)
  return tag
}

function remove(marker) {
  if (!marker) return
  marker.removeFromParent()
  marker.material.map.dispose()
  marker.material.dispose()
  if (marker.isMesh) marker.geometry.dispose()
}

export function displayAwards(car, stickers) {
  const awards = Object.entries(stickers || {}).filter(([id, m]) => id >= 1 && id <= 12 && metal[m])
  const row = awards.length ? strip(awards) : null
  const print = row && car.userData.badgeRail ? decal(car, row, awards.length) : null
  return { row, print, count: awards.length, release: () => remove(print) }
}

/** Keep label textures stable until the avatar switches seats or a medal changes. */
export function badges(scene) {
  const cache = new Map()
  return function update(players, me, camera, actors) {
    for (const [name, old] of cache) {
      if (actors.get(name)?.car === old.car) continue
      old.release()
      remove(old.label)
      cache.delete(name)
    }
    for (const p of players) {
      const actor = actors.get(p.name)
      if (!actor) continue
      let record = cache.get(p.name)
      if (!record) {
        record = { car: actor.car, ...displayAwards(actor.car, p.car.stickers) }
        cache.set(p.name, record)
      }
      const foot = !!p.foot
      if (foot !== record.foot) {
        remove(record.label)
        record.label = nameplate(p.name, foot ? null : record.row, record.count, p.name === me.name)
        record.foot = foot
        scene.add(record.label)
      }
      const tag = record.label
      tag.position.copy(foot ? actor.doll.position : actor.car.position)
      tag.position.y += foot ? 2.05 : 2.43
      const d = camera.position.distanceTo(tag.position)
      tag.visible = d < 95 && !(foot && p.name === me.name)
      tag.material.opacity = Math.min(1, Math.max(0, (95 - d) / 25))
    }
  }
}
