// UI | production/qa/evidence | blocking
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: await binary.executablePath(),
  args: binary.args,
})
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 720 } })
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err)
  })
  await page.goto('http://127.0.0.1:' + process.env.PORT)
  const shot = async (name) => {
    await page.screenshot({ path: 'production/qa/evidence/' + name + '.png', timeout: 60000 })
    console.log(name)
  }
  await page.waitForSelector('#home.ready')
  await shot('menu')
  for (const id of ['create', 'join', 'settings', 'controls']) {
    await page.click('#' + id)
    if (id === 'settings') {
      await page.selectOption('#quality', 'Low')
      await page.check('#counter')
      await page.check('#invert')
    }
    await shot(id)
    await page.getByRole('button', { name: 'Back', exact: true }).click()
  }
  await page.click('#garage')
  await page.selectOption('#finish', '1')
  await page.selectOption('#wheels', '2')
  await page.selectOption('#rack', '0')
  await page.selectOption('#bumper', '1')
  await page.selectOption('#lamps', '1')
  await page.selectOption('#extra', '1')
  await page.fill('#paint', '#218c91')
  await page.selectOption('#compound', '2')
  assert(await page.isDisabled('#saveBuild'))
  await page.selectOption('#compound', '0')
  await shot('garage')
  await page.click('#saveBuild')
  await page.reload()
  await page.waitForSelector('#home.ready')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hreben1')))
  assert.deepEqual(saved.style, {
    paint: '#218c91',
    finish: 1,
    wheels: 2,
    rack: 0,
    bumper: 1,
    lamps: 1,
    extra: 1,
  })
  await page.click('#play')
  await shot('loading')
  await page.waitForSelector('#load', { state: 'detached', timeout: 60000 })
  await page.waitForFunction(() => document.querySelector('#fps').textContent.includes('FPS'))
  await shot('driving')
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog[open]')
  await shot('pause')
  await page.getByText('Quit to Menu', { exact: true }).click()
  await page.waitForSelector('#home.ready')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
