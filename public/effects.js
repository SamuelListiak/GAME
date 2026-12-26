import * as T from '/three.js'
import { V } from './world.js'
import { clamp, sin, cos, abs, mix } from './sim.js'
export function particles(scene, quality = { particles: 1 }) {
  const count = 3900,
    geo = new T.BufferGeometry(),
    pts = new Float32Array(count * 3),
    colors = pts.slice()
  for (let i = 0; i < pts.length; i++) pts[i] = Math.random() * 36 - 18
  geo.setAttribute('position', new T.BufferAttribute(pts, 3))
  geo.setAttribute('color', new T.BufferAttribute(colors, 3))
  const flakes = new T.Points(
    geo,
    new T.PointsMaterial({
      size: 0.058,
      vertexColors: true,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    })
  )
  flakes.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      diffuseColor.a*=1.-smoothstep(.15,.5,length(gl_PointCoord-.5));
      #include <opaque_fragment>`
    )
  }
  flakes.frustumCulled = false
  scene.add(flakes)
  const drops = new T.BufferGeometry(),
    lines = new Float32Array(count * 6)
  drops.setAttribute('position', new T.BufferAttribute(lines, 3))
  const rainLines = new T.LineSegments(
    drops,
    new T.LineBasicMaterial({ color: 0xb8cdda, transparent: true, opacity: 0.4, depthWrite: false })
  )
  rainLines.frustumCulled = false
  scene.add(rainLines)
  const steamClouds = new T.BufferGeometry(),
    vapor = new Float32Array(250 * 3)
  steamClouds.setAttribute('position', new T.BufferAttribute(vapor, 3))
  const plume = new T.Points(
    steamClouds,
    new T.PointsMaterial({
      color: 0xd9e3ea,
      transparent: true,
      opacity: 0.23,
      depthWrite: false,
      size: 0.62,
    })
  )
  plume.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      diffuseColor.a*=1.-smoothstep(.0,.5,length(gl_PointCoord-.5));
      #include <opaque_fragment>`
    )
  }
  plume.frustumCulled = false
  scene.add(plume)
  const n = 250,
    dummy = new T.Object3D(),
    pool = Array.from({ length: n }, () => ({
      life: 0,
      color: new T.Color(),
      pos: new V(),
      vel: new V(),
    }))
  const bits = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshLambertMaterial(), n)
  bits.frustumCulled = false
  scene.add(bits)
  const dustColor = [0.74, 0.44, 0.17],
    litColor = [1, 0.92, 0.66],
    snowColor = [0.57, 0.69, 0.79]
  bits.setColorAt(0, pool[0].color)
  let index = 0,
    emit = 0
  return (p, air, dt, lights, eye) => {
    if (eye) flakes.position.copy(eye)
    else flakes.position.set(p.x, p.y, -p.s)
    const rain = air.rain > air.snow,
      num = Math.floor(count * quality.particles * Math.max(air.snow, air.rain, air.dust || 0))
    flakes.visible = !rain
    rainLines.visible = rain
    rainLines.position.copy(flakes.position)
    geo.setDrawRange(0, num)
    drops.setDrawRange(0, num * 2)
    const cs = cos(p.yaw),
      sn = sin(p.yaw)
    for (let i = 0; i < num * 3; i += 3) {
      pts[i] += dt * (air.wind * (air.dust ? 18 : 10) - p.vx + sin(i + pts[i + 1]))
      pts[i + 1] -= dt * ((rain ? 24 : 2.6) + p.vy)
      pts[i + 2] += dt * p.vs
      for (let j = i; j <= i + 2; j++) if (abs(pts[j]) > 18) pts[j] -= Math.sign(pts[j]) * 36
      const x = pts[i],
        z = pts[i + 2],
        d = x * sn - z * cs
      if (rain) {
        const j = 2 * i
        lines[j] = x
        lines[j + 1] = pts[i + 1]
        lines[j + 2] = z
        lines[j + 3] = x - air.wind * 0.105
        lines[j + 4] = pts[i + 1] + 0.27
        lines[j + 5] = z
        continue
      }
      const lit =
        !eye && lights && d > 2 && d < 14 && abs(pts[i + 1]) < 2 && abs(x * cs + z * sn) < d * 0.46
      colors.set(air.dust ? dustColor : lit ? litColor : snowColor, i)
    }
    if (rain) drops.attributes.position.needsUpdate = true
    else geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true
    emit += dt * ((p.temp > 100 ? 27 : 0) + abs(p.speed) * 4 + p.slip * 38 + p.skid * 49 + p.water * 57)
    while (emit >= 1) {
      emit--
      const q = pool[index++ % n],
        steam = p.temp > 100 && index % 2 === 0,
        tire = p.contacts[index % 4]
      if (!tire) continue
      const mud = tire.type === 'mud',
        snow = tire.type === 'snow'
      q.pos.set(
        steam ? p.x + sn * 1.6 : tire.x,
        steam ? p.y + 0.8 : tire.h + 0.1,
        steam ? -p.s - cs * 1.6 : -tire.s
      )
      q.vel.set(
        air.wind * 2 + Math.random() - 0.5 - sn * (steam ? 0 : 3),
        1 + Math.random() * 2,
        cs * (steam ? 0 : 3)
      )
      const splash = tire.water > 0.04
      const dust = ['sand', 'gravel'].includes(tire.type) && !air.rain && index % 3 === 0
      const smoke = tire.type === 'road' && p.skid > 0.6
      const spin = p.wheelSlip[index % 4] * 7
      q.vel.x += p.vx * 0.48 - sn * spin
      q.vel.z -= p.vs * 0.48 - cs * spin
      q.vel.y *= splash ? 1.5 : mud ? 0.81 : 1
      if (dust || smoke) q.vel.y *= 0.44
      q.life = steam || dust || smoke ? 1.1 : 0.51
      q.steam = steam || dust || smoke

      q.color.set(splash ? 0x89b3ba : steam || snow ? 0xf0f6ff : mud ? 0x4c301e : 0x9d9385)
    }
    plume.material.color.set(p.contacts[0]?.type === 'sand' ? 0xd4ad73 : 0xd9e3ea)
    let j = 0,
      steamCount = 0
    for (const q of pool)
      if (q.life > 0) {
        q.life -= dt
        q.pos.addScaledVector(q.vel, dt)
        q.vel.y -= dt * (q.steam ? 0 : 11)
        if (q.steam) {
          q.pos.toArray(vapor, steamCount++ * 3)
          continue
        }
        dummy.position.copy(q.pos)
        dummy.scale.setScalar(Math.max(0, q.life) * 0.128)
        dummy.updateMatrix()
        bits.setMatrixAt(j, dummy.matrix)
        bits.setColorAt(j++, q.color)
      }
    steamClouds.setDrawRange(0, steamCount)
    steamClouds.attributes.position.needsUpdate = true
    bits.count = j
    bits.instanceMatrix.needsUpdate = true
    if (j) bits.instanceColor.needsUpdate = true
  }
}
export function cameraRig(camera, canvas, route) {
  let angle = 0.19,
    pitch = 0.185,
    distance = 7.85,
    mode = 0,
    first = true,
    resetAt = 0
  function rotate(dx, dy) {
    angle -= dx * 0.006
    pitch = clamp(pitch + dy * 0.005, -0.05, 1.31)
    resetAt = performance.now() + 3200
  }
  canvas.onwheel = (e) => (distance = clamp(distance + e.deltaY * 0.006, 3.8, 14))
  const pos = new V(),
    aim = new V(),
    mount = new T.Quaternion(),
    rotation = new T.Euler()
  function update(p, dt, t, shifting) {
    const cabin = mode === 1
    if (!shifting && !mode && performance.now() > resetAt && abs(p.speed) > 1)
      angle = mix(angle, 0, 1 - Math.exp(-dt * 1.65))
    const yaw = p.yaw - (mode === 2 ? t * 0.15 : angle)
    const shake = (Math.random() - 0.5) * (0.075 * p.impact + 0.012 * abs(p.vy) + 0.009 * p.slip)
    if (cabin) {
      mount.setFromEuler(rotation.set(p.pitch, -p.yaw, p.roll, 'YXZ'))
      camera.position
        .set(-0.365, 1.013, 0)
        .applyQuaternion(mount)
        .add(pos.set(p.x, p.y, -p.s))
      camera.quaternion.copy(mount)
      camera.rotateY(clamp(angle, -1.7, 1.7))
      camera.rotateX(-0.084 + shake - (pitch - 0.185))
    } else {
      const dist = mode === 2 ? 10 : distance,
        rad = dist * cos(pitch)
      const x = p.x - rad * sin(yaw),
        s = p.s - rad * cos(yaw)
      pos.set(x, Math.max(route.height(x, s) + 0.46, p.y + 0.83 + dist * sin(pitch) + shake), -s)
      camera.position.lerp(pos, first ? 1 : 1 - Math.exp(-11 * dt))
      aim.set(
        p.x + sin(yaw) * 1.46,
        p.y + 1.02 + Math.max(-1.3, p.pitch * 2.7) + shake,
        -p.s - cos(yaw) * 1.46
      )
      camera.lookAt(aim)
      camera.rotateZ(p.roll * (p.fall ? 0.25 : 0.065))
    }
    const fov = (cabin ? 79 : 55) + Math.min(8, abs(p.speed) * 0.29 + p.fall * 6)
    camera.fov = mix(camera.fov, fov, first ? 1 : 1 - Math.exp(-4 * dt))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    first = false
  }
  return {
    update,
    rotate,
    get angles() {
      return [angle, pitch]
    },
    next() {
      mode = (mode + 1) % 3
      first = true
      angle = 0
      pitch = 0.185
    },
    get inside() {
      return mode === 1
    },
  }
}
// Engine harmonics, intake, drivetrain and road noise share an attenuated vehicle bus.
export function audio() {
  let ctx,
    master,
    motor,
    pan,
    bus,
    buffer,
    airflow,
    surface,
    intake,
    whine,
    turbo,
    gear,
    clutch,
    impact = 0,
    last = 0,
    started = false
  const surfaces = {
      mud: [230, 0.25, 7],
      snow: [1140, 0.14, 11],
      ice: [2470, 0.046, 1],
      gravel: [1510, 0.12, 13],
      rock: [645, 0.13, 6],
      water: [485, 0.32, 9],
      sand: [620, 0.15, 4],
      leaves: [2700, 0.11, 10],
    },
    defaultSound = [750, 0.067, 2]
  const tones = [],
    relative = new V(),
    inverse = new T.Quaternion(),
    multiples = [0.5, 1, 2, 3, 4],
    levels = [0.05, 0.112, 0.063, 0.029, 0.017]
  function noise(output, type, frequency) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    source.buffer = buffer
    source.loop = true
    filter.type = type
    filter.frequency.value = frequency
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(output)
    source.start(0, Math.random())
    return { filter, gain }
  }
  function tone(type = 'sine') {
    const source = ctx.createOscillator(),
      gain = ctx.createGain()
    source.type = type
    gain.gain.value = 0
    source.connect(gain).connect(motor)
    source.start()
    return { source, gain }
  }
  function burst(hz, amount, duration, delay = 0) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      now = ctx.currentTime + delay
    source.buffer = buffer
    filter.type = 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = 1.7
    gain.gain.setValueAtTime(amount, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    source.connect(filter).connect(gain).connect(bus)
    source.start(now, Math.random())
    source.stop(now + duration)
  }
  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume()
      return
    }
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
    bus = ctx.createGain()
    pan = ctx.createStereoPanner()
    bus.connect(pan).connect(master)
    motor = ctx.createBiquadFilter()
    motor.connect(bus)
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    for (const type of ['triangle', 'sine', 'triangle', 'sine', 'sine']) tones.push(tone(type))
    whine = tone()
    turbo = tone()
    intake = noise(motor, 'lowpass', 220)
    airflow = noise(master, 'lowpass', 640)
    surface = noise(bus, 'bandpass', 400)
  }
  return {
    start,
    update(p, air, mute, camera, mode, map) {
      if (!ctx) return
      const t = ctx.currentTime,
        set = (param, v, tau = 0.044) => param.setTargetAtTime(v, t, tau)
      set(master.gain, mute ? 0 : 0.58)
      if (mute || !camera) return
      const cabin = mode === 'inside',
        onFoot = mode === 'foot',
        v = abs(p.speed),
        gas = p.gas || 0
      relative
        .set(p.x, p.y, -p.s)
        .sub(camera.position)
        .applyQuaternion(inverse.copy(camera.quaternion).invert())
      set(pan.pan, clamp(relative.x / Math.max(1, relative.length()), -0.94, 0.94))
      set(bus.gain, onFoot ? 1.18 / (1 + 0.17 * relative.length()) : cabin ? 0.78 : 0.93)
      const active = p.rpm > 120,
        rough = 1 - p.engine / 100,
        load = gas * (1 - p.clutch) * clamp(1.13 - p.speed * 0.019)
      if (active && !started) {
        for (let j = 0; j < 5; j++) burst(140 + j * 30, 0.33, 0.15, j * 0.075)
        burst(880, 0.12, 0.43)
      }
      started = active
      const rpm = p.rpm * (1 + 0.012 * sin(t * 24) + rough * 0.05 * sin(t * 11))
      set(motor.frequency, cabin ? 390 + gas * 350 : 640 + gas * 1300)
      tones.forEach(({ source, gain }, i) => {
        set(source.frequency, Math.max(12, (rpm / 30) * multiples[i]))
        set(
          gain.gain,
          active
            ? levels[i] * (0.54 + load + (0.32 * (1 - gas) * v) / 15) * (1 + rough * 0.36 * sin(32 * t))
            : 0
        )
      })
      set(intake.gain.gain, active ? 0.075 + gas * 0.26 : 0)
      set(whine.source.frequency, 126 + v * 22)
      set(whine.gain.gain, p.gear ? 0.014 * (1 - p.clutch) * clamp(v / 5) : 0)
      set(turbo.source.frequency, 530 + rpm * 0.19, 0.22)
      set(turbo.gain.gain, p.build?.power ? load * 0.023 : 0, 0.16)
      if (gear !== undefined && gear !== p.gear) {
        burst(185, 0.47, 0.16)
        burst(720, 0.13, 0.084, 0.048)
      }
      if (p.clutch > 0.6 && clutch < 0.6) burst(330, 0.12, 0.24)
      if (p.impact > impact + 0.15) {
        burst(94, 0.8, 0.42)
        burst(1350, p.shock * 0.49, 0.24)
      }
      gear = p.gear
      clutch = p.clutch
      impact = p.impact
      const kind = p.contacts[0]?.type
      const [hz, vol, rate] = surfaces[kind] || defaultSound
      set(surface.filter.frequency, hz + v * 17 + p.skid * 950)
      set(surface.gain.gain, (vol * clamp(v / 6) + 0.19 * p.skid + 0.07 * p.slip) * (cabin ? 0.62 : 1))
      set(airflow.filter.frequency, 300 + air.rain * 1200 + (map === 1 ? 400 : 0))
      set(airflow.gain.gain, (0.042 + air.wind * 0.24 + v * 0.003 + air.rain * 0.13) * (cabin ? 0.3 : 1))
      if (t - last > 0.07) {
        if (Math.random() < rate * 0.07 * clamp((v + 5 * p.slip) / 7))
          burst(
            hz * (0.6 + Math.random()),
            vol * 1.17,
            kind === 'water' || kind === 'mud' ? 0.35 : 0.082
          )
        if (abs(p.vy) > 1.1) burst(95, 0.22, 0.21)
        last = t
      }
    },
  }
}
