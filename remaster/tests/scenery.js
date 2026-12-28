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
  executablePath: await binary.executablePath(),
  args: binary.args.filter(
    (a) => a !== '--disable-web-security' && a !== '--allow-running-insecure-content'
  ),
  headless: true,
})
try {
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.route('**/client/game.js', (r) => r.fulfill({ contentType: 'text/javascript', body: '' }))
  await page.goto('http://127.0.0.1:' + http.address().port)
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
    window.districtQA = () => {
      const me = {
        name: 'Nina',
        lot: 0,
        style: 1,
        car: {
          model: 3,
          parts: Object.fromEntries(basic.map((k) => [k, 1])),
          paint: CFG.paint[3],
          stickers: {},
        },
        s: { x: 1.75, z: 56, y: 0, yaw: 0.9, roll: 0, pitch: 0, speed: 0, travel: [0, 0, 0, 0] },
        foot: { x: 0, z: 53, y: 0, yaw: Math.PI },
      }
      view.render([me], me, 0.06)
      view.orbit(-Math.PI / 0.0035, -104)
      view.render([me], me, 0.06)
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
    window.sceneQA = ([id, v, model]) => {
      const m = mountains[id - 1]
      function point(v) {
        const u = m.offset(v / m.duration)
        const x = m.s * (WORLD.routeRadius + v) + m.c * u,
          z = -m.c * (WORLD.routeRadius + v) + m.s * u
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
    [12, 485, 2],
  ]) {
    const uri = await page.evaluate((s) => window.sceneQA(s), scenario)
    const file = join(tmpdir(), 'ridge-peak-' + scenario[0] + '.png')
    await writeFile(file, Buffer.from(uri.split(',')[1], 'base64'))
    console.log(file)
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
  shots.city = await page.evaluate(() => window.districtQA())
  for (const [name, shot] of Object.entries(shots))
    await writeFile(join(tmpdir(), 'ridge-' + name + '.png'), Buffer.from(shot.split(',')[1], 'base64'))
  assert.deepEqual(errors, [])
} finally {
  http.close()
  await browser.close()
}
