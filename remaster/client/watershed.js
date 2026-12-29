import * as T from 'three'
import { lakes, rivers, falls, noise, waterAt } from '../shared/wilderness.js'

// Shallow teal shore, darker channels, whitewater where the river drops.
export function watershed(scene, software) {
  const clock = { value: 0 }
  const water = new T.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.23,
    metalness: 0.18,
    transparent: true,
    opacity: 0.91,
    depthWrite: false,
  })
  water.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = clock
    shader.vertexShader =
      'varying vec3 streamPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      streamPoint=position;
      transformed.y+=.045*sin(position.z*.46+position.x*.75);
    `
      )
    shader.fragmentShader =
      'varying vec3 streamPoint;uniform float seconds;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      #include <color_fragment>
      vec2 p=streamPoint.xz;
      float current=sin(p.x*.31+1.6*seconds)+sin(p.y*.82-seconds*2.);
      float ripple=sin(2.4*p.x+7.*p.y+current+seconds*2.7)*sin(p.y*3.2+seconds*.74);
      float froth=smoothstep(.78,.97,ripple);
      diffuseColor.rgb+=vec3(.023,.055,.061)*current*.32+vec3(.3,.4,.43)*froth;
    `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      #include <normal_fragment_maps>
      normal=normalize(normal+vec3(.087*sin(current*4.),.058*ripple,.076*cos(3.*current)));
    `
        )
  }
  const shores = []
  function patch(positions, indices, colors) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const o = new T.Mesh(g, water)
    scene.add(o)
    shores.push(o)
  }
  const deep = new T.Color('#0d4966'),
    shallow = new T.Color('#4aaea2'),
    white = new T.Color('#a9dfe0')
  for (const l of lakes) {
    const pos = [l.x, l.y, l.z],
      indices = [],
      colors = deep.toArray()
    for (let i = 0; i < 144; i++) {
      const angle = (Math.PI * i) / 72
      const x = l.rx * Math.cos(angle),
        z = l.rz * Math.sin(angle)
      let r = 0.85
      while (r < 1.16 && waterAt(l.x + r * x, l.z + r * z)?.d < 1) r += 0.006
      for (const f of [0.68, 0.94, 1]) {
        pos.push(l.x + x * f * r, l.y, l.z + z * f * r)
        colors.push(...(f === 1 ? shallow : f === 0.94 ? new T.Color('#247d85') : deep).toArray())
      }
      const a = i * 3 + 1,
        b = ((i + 1) % 144) * 3 + 1
      indices.push(0, b, a)
      for (let j = 0; j < 2; j++) indices.push(a + j, b + j, b + j + 1, a + j, b + j + 1, a + j + 1)
    }
    patch(pos, indices, colors)
  }
  for (const { line, width } of rivers)
    for (let start = 0; start < line.length - 1; start += 48) {
      const pos = [],
        indices = [],
        colors = []
      for (let i = start; i <= Math.min(start + 48, line.length - 1); i++) {
        const a = line[Math.max(0, i - 1)],
          p = line[i],
          b = line[Math.min(i + 1, line.length - 1)]
        const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
        const steep = Math.abs(b.y - a.y) / len > 0.28
        for (const d of [-1.04, -0.78, 0, 0.78, 1.04]) {
          const v = (width * d) / len
          pos.push(p.x + (b.z - a.z) * v, p.y + 0.055, p.z - (b.x - a.x) * v)
          colors.push(...(steep ? white : Math.abs(d) > 1 ? shallow : deep).toArray())
        }
        if (i === start) continue
        const k = (i - start) * 5
        for (let j = k; j < k + 4; j++) indices.push(j, j - 5, j - 4, j, j - 4, j + 1)
      }
      patch(pos, indices, colors)
    }
  const showers = []
  for (const f of falls) {
    const group = new T.Group()
    const length = Math.hypot(f.u - f.x, f.v - f.z),
      drop = f.y - f.h
    group.position.set(f.u, f.h, f.v)
    group.rotation.y = Math.atan2(f.u - f.x, f.v - f.z)
    const chunks = new T.InstancedMesh(
      new T.DodecahedronGeometry(1),
      new T.MeshStandardMaterial({ flatShading: true, roughness: 0.88 }),
      32
    )
    const stamp = new T.Object3D()
    for (let i = 0; i < 32; i++) {
      const d = i % 2 ? 1 : -1
      stamp.position.set(d * (f.width + 3 + noise(i, 5) * 7), -2, -noise(i, 9) * length)
      stamp.scale.set(4 + noise(i, 14) * 3, drop * (0.52 + noise(i, 28) * 0.68), 4.8)
      stamp.rotation.set(0, i, 0.14 * d)
      stamp.updateMatrix()
      chunks.setMatrixAt(i, stamp.matrix)
      chunks.setColorAt(i, new T.Color(i % 3 ? '#545452' : '#6c685b'))
    }
    group.add(chunks)
    const count = software ? 170 : 580
    const drops = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
    const spray = new T.Points(
      new T.BufferGeometry().setAttribute('position', drops),
      new T.PointsMaterial({
        color: 0xe9ffff,
        transparent: true,
        opacity: 0.62,
        size: 0.62,
        depthWrite: false,
      })
    )
    spray.frustumCulled = false
    group.add(spray)
    scene.add(group)
    showers.push((x, z, t) => {
      group.visible = Math.hypot(x - f.u, z - f.v) < 740
      if (!group.visible) return
      for (let i = 0; i < count; i++) {
        const s = (noise(i, 17) + t * (0.33 + 0.108 * noise(i, 14))) % 1
        const u = (noise(i, 42) - 0.5) * f.width * 1.95
        if (i % 3) drops.setXYZ(i, u, drop * (1 - s * s), length * (s - 1) + noise(i, 75) * 2)
        else
          drops.setXYZ(
            i,
            u * (1 + 0.5 * s),
            Math.sin(s * Math.PI) * noise(i, 6) * 4.3,
            s * 12 * noise(i, 122)
          )
      }
      drops.needsUpdate = true
    })
  }
  return (pos, t) => {
    clock.value = t
    for (const node of shores) {
      const sphere = node.geometry.boundingSphere
      node.visible = pos.distanceToSquared(sphere.center) < (sphere.radius + 1150) ** 2
    }
    for (const show of showers) show(pos.x, pos.z, t)
  }
}
