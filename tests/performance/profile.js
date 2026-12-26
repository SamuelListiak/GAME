import { registerHooks } from 'node:module'
import * as T from 'three'
import { mountain, weather, vehicle } from '../../public/sim.js'
registerHooks({
  resolve(n, c, next) {
    return next(n === '/three.js' ? 'three' : n, c)
  },
})
// Integration | tests/performance | timing observations, no hardware-independent pass threshold.
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
if (process.argv[2] === 'terrain') {
  await terrainBench()
  process.exit()
}
const browser = await chromium.launch({
  executablePath: await binary.executablePath(),
  args: binary.args,
})
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } })
  page.on('pageerror', (err) => {
    console.error(err)
    page.close()
  })
  await page.addInitScript(
    (preset) => localStorage.setItem('ridgeSettings', JSON.stringify({ preset })),
    process.argv[2] || 'High'
  )
  await page.route('**/main.js', async (route) => {
    const res = await route.fetch()
    await route.fulfill({
      response: res,
      body: (await res.text()).replace(
        'renderer.render(scene, camera)',
        `
 const startRender=performance.now()
 renderer.render(scene, camera)
 const info=renderer.info.render
 ;(window.samples??=[]).push([now,performance.now()-startRender,info.calls,info.triangles])
 `
      ),
    })
  })
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?room=profile')
  await page.waitForFunction(() => window.samples?.length >= 16, null, { timeout: 120000 })
  console.log(
    await page.evaluate(() => {
      const gl = document.querySelector('#view').getContext('webgl2')
      return {
        gpu: gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),
        samples,
      }
    })
  )
} finally {
  await browser.close()
}

async function terrainBench() {
  const { landscape } = await import('../../public/world.js')
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return { fillRect() {}, fillText() {} }
        },
      }
    },
  }
  for (const map of [0, 4]) {
    const scene = new T.Scene(),
      route = mountain(map),
      p = vehicle(),
      air = weather(1, 0, map),
      cars = new Map([['me', p]])
    const start = performance.now(),
      world = landscape(scene, route)
    console.log('map', map, 'build ms', performance.now() - start)
    const values = { normal: [], boundary: [], ruts: [], river: [], normals: [] }
    const f = T.BufferGeometry.prototype.computeVertexNormals
    let normal = 0
    T.BufferGeometry.prototype.computeVertexNormals = function () {
      const t = performance.now()
      f.call(this)
      normal += performance.now() - t
    }
    for (let i = 0; i < 3200; i++) {
      p.s = i * 0.25
      p.x = route.center(p.s)
      p.speed = 10
      const rut = i % 3 === 0
      normal = 0
      const start = performance.now()
      if (rut) for (const j of [34, 42]) world.stamp(p.s, j, 0.012, 0)
      world.update(p, air, 0.025, i * 0.025, cars)
      const ms = performance.now() - start
      values[
        i % 128 === 0 && i > 0
          ? 'boundary'
          : world.field.rivers.some((z) => Math.abs(p.s - z) < 125)
            ? 'river'
            : rut
              ? 'ruts'
              : 'normal'
      ].push(ms)
      if (rut && i % 128 !== 0 && !world.field.rivers.some((z) => Math.abs(p.s - z) < 125))
        values.normals.push(normal)
    }
    T.BufferGeometry.prototype.computeVertexNormals = f
    for (const [k, a] of Object.entries(values)) {
      a.sort((a, b) => a - b)
      console.log(
        k,
        a.length,
        'median p95 max',
        ...[0.5, 0.95, 1].map((f) => a[Math.floor(f * (a.length - 1))]?.toFixed(3))
      )
    }
  }
}
