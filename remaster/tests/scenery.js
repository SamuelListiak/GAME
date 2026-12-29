import { crown, surveyFor } from '../server/crown.js'
// Fixed viewpoints for visual QA. No game session, account or debug routes.
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
import { http } from '../server/http.js'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const browser = await chromium.launch({
  ...(process.platform === 'win32'
    ? { channel: 'chrome', args: ['--force-high-performance-gpu'] }
    : {
        executablePath: await binary.executablePath(),
        args: binary.args.filter(
          (a) => a !== '--disable-web-security' && a !== '--allow-running-insecure-content'
        ),
      }),
  headless: true,
})
try {
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
  const errors = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(-800))
  })
  page.on('pageerror', (err) => errors.push(err.message))
  await page.route('**/client/game.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto('http://127.0.0.1:' + http.address().port)
  // Even a player who earned all twelve badges and is standing on the pass
  // must see the same public chart, down to the last canvas pixel.
  await page.evaluate(
    async (survey) => {
      const { showMap } = await import('/client/map.js')
      const { localSurvey, mountains } = await import('/shared/world.js')
      const panel = document.createElement('dialog')
      document.body.append(panel)
      const me = { lot: 0, inPass: true, s: { x: 0, z: 0, yaw: 0 } }
      const profile = { records: {}, discovered: mountains.map((m) => m.id) }
      function chart() {
        showMap(panel, me, profile, () => {})
        if (
          panel.querySelectorAll('[data-id]').length !== 11 ||
          panel.querySelector('[data-id="12"]') ||
          panel.textContent.includes('White Crown')
        )
          throw Error('Hidden mountain in map list')
        const pixels = panel.querySelector('canvas').getContext('2d').getImageData(0, 0, 1000, 1000).data
        panel.close()
        return pixels
      }
      const before = chart()
      localSurvey(survey)
      profile.discovered.push(12)
      profile.records[12] = { seconds: 1254, medal: 3 }
      me.run = { id: 12 }
      me.s = { ...mountains[11].path[10], yaw: 1 }
      // GPU antialiasing can round a channel one shade either way.
      if (chart().some((c, i) => Math.abs(c - before[i]) > 2))
        throw Error('Map exposed a hidden trail, marker or player position')
      panel.remove()
      localSurvey(null)
    },
    surveyFor({ pos: { x: crown.x, z: crown.z - 1900 } })
  )
  await page.evaluate(async () => {
    const { makeView } = await import('/client/scene.js')
    const { height, mountains } = await import('/shared/world.js')
    const { CFG, basic, WORLD } = await import('/shared/config.js')
    const view = await makeView(document.querySelector('canvas'))
    window.garageQA = ([z, angle, steer]) => {
      const s = { x: 0, z, y: 0, yaw: 0, pitch: 0, roll: 0, travel: [0, 0, 0, 0], speed: 3, steer }
      const car = {
        model: 0,
        parts: Object.fromEntries(basic.map((k) => [k, 1])),
        paint: CFG.paint[0],
        stickers: {},
        egg: null,
      }
      const me = { name: 'Test', lot: 0, car, s, style: 1 }
      view.reset()
      view.orbit(-angle / 0.006, 0)
      for (let i = 0; i < 3; i++) view.render([me], me, 0.5)
      const hubs = view.actors.get(me.name).car.userData.wheels
      if (
        !hubs.slice(0, 2).every((w) => w.rotation.y * steer > 0.4) ||
        !hubs.slice(2).every((w) => w.rotation.y === 0)
      )
        throw Error('Steering mismatch')
      return document.querySelector('canvas').toDataURL()
    }
    window.villageQA = async ({eye,look,clock,population}) => {
      const {lots}=await import('/shared/world.js')
      const crew=lots.slice(0,population).map(({x,z},lot)=>({
        name:'Driver '+(lot+1), lot,style:lot,sunTime:clock,
        car:{model:3,parts:Object.fromEntries(basic.map(k=>[k,1])),paint:CFG.paint[lot%CFG.paint.length],stickers:{}},
        s:{x,z,y:0,yaw:0,roll:0,pitch:0,speed:0,travel:[0,0,0,0]}
      }))
      view.reset()
      const focus = view.camera.position.clone().set(...look)
      for(let n=0;n<3;n++)view.render(crew,crew[0],.25)
      view.camera.position.set(...eye)
      view.camera.lookAt(focus)
      for(let n=0;n<8;n++)view.draw(focus,crew,crew[0],.05)
      return document.querySelector('canvas').toDataURL()
    }
    window.walkQA = () => {
      const s = { x: 0, z: 32, y: 0, yaw: 0, roll: 0, pitch: 0, speed: 0, travel: [0, 0, 0, 0] }
      const car = {
        model: 0,
        parts: Object.fromEntries(basic.map((k) => [k, 1])),
        paint: CFG.paint[0],
        stickers: {},
      }
      const me = { name: 'Local', lot: 0, style: 1, car, s, foot: { x: -2.1, z: 33, y: 0, yaw: 0 } }
      const friend = {
        ...me,
        name: 'Guest',
        lot: 1,
        s: { ...s, x: 18 },
        foot: { ...me.foot, x: -1.45, z: 30, yaw: Math.PI, look: 0.4 },
      }
      const draw = () => view.render([me, friend], me, 0.05)
      draw()
      const rig = view.actors.get(me.name).doll.userData
      const other = view.actors.get(friend.name).doll.userData
      if (
        rig.head.visible ||
        rig.neck.visible ||
        !other.neck.visible ||
        !other.head.visible ||
        other.waist.rotation.x <= 0 ||
        Math.abs(view.camera.position.y - 1.64) > 0.01
      )
        throw Error('First-person rig')
      const shot = document.querySelector('canvas').toDataURL()
      for (const sign of [1, -1]) {
        view.orbit(0, -1000 * sign)
        draw()
        if (
          view.camera.getWorldDirection(view.camera.position.clone()).y * sign < 0.96 ||
          rig.waist.rotation.x * sign <= 0
        )
          throw Error('Garage pitch')
      }
      const down = document.querySelector('canvas').toDataURL()
      me.foot = null
      draw()
      if (view.camera.fov !== 54 || view.camera.position.distanceTo(s) < 2) throw Error('Chase camera')
      return { walk: shot, down }
    }
    window.expedition = async ({ x, z, angle = 0, id, clock, weather, tag, survey }) => {
      const { localSurvey } = await import('/shared/world.js')
      if (survey) localSurvey(survey)
      if (id) {
        const m = mountains[id - 1]
        x = m.x + m.offset(1)
        z = m.z - m.duration
      }
      const s = {
        x,
        z,
        y: height(x, z),
        speed: 2,
        yaw: angle,
        roll: 0,
        pitch: 0,
        steer: 0,
        dirt: 0.86,
        sink: 0,
        travel: [0, 0, 0, 0],
      }
      const car = {
        shell: { front: 9, rear: 9, doors: 9, bonnet: 9, wings: 9, cabin: 9 },
        model: 2,
        parts: Object.fromEntries([...basic].map((k) => [k, 3])),
        paint: CFG.paint[2],
        rim: 8,
        stickers: {},
        egg: null,
      }
      const me = { name: 'Explorer', lot: 0, s, car, style: 1, weather, sunTime: clock ?? 230 }
      view.reset()
      for (let i = 0; i < 5; i++) view.render([me], me, 0.5)
      if (!Number.isFinite(view.camera.position.y)) throw Error('Non-finite camera ' + tag)
      return document.querySelector('canvas').toDataURL()
    }
    window.sceneQA = ([id, v, model]) => {
      const m = mountains[id - 1]
      function point(v) {
        const u = m.offset(v / m.duration)
        const x = m.s * v + m.x + m.c * u,
          z = m.z - m.c * v + m.s * u
        return { x, z, y: height(x, z) }
      }
      const a = point(v - 1),
        b = point(v + 1)
      const s = {
        ...point(v),
        yaw: Math.atan2(a.x - b.x, a.z - b.z),
        pitch: Math.atan2(b.y - a.y, Math.hypot(a.x - b.x, a.z - b.z)),
        roll: 0,
        travel: [0, 0, 0, 0],
        speed: 0,
      }
      const car = {
        model,
        shell: { front: 5, bonnet: 5, wings: 5, doors: 5, cabin: 5, rear: 5 },
        parts: Object.fromEntries([...basic, 'winch'].map((k) => [k, 1])),
        paint: CFG.paint[model],
        mount: 'rear',
        stickers: { 1: 3, 2: 2, 3: 1, 12: 3 },
        egg: null,
      }
      const me = { name: 'Jazdec', lot: 0, car, s, style: 1 }
      view.render([me], me, 0.5)
      view.render([me], me, 0.5)
      return document.querySelector('canvas').toDataURL()
    }
  })
  for (const scenario of [
    [1, 142, 3],
    [2, 204, 0],
    [4, 204, 4],
    [3, 321, 1],
    [9, 354, 1],
    [10, 1285, 2],
    [5, 401, 0],
    [6, 1121, 0],
    [11, 2121, 1],
  ]) {
    const uri = await page.evaluate((s) => window.sceneQA(s), scenario)
    const file = join(tmpdir(), 'ridge-peak-' + scenario[0] + '.png')
    await writeFile(file, Buffer.from(uri.split(',')[1], 'base64'))
    console.log(file)
  }
  for (const sample of [
    { id: 11, angle: 2.63, clock: 22, tag: 'summit' },
    {
      x: 4050,
      z: -4300,
      angle: -1.27,
      weather: { kind: 'tornado', elapsed: 8, strength: 0.82, x: 4112, z: -4300 },
      tag: 'tornado',
    },
    { x: 3183, z: -4825, angle: -1.2, clock: 498, tag: 'temple' },
    { x: -3845, z: -5180, angle: -0.4, tag: 'cascades' },
    { x: -3500, z: -1670, angle: 0.2, clock: 49, tag: 'blossom' },
    {
      x: crown.x + crown.offset(2540 / crown.duration),
      z: crown.z - 2540,
      clock: 468,
      survey: surveyFor({ pos: { x: crown.x, z: crown.z - 2540 } }),
      weather: { kind: 'avalanche', front: crown.z - 2562, strength: 0.71, elapsed: 12 },
      tag: 'pass',
    },
  ]) {
    const uri = await page.evaluate((s) => window.expedition(s), sample)
    await writeFile(
      join(tmpdir(), 'ridge-' + sample.tag + '.png'),
      Buffer.from(uri.split(',')[1], 'base64')
    )
  }
  for (const [name, ...pose] of [
    ['inside', 32, 2.4, 1],
    ['outside', 21, 3.8, -1],
    ['turn', 15, 2.35, 1],
  ]) {
    const uri = await page.evaluate((p) => window.garageQA(p), pose)
    await writeFile(join(tmpdir(), 'ridge-' + name + '.png'), Buffer.from(uri.split(',')[1], 'base64'))
  }
  const shots = await page.evaluate(() => window.walkQA())
  for(const [name,eye,look,clock,population] of [
    ['village', [3,115,87],[2,0,-6],210,8],
    ['street', [-36,2.1,2.35],[-14,3,-7],492,2],
    ['village-centre',[0,3.8,19],[0,2.36,-11],63,2],
    ['village-inn',[7,2.16,-.25],[15,3.32,-12],455,1],
  ])shots[name]=await page.evaluate(opts=>window.villageQA(opts),{eye,look,clock,population})
  for (const [name, shot] of Object.entries(shots))
    await writeFile(join(tmpdir(), 'ridge-' + name + '.png'), Buffer.from(shot.split(',')[1], 'base64'))
  assert.deepEqual(errors, [])
} finally {
  http.close()
  await browser.close()
}
