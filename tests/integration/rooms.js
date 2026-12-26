// Integration | tests/integration | blocking
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
import assert from 'node:assert/strict'
const launch = async () =>
  chromium.launch({
    executablePath: await binary.executablePath(),
    args: binary.args.filter((a) => a !== '--single-process'),
  })
const browser = await launch()
const continuous = process.argv.includes('continuous')
const guest = continuous ? await launch() : browser
const base = 'http://127.0.0.1:' + process.env.PORT
try {
  const errors = []
  async function client(browser) {
    const page = await browser.newPage({
      viewport: { width: continuous ? 540 : 720, height: continuous ? 360 : 480 },
    })
    page.setDefaultTimeout(60000)
    page.on('pageerror', (err) => {
      errors.push(err.message)
      console.error(err.message)
    })
    await page.addInitScript(() =>
      localStorage.setItem('ridgeSettings', JSON.stringify({ preset: 'Low' }))
    )
    await page.route('**/main.js', async (route) => {
      const response = await route.fetch()
      const source = await response.text()
      await route.fulfill({
        response,
        body:
          (continuous
            ? source
            : source.replace(
                /renderer\.render\(scene,\s*camera\)/,
                'if(window.drawCount!==cars.size){renderer.render(scene,camera);window.drawCount=cars.size}'
              )) + ';window.state=()=>({me,own,cars,models,net,session,route})',
      })
    })
    await page.goto(base)
    return page
  }
  const a = await client(browser),
    b = await client(guest)
  console.log('Clients opened')
  await a.evaluate(() =>
    localStorage.setItem(
      'hreben1',
      JSON.stringify({
        style: { paint: '#a321ba', rack: 0, wheels: 1, finish: 1 },
        rubber: 2,
        sets: [0, 2],
      })
    )
  )
  await a.reload()
  await a.click('#create')
  await a.selectOption('#map', '2')
  await a.selectOption('#limit', '2')
  await a.fill('#roomName', 'Fir pass')
  await a.click('#host')
  await a.waitForFunction(() => window.state?.().me && !document.querySelector('#load'), null, {
    timeout: 60000,
  })
  console.log('Host loaded')
  const code = await a.evaluate(() => state().session.code)
  assert.equal(await a.evaluate(() => state().route.map), 2)
  await b.click('#join')
  await b.getByText('Fir pass', { exact: false }).first().click()
  await b.waitForFunction(
    () => window.state?.().cars.size === 2 && !document.querySelector('#load'),
    null,
    { timeout: 60000 }
  )
  console.log('Guest loaded')
  await a.bringToFront()
  console.log(
    'Host status',
    await a.evaluate(() => [
      state().cars.size,
      state().net.readyState,
      document.querySelector('#players').innerText,
    ])
  )
  await a.waitForFunction(() => state().cars.size === 2, null, { polling: 100, timeout: 60000 })
  const uid = await a.evaluate(() => state().me.id)
  const remote = await b.evaluate((id) => {
    const m = state().models.get(id).model
    return [
      m.paint.color.getHexString(),
      m.rack.visible,
      state().cars.get(id).build.rubber,
      m.style.wheels,
    ]
  }, uid)
  assert.deepEqual(remote, ['a321ba', false, 2, 1])
  console.log('Remote paint, rack, wheels and tire choice passed')
  await a.keyboard.down('w')
  await a.waitForFunction(() => state().own.s > 0.3, null, { polling: 100, timeout: 60000 })
  await a.keyboard.up('w')
  await b.bringToFront()
  await b.waitForFunction((id) => state().models.get(id)?.pose.s > 0.15, uid)
  console.log('Guest saw movement')
  await a.evaluate(() => state().net.close())
  await b.waitForFunction(() => state().session.host === state().me.id)
  await a.bringToFront()
  await a.waitForFunction(() => state().net.readyState === 1 && state().session.host !== state().me.id)
  assert.equal(await a.evaluate(() => state().me.id), uid)
  assert.equal(await a.evaluate(() => state().session.code), code)
  await a.evaluate(() => state().net.send(JSON.stringify({ type: 'restart', build: state().own.build })))
  await b.waitForFunction(
    (id) => state().cars.get(id)?.version === 1 && state().cars.get(id).s === 0,
    uid,
    { polling: 100 }
  )
  assert.deepEqual(errors, [])
  console.log('Two browser contexts joined, synced motion, migrated host and reconnected')
} finally {
  if (guest !== browser) await guest.close()
  await browser.close()
}
