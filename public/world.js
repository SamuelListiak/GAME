import { terrain } from './terrain.js'
import * as T from '/three.js'
import { clamp, smooth, mix, random, abs, sin, cos, max, min } from './sim.js'
export const V = T.Vector3,
  C = T.Color,
  pi = Math.PI
export const mat = (color, roughness = 0.82, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness })
export function mesh(parent, g, m, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m.isMaterial ? m : mat(m))
  parent.add(o)
  o.position.set(x, y, z)
  o.castShadow = o.receiveShadow = true
  return o
}
const cube = new T.BoxGeometry()
export function box(parent, m, x, y, z, w, h, d) {
  const o = mesh(parent, cube, m, x, y, z)
  o.scale.set(w, h, d)
  return o
}
export function tube(parent, m, a, b, r = 0.04, n = 8) {
  const d = b.clone().sub(a)
  const o = mesh(
    parent,
    new T.CylinderGeometry(r, r, d.length(), n),
    m,
    ...a.clone().lerp(b, 0.5).toArray()
  )
  o.quaternion.setFromUnitVectors(new V(0, 1, 0), d.normalize())
  return o
}
export function label(parent, text, x, y, z, w, h, bg = '#243031', fg = '#ffffff') {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = Math.round((768 * h) / w)
  const ctx = c.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = fg
  ctx.font = 'bold ' + c.height * 0.65 + 'px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 384, c.height * 0.54, 720)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  return mesh(parent, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex }), x, y, z)
}
function noise(x, y) {
  const hash = (i, j) => {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263)
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }
  const i = Math.floor(x),
    j = Math.floor(y),
    u = smooth(0, 1, x - i),
    v = smooth(0, 1, y - j)
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v)
}
function gravel() {
  const n = 512,
    values = new Float32Array(n * n),
    data = new Uint8Array(n * n * 4),
    normal = data.slice(),
    rand = random(984)
  for (let i = 0; i < values.length; i++) {
    const x = i % n,
      y = i >> 9
    values[i] =
      0.21 * noise(x / 45, y / 45) +
      0.23 * noise(x / 9, y / 9) +
      0.26 * noise(x / 3, y / 3) +
      0.3 * rand()
  }
  for (let i = 0; i < values.length; i++) {
    const v = values[i],
      a = clamp(0.39 + v * 0.74)
    data.set([255 * a, 255 * a, 255 * a, 255], i * 4)
    normal.set(
      [
        128 + 175 * (v - values[(i + 1) % values.length]),
        128 + 175 * (v - values[(i + n) % values.length]),
        245,
        255,
      ],
      i * 4
    )
  }
  return [data, normal].map((buf) => {
    const t = new T.DataTexture(buf, n, n)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.generateMipmaps = true
    t.minFilter = T.LinearMipmapLinearFilter
    t.magFilter = T.LinearFilter
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  })
}
export function landscape(scene, route, quality = { shadow: 2048, detail: 54, range: 1 }) {
  const field = terrain(route),
    biome = route.map,
    winter = biome === 0,
    desert = biome === 1
  const rng = random(885 + route.map),
    sun = new T.DirectionalLight(0xffe6bf, 2.4),
    skyLight = new T.HemisphereLight(0xc9e1ff, 0xa69e98, 1.55)
  scene.add(sun, sun.target, skyLight)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 0.5, far: 170 })
  sun.shadow.mapSize.set(quality.shadow, quality.shadow)
  sun.shadow.bias = -0.00023
  sun.shadow.normalBias = 0.027
  scene.fog = new T.FogExp2(0xc6d8e4, 0.0032)
  const sky = mesh(
    scene,
    new T.SphereGeometry(489, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { time: { value: 0 }, storm: { value: 0 }, haze: { value: scene.fog.color } },
      vertexShader:
        'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec3 dir;uniform float time,storm;uniform vec3 haze;
    float hash(vec2 p){return fract(sin(dot(p,vec2(34.15,71.8)))*43758.5);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){vec3 v=normalize(dir);vec2 p=v.xz*2.7/max(.035,v.y+.1)+time*.009;
    float f=.5*noise(p)+.25*noise(p*2.3)+.14*noise(p*5.)+.08*noise(p*13.)+.03*noise(p*35.);
    vec3 col=mix(haze,vec3(.091,.236,.405),smoothstep(.0,.68,v.y));
    col=mix(col,vec3(.92,.93,.95),smoothstep(.39,.73,f)*smoothstep(.0,.2,v.y));
    col+=vec3(.65,.46,.25)*pow(max(0.,dot(v,normalize(vec3(-.72,.59,-.34)))),10.);
    gl_FragColor=vec4(mix(col,haze,storm),1.);
    #include <colorspace_fragment>
    }`,
    })
  )
  sky.castShadow = false
  sky.renderOrder = 10
  // Overlapping wisps drift through the valleys and are occluded by terrain.
  const mistData = new Uint8Array(128 * 64 * 4)
  for (let i = 0; i < 128 * 64; i++) {
    const u = (i % 128) / 128,
      v = Math.floor(i / 128) / 64
    const density =
      (1 - smooth(0.03, 0.5, Math.hypot(u - 0.5, v - 0.5))) *
      (0.6 * noise(u * 8, v * 6) + 0.4 * noise(u * 19, v * 13))
    mistData.set([255, 255, 255, Math.round(255 * density)], 4 * i)
  }
  const mistMap = new T.DataTexture(mistData, 128, 64)
  mistMap.magFilter = mistMap.minFilter = T.LinearFilter
  mistMap.needsUpdate = true
  const mistMaterial = new T.SpriteMaterial({
    map: mistMap,
    depthWrite: false,
    fog: false,
    transparent: true,
  })
  const banks = Array.from({ length: 29 }, (_, i) => {
    const bank = new T.Sprite(mistMaterial),
      s = i * 44 - 40
    bank.scale.set(112, 18 + sin(i) * 8, 1)
    bank.position.set(0, route.altitude(s) + 6 + cos(i) * 8, -s)
    scene.add(bank)
    return bank
  })
  const [detail, normalMap] = gravel()
  const accumulation = { value: 0 },
    wet = { value: 0 }
  const groundMat = new T.MeshStandardMaterial({
    vertexColors: true,
    map: detail,
    normalMap,
    roughnessMap: detail,
    roughness: 0.98,
  })
  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.cover = accumulation
    shader.uniforms.wet = wet
    shader.vertexShader =
      'uniform float cover; attribute vec2 surface; varying vec2 surf;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nsurf=surface; transformed.y+=cover*surf.x*.16;'
      )
    shader.fragmentShader =
      'uniform float cover,wet;varying vec2 surf;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb*(1.-wet*.35),vec3(.75,.83,.92)*sampledDiffuseColor.rgb,cover*surf.x);'
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=max(.14,roughnessFactor*(1.-wet*.42-surf.y*.62));'
        )
  }
  const chunks = [],
    rows = new Map(),
    dx = 0.25,
    ds = 0.25,
    cols = []
  for (let i = -38; i <= 38; i++) cols.push(i * dx + Math.sign(i) * max(0, abs(i) - 20) ** 2 * 0.18)
  const palette = {
    leaves: 0xa75a25,
    water: 0x5c6356,
    road: 0x57595b,
    gravel: 0xa08a70,
    rock: 0x817e79,
    sand: 0xc2aa82,
    mud: 0x603e2b,
    grass: 0x706e51,
    snow: 0xd9e8f7,
    ice: 0x91aec3,
  }
  const snowColor = new C([0xeff6ff, 0xd4a15f, 0x405336, 0x70685d, 0x51683c, 0x914622][biome])
  // All tiles share the same grid. Build its topology once.
  function grid(dx, dy) {
    const indices = []
    for (let j = dy; j <= 128; j += dy)
      for (let i = dx; i < cols.length; i += dx) {
        const id = j * cols.length + i,
          t = id - dy * cols.length
        indices.push(t - dx, t, id, id, id - dx, t - dx)
      }
    return new T.Uint16BufferAttribute(indices, 1)
  }
  const fine = grid(1, 1),
    coarse = grid(2, 4)
  // Finite differences account for the road center moving between rows.
  function normal(g, id) {
    const { position: p, normal: n } = g.attributes
    const l = id - (id % cols.length ? 1 : 0),
      r = id + (id % cols.length === cols.length - 1 ? 0 : 1)
    const a = id < cols.length ? id : id - cols.length,
      b = id + cols.length >= p.count ? id : id + cols.length
    const x = (p.getY(r) - p.getY(l)) / (p.getX(r) - p.getX(l))
    const z = (p.getY(b) - p.getY(a) - x * (p.getX(b) - p.getX(a))) / (p.getZ(b) - p.getZ(a))
    const f = 1 / Math.sqrt(1 + x * x + z * z)
    n.setXYZ(id, -x * f, f, -z * f)
  }
  function* chunk(start) {
    const count = cols.length * 129,
      g = new T.BufferGeometry(),
      pos = new Float32Array(count * 3),
      color = pos.slice(),
      uv = new Float32Array(count * 2),
      surf = uv.slice(),
      col = new C()
    const record = { g, pos, color, surf, start }
    for (const [key, buf, size] of [
      ['position', pos, 3],
      ['uv', uv, 2],
      ['color', color, 3],
      ['surface', surf, 2],
      ['normal', pos.slice(), 3],
    ])
      g.setAttribute(key, new T.BufferAttribute(buf, size))
    g.setIndex(fine)
    for (let j = 0; j <= 128; j++) {
      const s = start + j * ds,
        mid = route.center(s),
        w = route.width(s)
      const row = rows.get(s) || []
      row.push(record)
      rows.set(s, row)
      for (let i = 0; i < cols.length; i++) {
        const d = cols[i],
          x = mid + d,
          id = j * cols.length + i,
          dist = abs(d),
          h = route.height(x, s)
        const type = route.base(x, s),
          n = noise(x * 0.65, s * 0.65),
          f = noise(x * 3, s * 3)
        const edge = smooth(w - 0.85, w + 0.8, dist + n * 1.6 + f - 0.95)
        const white = clamp(
          edge * (0.86 + 0.36 * n) + smooth(0, 1, n * 0.64 + f * 0.23 + dist * 0.09 - 0.5) * 0.8
        )
        const track = 1 - smooth(0.2, 0.52, abs(abs(d + 0.12 * sin(s * 0.42)) - 0.84))
        col.set(palette[type]).multiplyScalar(0.62 + 0.52 * n + 0.25 * f)
        col.lerp(snowColor, route.bypass(x, s) ? 0 : white).multiplyScalar(1 - 0.22 * track)
        if (winter && s < 23 && dist > 2.65) col.lerp(snowColor, clamp((n - 0.42) * 2 + f * 0.6))
        col.toArray(color, id * 3)
        pos.set([x, h + 0.044 * f - 0.033 * track * +(s > 27), -s], id * 3)
        uv.set([x / 5, s / 5], id * 2)
        surf.set([1 - track * 0.54, +['ice', 'mud'].includes(type)], id * 2)
        const rut = field.rut(s, i)
        if (rut) {
          pos[id * 3 + 1] -= rut
          surf[id * 2] = 0.04
          for (let k = 0; k < 3; k++) color[id * 3 + k] *= trackShade(rut)
        }
        pos[id * 3 + 1] += 0.16 * ((i ? field.rut(s, i - 1) : 0) + field.rut(s, i + 1))
      }
      if (j % 4 === 3) yield
    }
    for (let i = 0; i < count; i++) {
      normal(g, i)
      if (i % 2048 === 2047) yield
    }
    const o = mesh(scene, g, groundMat)
    o.castShadow = false
    o.userData = { fine, coarse, start }
    chunks.push(o)
  }
  const built = new Set()
  let building
  function load(s) {
    if (!building) {
      const center = Math.floor(s / 32)
      for (let i = max(-2, center - 6); i <= min(Math.ceil(route.end / 32) + 1, center + 6); i++) {
        if (built.has(i)) continue
        building = chunk(i * 32)
        built.add(i)
        break
      }
    }
    if (!building) return
    const until = performance.now() + 1.1
    do {
      if (building.next().done) {
        building = null
        break
      }
    } while (performance.now() < until)
  }
  for (let i = -2; i <= 5; i++) {
    const tile = chunk(i * 32)
    while (!tile.next().done) {}
    built.add(i)
  }
  // Coalesce changed vertices into one upload range per attribute.
  function dirty(attr, lo, hi) {
    const range = attr.updateRanges[0],
      start = lo * attr.itemSize,
      end = (hi + 1) * attr.itemSize
    if (range) {
      const last = Math.max(range.start + range.count, end)
      range.start = Math.min(range.start, start)
      range.count = last - range.start
    } else attr.addUpdateRange(start, end - start)
    attr.needsUpdate = true
  }
  function trackShade(depth) {
    return 1 - 0.52 * min(1, depth / 0.037)
  }
  function stamp(s, i, depth, old) {
    for (const { g, pos, color, surf, start } of rows.get(s) || []) {
      const id = (s - start) * 4 * cols.length + i
      for (let j = -1; j <= 1; j++) {
        const a = (id + j) * 3
        pos[a + 1] += (depth - old) * (j ? 0.16 : -1)
        if (!j) {
          for (let k = 0; k < 3; k++) color[a + k] *= trackShade(depth) / trackShade(old)
          surf[id * 2] = 0.04
        }
      }
      const attrs = g.attributes
      dirty(attrs.position, id - 1, id + 1)
      dirty(attrs.color, id, id)
      dirty(attrs.surface, id, id)
      const lo = Math.max(0, id - 2 - cols.length),
        hi = Math.min(attrs.position.count - 1, id + 2 + cols.length)
      for (let j = id - cols.length; j <= id + cols.length; j += cols.length)
        if (j >= 0 && j < attrs.position.count) for (let k = j - 2; k <= j + 2; k++) normal(g, k)
      dirty(attrs.normal, lo, hi)
    }
  }
  const { obstacles, anchors, trees, rocks, sample } = field
  const ridgeMat = new T.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    map: detail,
    side: T.DoubleSide,
  })
  function peak(x, z, y, height, rad) {
    const pts = [],
      uv = [],
      colors = [],
      idx = [],
      N = 46,
      seed = rng() * 60
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * 2 - 1,
          b = (j / N) * 2 - 1,
          r = Math.hypot(a, b),
          u = a + seed,
          v = b + seed
        const crags =
          (noise(u * 6, v * 6) - 0.5) * 0.26 +
          (noise(u * 15, v * 15) - 0.5) * 0.13 +
          (noise(u * 39, v * 39) - 0.5) * 0.069
        const h = 1 - r * 1.16 + crags + 0.06 * sin(Math.atan2(a, b) * 12) * min(1, r * 7)
        pts.push(a * rad, h * height, b * rad * 1.14)
        uv.push(a * 4, b * 4)
        const t = pts.length / 3 - 1
        if (i && j) idx.push(t - N - 2, t - 1, t, t - N - 2, t, t - N - 1)
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    const norm = g.attributes.normal
    for (let i = 0; i < norm.count; i++) {
      const h = pts[i * 3 + 1] / height
      const c = new C(desert ? 0x9b5934 : 0x394550).lerp(
        snowColor,
        smooth(0.33, 0.69, norm.getY(i) + 0.52 * h + (rng() - 0.5) * 0.33 - 0.19)
      )
      colors.push(c.r, c.g, c.b)
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    mesh(scene, g, ridgeMat, x, y, z).castShadow = false
  }
  for (let i = -1; i < 10; i++)
    for (const side of [-1, 1])
      peak(
        side * (166 + rng() * 110),
        -i * 140,
        route.altitude(i * 140) - 25,
        desert ? 24 + rng() * 30 : 85 + rng() * 90,
        121
      )
  peak(-111, -252, 0, 86, 76)
  peak(108, -237, 0, 88, 69)
  peak(0, 196, 0, 115, 155)
  peak(0, -route.end - 194, route.altitude(route.end), 130, 162)
  const snow = mat(0xe4eff7),
    bark = mat(0x493729),
    pine = mat(0x193a35),
    stone = mat(0x626568)
  const posts = [],
    batches = [],
    gravelBits = []
  for (let s = 20; s < route.end; s += 14)
    for (const side of [-1, 1]) {
      const x = route.center(s) + side * (route.width(s) + 0.14)
      posts.push([x, route.height(x, s), -s, 1, 0])
    }
  for (const { x, s, r, low } of field.logs) {
    const h = route.height(x, s)
    tube(scene, bark, new V(x - r, h, -s), new V(x + r, h + 0.045, -s), low * 0.78)
  }
  for (const z of route.hazards) {
    const s = z - 32,
      x = route.center(s) + 3.6,
      y = route.height(x, s)
    box(scene, bark, x, y + 0.77, -s, 0.12, 1.65, 0.12)
    label(scene, 'DETOUR  ↗', x, y + 1.48, -s + 0.08, 2.1, 0.46, '#244632', '#e7eccf')
  }
  function batch(items, g, m, scale, shift) {
    items.sort((a, b) => a[2] - b[2])
    const dummy = new T.Object3D()
    for (let i = 0; i < items.length; i += 45) {
      const list = items.slice(i, i + 45),
        o = new T.InstancedMesh(g, m, list.length)
      list.forEach(([x, y, z, h, rot], j) => {
        dummy.position.set(x, y + shift * h, z)
        dummy.scale.set(...scale).multiplyScalar(h)
        dummy.rotation.y = rot
        dummy.updateMatrix()
        o.setMatrixAt(j, dummy.matrix)
      })
      o.castShadow = o.receiveShadow = items !== gravelBits && items !== plants
      scene.add(o)
      batches.push([o, -list[0][2], -list.at(-1)[2], items === gravelBits ? 42 : 102])
    }
  }
  function branches(cap) {
    const pos = []
    for (let j = 0; j < 10; j++) {
      const y = 0.13 + j * 0.087,
        r = (1 - y) * 0.205 + 0.012
      for (let i = 0; i < 8; i++) {
        const a = (i * pi) / 4 + j * 2,
          l = r * (0.69 + rng() * 0.46) * (cap ? 0.91 : 1),
          b = y + (rng() - 0.5) * 0.08 + (cap ? 0.024 : 0)
        const tip = [sin(a) * l, b, cos(a) * l],
          top = [0, y + 0.159, 0]
        for (const k of [-1, 1]) {
          const side = [sin(a + k * 0.38) * l * 0.66, b + 0.013, cos(a + k * 0.38) * l * 0.66]
          pos.push(...top, ...tip, ...side)
        }
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.computeVertexNormals()
    return g
  }
  const gust = { value: 0 },
    windTime = { value: 0 }
  function sway(shader) {
    shader.uniforms.wind = gust
    shader.uniforms.clockTime = windTime
    shader.vertexShader =
      'uniform float wind,clockTime;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
    transformed.x+=.048*wind*pow(max(0.,position.y),2.)*sin(clockTime*2.+instanceMatrix[3].x);
    #include <project_vertex>`
      )
  }
  const plants = [],
    shrubs = []
  for (let i = 0; i < 2300; i++) {
    const s = rng() * route.end,
      side = rng() > 0.5 ? 1 : -1
    const x =
      route.center(s) + side * (route.width(s) + 0.35 + rng() * 6 + (side > 0 ? route.fork(s) * 6 : 0))
    const item = [x, route.height(x, s), -s, 0.15 + rng() * 0.57, rng() * 6]
    if (i % 7 === 0) shrubs.push(item)
    if (!desert || i % 8 === 0) plants.push(item)
  }
  const leaves = mat([0x576954, 0x99894a, 0x50672d, 0x667041, 0x628345, 0xbc6224][biome])
  leaves.map = detail
  leaves.normalMap = normalMap
  leaves.onBeforeCompile = sway
  batch(plants, new T.ConeGeometry(0.16, 1, 4), leaves, [1, biome === 4 ? 2 : 1, 1], 0.38)
  batch(shrubs, new T.DodecahedronGeometry(1), leaves, [1.22, 0.96, 1.15], 0.54)
  bark.map = detail
  bark.normalMap = normalMap
  pine.onBeforeCompile = sway
  snow.side = pine.side = T.DoubleSide
  batch(trees, new T.CylinderGeometry(0.008, 0.022, 0.91, 6), bark, [1, 1, 1], 0.31)
  // Fresh powder raises the caps above the darker rock and pine layers.
  snow.onBeforeCompile = (shader) => {
    shader.uniforms.cover = accumulation
    shader.vertexShader =
      'uniform float cover;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      transformed.y+=cover*.019;
      transformed.xz*=1.+cover*.057;`
      )
  }
  if (winter || biome === 3) batch(trees, branches(false), pine, [1, 1, 1], 0)
  else if (desert) {
    const cactus = mat(0x47604a)
    batch(trees, new T.CylinderGeometry(0.048, 0.06, 1, 7), cactus, [1, 0.65, 1], 0.3)
    batch(
      trees,
      new T.CylinderGeometry(0.033, 0.043, 0.43, 6).rotateZ(0.8).translate(0.13, 0, 0),
      cactus,
      [1, 1, 1],
      0.32
    )
  } else {
    const canopy = new T.DodecahedronGeometry(0.28)
    batch(trees, canopy, leaves, [1, 1.17, 1], 0.78)
    const boughs = new T.CylinderGeometry(0.01, 0.027, 0.41, 5).rotateZ(0.65).translate(-0.11, 0, 0)
    batch(trees, boughs, bark, [1, 1, 1], 0.51)
    const crowns = mat(biome === 5 ? 0xe59a33 : biome === 4 ? 0x345f4a : 0x284828)
    crowns.map = detail
    crowns.normalMap = normalMap
    crowns.onBeforeCompile = sway
    batch(trees, new T.IcosahedronGeometry(0.22).translate(-0.19, 0, 0), crowns, [1, 1, 1], 0.68)
  }
  if (winter) batch(trees, branches(true), snow, [1, 1, 1], 0)
  batch(rocks, new T.DodecahedronGeometry(1, 0), stone, [1, 0.83, 0.86], 0.04)
  if (winter) batch(rocks, new T.DodecahedronGeometry(1, 0), snow, [0.93, 0.53, 0.78], 0.4)
  batch(posts, cube, bark, [0.11, 1.12, 0.11], 0.48)
  batch(posts, cube, mat(0xff9d14), [0.119, 0.32, 0.119], 0.86)
  for (let i = 0; i < 6300; i++) {
    const s = rng() * (route.end + 16) - 10,
      x = route.center(s) + (rng() - 0.5) * route.width(s) * 2
    if (s < 28 && abs(x) < 2) continue
    gravelBits.push([x, route.height(x, s), -s, 0.025 + rng() ** 3 * 0.14, rng() * pi])
  }
  batch(gravelBits, new T.DodecahedronGeometry(0.85), stone, [1, 0.61, 0.8], 0.01)
  const events = field.hazards.map((h) => {
    if (h.kind === 'flood') return null
    const o =
      h.kind === 'tree'
        ? mesh(scene, new T.CylinderGeometry(0.22, 0.31, 3.8, 8), bark)
        : mesh(
            scene,
            new T.DodecahedronGeometry(1),
            h.kind === 'drift' ? snow : h.kind === 'slide' ? stone : mat(desert ? 0xc99c60 : 0x54392c)
          )
    return o
  })
  const pools = field.rivers.map((z) => {
    const g = new T.PlaneGeometry(26, 30, 44, 54)
    const o = mesh(
      scene,
      g,
      new T.MeshStandardMaterial({
        roughness: 0.22,
        metalness: 0.18,
        vertexColors: true,
        transparent: true,
        opacity: 0.8,
        side: T.DoubleSide,
        normalMap,
      })
    )
    o.castShadow = false
    o.frustumCulled = false
    g.setAttribute('color', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3))
    const positions = g.attributes.position
    const baseY = new Float32Array(positions.count)
    for (let i = 0; i < positions.count; i++) {
      const d = ((i % 45) / 44 - 0.5) * 26,
        s = z + (Math.floor(i / 45) / 54 - 0.5) * 30,
        x = route.center(s) + d
      baseY[i] = route.height(x, s)
      positions.setXYZ(i, x, baseY[i], -s)
    }
    return { z, o, g, baseY, last: -1 }
  })
  const boats = []
  function streams(p, t, cars) {
    for (const pool of pools) {
      const { z, o, g, baseY } = pool
      o.visible = abs(z - p.s) < 125
      if (!o.visible || t - pool.last < (abs(z - p.s) > 32 ? 0.15 : 0.033)) continue
      pool.last = t
      boats.length = 0
      for (const q of cars.values()) if (abs(q.s - z) < 19 && abs(q.speed) > 0.2) boats.push(q)
      const { position, color } = g.attributes
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i),
          s = -position.getZ(i)
        const depth = field.river(x, s),
          ice = winter && !field.broken.has(field.cell(x, s))
        let wake = 0
        if (depth > 0.05 && !ice)
          for (const car of boats) {
            const dist = Math.hypot(x - car.x, s - car.s)
            if (dist < 5)
              wake += 0.08 * sin(9 * dist - 10 * t) * min(1, abs(car.speed) / 5) * (1 - dist / 5)
          }
        const wave = 0.03 * sin(x * 3 + s * 4 - t * 5) + 0.011 * cos(x * 8 + s * 3 - t * 8)
        const y = depth < 0.015 ? -0.21 : ice ? 0.053 : depth * (winter ? 0.09 : 1) + wake + wave
        position.setY(i, baseY[i] + y)
        const foam = wave > 0.025 || wake > 0.016 ? 0.26 : 0
        if (ice) color.setXYZ(i, 0.39, 0.62, 0.75)
        else color.setXYZ(i, 0.074 + foam, 0.151 + foam, 0.143 + foam)
      }
      position.needsUpdate = color.needsUpdate = true
      g.computeVertexNormals()
    }
  }
  const stormColor = new C(desert ? 0xba8151 : 0x879aab),
    sunOffset = new V(-44, 54, 24),
    iceColor = new C(0xffffff),
    frost = new C(0xa6bac8),
    pale = new C(0xc1cfdd)
  function update(p, air, dt, t, cars) {
    load(p.s)
    for (const [o, hi, lo, range] of batches)
      o.visible = lo < p.s + range * quality.range && hi > p.s - range * quality.range
    for (const o of chunks) {
      const dist = abs(o.userData.start + 16 - p.s)
      o.visible = dist < 155
      o.geometry.index = dist < quality.detail ? o.userData.fine : o.userData.coarse
    }
    gust.value = air.wind
    windTime.value = t
    wet.value = field.wet
    accumulation.value = field.cover
    streams(p, t, cars)
    events.forEach((o, i) => {
      if (!o) return
      const event = field.hazards[i]
      o.visible = event.active && abs(p.s - event.s) < 115
      if (!o.visible) return
      const h = route.height(event.x, event.s)
      o.position.set(event.x, h + 0.13, -event.s)
      if (event.kind === 'tree') o.rotation.z = 1.57 * smooth(0, 3, event.age)
      else if (event.kind === 'slide') o.rotation.z = -min(4, event.age) * 2.1
      else o.scale.set(2.6, event.kind === 'trap' ? 0.025 : 0.31, 3)
    })
    const storm = air.fog * 0.82
    scene.fog.density = 0.0034 + 0.005 * air.fog + 0.019 * air.fog ** 4
    scene.fog.color.set(desert ? 0xf8dfb0 : biome === 5 ? 0xe1c8b0 : 0xd2dfe8).lerp(stormColor, storm)
    sun.color.set(desert ? 0xffce88 : biome === 5 ? 0xffbf79 : 0xffe6bf)
    mistMaterial.opacity = 0.12 + 0.59 * air.fog
    mistMaterial.color.copy(scene.fog.color)
    banks.forEach((bank, i) => {
      bank.visible = abs(bank.position.z + p.s) < 215
      bank.position.x = sin(i * 13.72 + t * 0.049) * 64 + sin(t * 0.19) * air.wind * 9
    })
    sky.position.set(p.x, p.y, -p.s)
    sky.material.uniforms.time.value = t
    sky.material.uniforms.storm.value = storm
    sun.position.copy(sky.position).add(sunOffset)
    sun.target.position.copy(sky.position)
    sun.intensity = 2.65 * (1 - storm)
    skyLight.intensity = 1.86 - storm * 0.55
    snow.color.set(0xdce9f5).lerp(iceColor, accumulation.value)
    pine.color.set(0x193a35).lerp(frost, accumulation.value * 0.58)
    stone.color.set(0x626568).lerp(pale, accumulation.value * 0.52)
  }
  function shadows() {
    if (sun.shadow.mapSize.x === quality.shadow) return
    sun.shadow.map?.dispose()
    sun.shadow.map = null
    sun.shadow.mapSize.set(quality.shadow, quality.shadow)
  }
  return { update, sample, stamp, anchors, obstacles, field, shadows }
}
