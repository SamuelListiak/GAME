import * as T from 'three'
import { height, noise, terrainAt } from '../shared/world.js'
import { biome, smooth } from '../shared/wilderness.js'
import { watershed } from './watershed.js'

// Three serrated ridgelines beyond the streamed terrain. Their mesh has its
// own aerial perspective so near-ground mist does not erase the skyline.
function ranges(scene) {
  const pos = [],
    rgb = [],
    index = [],
    steps = 512,
    rows = 12
  const shade = new T.Color(),
    stone = new T.Color('#425e78'),
    snow = new T.Color('#f6f7ff')
  const aerial = new T.Color('#acbfd5')
  const { sin, cos, PI } = Math
  for (let ridge = 0; ridge < 3; ridge++) {
    const start = pos.length / 3,
      radius = 2410 + ridge * 1880
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * PI * 2
      for (let j = 0; j <= rows; j++) {
        const f = j / rows
        const b = a + ridge * 2.7 + 0.05 * (1 - f) * sin(9 * a + ridge)
        const r = radius * (0.54 + 0.46 * f + 0.019 * sin(6 * b) + 0.018 * noise(i, j))
        const spur =
          sin(8 * b) * 0.036 + cos(17 * b) * 0.029 + 0.013 * sin(41 * b) + 0.017 * noise(i, ridge)
        const peak = radius * (0.056 + spur) + 95 + ridge * 128
        const y = -420 + (peak + 420) * f + radius * 0.017 * (noise(i, j, ridge) - 0.48)
        pos.push(sin(a) * r, y, cos(a) * r)
        const cap = smooth(0.74, 0.97, f + noise(i, j) * 0.11) * smooth(190, 530, y + ridge * 55)
        const mist = (1 - smooth(-195, 350, y)) * 0.62 + ridge * 0.11
        shade
          .copy(stone)
          .lerp(snow, cap)
          .multiplyScalar(0.69 + 0.37 * noise(i, j, ridge))
        shade.lerp(aerial, mist)
        rgb.push(...shade.toArray())
        if (j) {
          const n = start + i * (rows + 1) + j,
            k = start + ((i + 1) % steps) * (rows + 1) + j
          index.push(n - 1, n, k, k, k - 1, n - 1)
        }
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const distant = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({ side: T.DoubleSide, fog: false, vertexColors: true, flatShading: true })
  )
  scene.add(distant)
  return distant
}

// Integrate density in a fixed world-space layer from either side. Use one
// draw, depth test against the landscape and fewer samples on software GL.
function cloudLayer(scene, texture, software) {
  const uniforms = {
    field: { value: texture },
    seconds: { value: 0 },
    tint: { value: new T.Color() },
    sun: { value: new T.Vector3() },
  }
  const shader = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    depthWrite: false,
    transparent: true,
    forceSinglePass: true,
    vertexShader: `varying vec3 worldPoint;
      void main(){vec4 p=modelMatrix*vec4(position,1.);worldPoint=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader: `varying vec3 worldPoint;
      uniform sampler2D field;
      uniform float seconds;
      uniform vec3 tint,sun;
      void main(){
        vec3 ray=normalize(worldPoint-cameraPosition);
        float lo=(286.-cameraPosition.y)/ray.y;
        float hi=(378.-cameraPosition.y)/ray.y;
        float a=max(0.,min(lo,hi)),b=min(4400.,max(lo,hi));
        if(b<=a)discard;
        const int steps=${software ? 4 : 9};
        float stepSize=min(64.,(b-a)/float(steps));
        float transmission=1.;
        vec3 sum=vec3(0.);
        for(int i=0;i<steps;i++){
          vec3 point=cameraPosition+ray*(a+(float(i)+.5)*stepSize);
          vec3 q=point*.000054;
          vec2 uv=q.xz+q.y*vec2(.79,.33)+vec2(seconds*.000096,0.);
          float f=texture2D(field,uv).r*.56+texture2D(field,uv*2.7-q.y*.7).r*.29+
            texture2D(field,uv*7.9+q.y).r*.15;
          float height=1.-abs(point.y-332.)/46.;
          float density=smoothstep(.37,.72,f+.117*height)*smoothstep(0.,.62,height);
          float mass=1.-exp(-density*stepSize*.038);
          float light=.38+.49*smoothstep(284.,395.,point.y)+.18*max(0.,dot(ray,sun))+.27*f;
          sum+=transmission*mass*tint*light;
          transmission*=1.-mass;
        }
        float opacity=1.-transmission;
        gl_FragColor=vec4(sum/max(.001,opacity),opacity*(1.-smoothstep(2200.,4200.,a)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(9000, 9000), shader)
  plane.rotation.x = -Math.PI * 0.5
  plane.renderOrder = -2
  scene.add(plane)
  return (pos, t, sun, color) => {
    uniforms.seconds.value = t
    uniforms.sun.value.copy(sun).normalize()
    uniforms.tint.value.copy(color)
    plane.position.set(pos.x, pos.y < 332 ? 286 : 378, pos.z)
    plane.visible = Math.abs(pos.y - 332) > 46
  }
}

// Low frequency skirt sampled from the actual terrain beyond the last LOD.
function foothills(scene, software) {
  const n = software ? 44 : 86,
    step = 48
  const g = new T.PlaneGeometry(1, 1, n, n)
  const p = g.attributes.position
  const mesh = new T.Mesh(
    g,
    new T.MeshLambertMaterial({ color: '#586b5b', side: T.DoubleSide, flatShading: true })
  )
  scene.add(mesh)
  let last
  return ({ x, z }) => {
    const i = Math.round(x / 240),
      j = Math.round(z / 240),
      key = i * 65536 + j
    if (last === key) return
    last = key
    for (let k = 0; k < p.count; k++) {
      const u = i * 240 + ((k % (n + 1)) - n / 2) * step,
        v = j * 240 + (Math.floor(k / (n + 1)) - n / 2) * step
      const d = Math.hypot(u - x, v - z)
      p.setXYZ(k, u, height(u, v, false) - 24 - 210 * (1 - smooth(350, 655, d)), v)
    }
    p.needsUpdate = true
    g.computeVertexNormals()
    g.computeBoundingSphere()
  }
}
function shafts(scene) {
  const mesh = new T.InstancedMesh(
    new T.CylinderGeometry(0.42, 1.85, 1, 7, 1, true),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { amount: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float amount;
        void main(){gl_FragColor=vec4(1.,.79,.42,amount*sin(v.y*3.14159)*smoothstep(.0,.32,v.y));}`,
    }),
    26
  )
  mesh.frustumCulled = false
  scene.add(mesh)
  const dummy = new T.Object3D(),
    up = new T.Vector3(0, 1, 0),
    dir = new T.Vector3()
  let key
  return (p, sun, alpha) => {
    const region = biome(p.x, p.z)
    mesh.visible =
      alpha > 0.03 && (region === 'forest' || region === 'blossom') && Math.hypot(p.x, p.z) > 398
    if (!mesh.visible) return
    mesh.material.uniforms.amount.value = 0.046 * alpha
    const ix = Math.floor(p.x / 20),
      iz = Math.floor(p.z / 20),
      cell = ix * 65536 + iz
    if (key === cell) return
    key = cell
    dir.copy(sun).normalize()
    dummy.quaternion.setFromUnitVectors(up, dir)
    let n = 0
    for (let i = 0; i < 26; i++) {
      const x = ix * 20 - 36 + noise(i, 74) * 92,
        z = iz * 20 - 36 + noise(i, 91) * 92
      const { y, type } = terrainAt(x, z)
      if (type !== 'grass') continue
      dummy.position.set(x, y + 0.12, z).addScaledVector(dir, 8)
      const w = 0.43 + noise(i, 72)
      dummy.scale.set(w, 16, w)
      dummy.updateMatrix()
      mesh.setMatrixAt(n++, dummy.matrix)
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
  }
}
export function atmosphere(scene, sky, texture, sun, sunlight, ambient, software) {
  const water = watershed(scene, software),
    distant = ranges(scene),
    terrain = foothills(scene, software)
  const layer = cloudLayer(scene, texture, software),
    beams = shafts(scene)
  const day = new T.Color('#c1d9e3'),
    gold = new T.Color('#ffc28d'),
    haze = new T.Color(),
    light = new T.Color()
  return (camera, me, seconds) => {
    const p = camera.position
    const a = (seconds * Math.PI) / 540,
      h = Math.abs(Math.sin(a))
    const amber = 1 - smooth(0.06, 0.61, h)
    const morning = 1 - smooth(0.05, 0.46, h)
    const high = smooth(295, 470, p.y)
    const front = me?.weather,
      storm = front?.strength || 0
    sunlight
      .set(Math.cos(a), 0.088 + 0.95 * h, -0.44 - 0.13 * Math.sin(a))
      .normalize()
      .multiplyScalar(75)
    sky.position.copy(p)
    sky.material.uniforms.sunPosition.value.copy(sunlight).normalize()
    sky.material.uniforms.clockTime.value = seconds
    sky.material.uniforms.sunset.value = amber
    sun.color.set('#fff2d6').lerp(light.set('#ff9d50'), amber)
    ambient.color.set('#d3eaff').lerp(light.set('#ffcebc'), amber * 0.6)
    ambient.intensity = 1.28 - 0.37 * amber - 0.24 * storm
    haze
      .copy(day)
      .lerp(gold, amber * 0.7)
      .lerp(light.set('#7393b1'), 0.58 * high)
    const air = scene.userData.air
    if (!me || storm === 0) scene.fog.color.copy(haze)
    air.color.copy(haze)
    air.density =
      (software ? 0.0072 : 0.0033) * (1 - 0.77 * high) +
      0.003 * morning * (1 - high) +
      0.011 * (1 - smooth(32, 75, Math.abs(p.y - 332)))
    air.power = 3.08 - 1.42 * amber
    if (!me) {
      scene.fog.density = air.density
      sun.intensity = air.power
    }
    distant.position.set(p.x, Math.max(0, p.y * 0.58), p.z)
    distant.material.color.set('#ffffff').lerp(light.set('#ffccac'), amber * 0.32)
    distant.material.emissive.copy(haze).multiplyScalar(0.57 + 0.36 * amber - 0.18 * high)
    distant.visible = storm < 0.48
    terrain(p)
    layer(
      p,
      seconds,
      sunlight,
      light
        .set('#fafcff')
        .lerp(gold, amber * 0.71)
        .multiplyScalar(1.37 - 0.58 * storm)
    )
    beams(p, sunlight, (1 - storm) * (0.55 + 0.4 * amber))
    water(p, seconds)
  }
}
