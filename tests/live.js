import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
const browser = await chromium.launch({
  executablePath: await binary.executablePath(),
  args: binary.args,
})
try {
  const page = await browser.newPage({ viewport: { width: 940, height: 600 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.route('**/main.js', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()) + ';window.look=()=>rig.angles;window.options=settings',
    })
  })
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?room=live-check')
  await page.waitForSelector('#load', { state: 'detached', timeout: 60000 })
  const frames = await page.evaluate(async () => {
    const times = []
    for (let i = 0; i < 5; i++) times.push(await new Promise(requestAnimationFrame))
    return times
  })
  console.log('Frame times', frames)
  const lever = await page.locator('#gate').boundingBox()
  await page.mouse.move(lever.x + (lever.width * 26) / 180, lever.y + (lever.height * 26) / 110)
  await page.mouse.down()
  await page.mouse.move(lever.x + (lever.width * 26) / 180, lever.y + (lever.height * 84) / 110, {
    steps: 2,
  })
  await page.mouse.up()
  await page.waitForFunction(() => document.getElementById('gear').textContent === '2', null, {
    timeout: 60000,
  })
  await page.mouse.click(400, 265)
  await page.waitForFunction(() => document.pointerLockElement?.id === 'view')
  const [before, after, inverted] = await page.evaluate(() => {
    const move = () =>
      document.dispatchEvent(new MouseEvent('mousemove', { movementX: 20, movementY: 20 }))
    // Sample all deltas within one task so a native cursor warp cannot interleave.
    const before = look()
    move()
    const after = look()
    options.invert = true
    options.sensitivity = 2
    move()
    return [before, after, look()]
  })
  assert(after[0] < before[0] && after[1] > before[1])
  assert(inverted[1] < before[1])
  await page.keyboard.down('v')
  const fixed = await page.evaluate(() => look())
  // Playwright's absolute mouse warps vary across headless platforms under pointer lock.
  await page.evaluate(() =>
    document.dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: -80 }))
  )
  assert.equal(await page.locator('#stick').evaluate((el) => el.style.top), '26px')
  assert.deepEqual(await page.evaluate(() => look()), fixed)
  await page.keyboard.up('v')
  await page.waitForFunction(() => document.querySelector('#gear').textContent === '1')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.pointerLockElement && document.querySelector('dialog').open)
  await page.locator('#content button.primary').click()
  await page.waitForFunction(
    () => document.pointerLockElement?.id === 'view' && !document.querySelector('dialog').open
  )
  console.log('Pointer lock, V shift, pause, click to resume passed')
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.getElementById('speed').innerText) > 1, null, {
    timeout: 60000,
  })
  await page.keyboard.up('w')
  assert.deepEqual(errors, [])
  console.log('Live renderer, shifter and throttle passed')
} finally {
  await browser.close()
}
