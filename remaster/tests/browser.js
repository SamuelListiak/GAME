// Playwright QA inventory • only real keyboard, mouse and touchscreen actions.
// Desktop: register, refuse unsaved entry, purchase kit, fit, compare bumper previews,
// mount, save, shift both ways, drive, stop, exit, map selection and keyboard toggle.
// Mobile viewport: login layout, incorrect password, reconnect and verify saved balance.
// Screenshots and DOM bounds provide evidence for a separate visual review.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
import { basic, CFG } from '../shared/config.js'
import { mountains } from '../shared/world.js'

const timeout = 60000
const server = spawn(process.execPath, [fileURLToPath(new URL('../server/main.js', import.meta.url))], {
  env: { ...process.env, RIDGE_DB: ':memory:', PORT: '0', HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const exit = once(server, 'exit')
const errors = []
let browser, page, url, balance
async function open(viewport, mobile = false) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    isMobile: mobile,
    hasTouch: mobile,
  })
  page = await context.newPage()
  page.setDefaultTimeout(timeout)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.locator('#login form').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await capture(mobile ? 'mobile-login' : 'login', [
    '#login h1',
    '#login input',
    '#login button[type=submit]',
  ])
  return context
}
async function capture(name, selectors) {
  const path = '/tmp/ride-' + name + '.png'
  await page.screenshot({ path, scale: 'css' })
  console.log(path)
  assert.deepEqual(errors, [])
  const clipped = await page.evaluate((selectors) => {
    const out = []
    for (const selector of selectors) {
      const items = document.querySelectorAll(selector)
      if (!items.length) out.push(selector + ' missing')
      for (const node of items) {
        const { left, right, top, bottom, width, height } = node.getBoundingClientRect()
        if (
          !width ||
          !height ||
          left < -1 ||
          right > innerWidth + 1 ||
          top < -1 ||
          bottom > innerHeight + 1
        )
          out.push(selector)
      }
    }
    return out
  }, selectors)
  assert.deepEqual(clipped, [], name + ' viewport')
}
const button = (name) => page.getByRole('button', { name })
const key = (code) => page.keyboard.press('Key' + code)
async function untilText(selector, pattern) {
  await page.locator(selector).filter({ hasText: pattern }).waitFor()
}
async function credentials(password) {
  await page.locator('input[name=driver]').fill('HorskýTest')
  await page.locator('input[name=password]').fill(password)
}
const pass = 'jazda-iba-v-ram'
async function assemble() {
  await button('Nový účet').click()
  await credentials(pass)
  await button(/Vytvoriť účet/).click()
  await page.locator('#showroom[open]').waitFor()
  assert.equal(await page.locator('[data-car]').count(), 2)
  await capture('lipa', ['#showroom .primary', '#showroom h2'])
  await button(/Iskra GT/).click()
  await page.keyboard.press('ArrowRight')
  await capture('iskra', ['#showroom .primary', '#showroom h2'])
  await button(/Vybrať rám zdarma/).click()
  await untilText('#money', /^5000 \$$/)
  await key('R')
  await untilText('#notice', /Dokonči montáž/)
  await capture('garage', ['#view', '#keys', '#hint', '#money'])
  await key('B')
  await untilText('#panel h2', 'Iskra GT')
  await button('Autá').click()
  await button(/Otvoriť 3D/).click()
  assert.equal(await page.locator('[data-car]').count(), 5)
  await button(/Toro V12/).click()
  assert.ok(await page.locator('#showroom .primary').isDisabled())
  await button(/Späť/).click()
  await button('Obchod').click()
  const kit = button(/Kúpiť základnú sadu/)
  assert.match(await kit.innerText(), /4300/)
  await kit.click()
  await button('Namontovať základné diely').click()
  await untilText('#panel section', basic.length + ' / ' + basic.length)
  await button('Obchod').click()
  await capture('notebook', ['#panel', '#feedback', '#panel .primary'])
  await button(/^Navijak/).click()
  await button(/Montáž.*\(1\)/).click()
  await button(/^Navijak/).click()
  await untilText('#panel button.active', 'Predný')
  await capture('front', ['#panel', '#panel button'])
  await button('Zadný').click()
  await untilText('#panel button.active', 'Zadný')
  await capture('rear', ['#panel', '#panel button'])
  await button('Potvrdiť').click()
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await key('B')
  await button(/^Montáž/).click()
  await button('Premiestniť navijak').waitFor()
  await button('Uložiť auto').click()
  await untilText('#feedback', /Uložené|Auto uložené/)
  balance = (await page.locator('#panel strong.gold').innerText()).trim()
  const cash = Number.parseInt(balance, 10)
  assert.ok(
    cash >= 700 - CFG.prices.winch * (1 + CFG.marketLimit) &&
      cash <= 700 - CFG.prices.winch * (1 - CFG.marketLimit)
  )
  await button(/Zavrieť/).click()
}
async function drive() {
  await key('R')
  await untilText('#dash i', '1')
  await key('E')
  await untilText('#dash i', '2')
  await key('Q')
  await untilText('#dash i', '1')
  await page.keyboard.down('KeyW')
  try {
    await page.waitForFunction(() => Number(document.querySelector('#dash b')?.textContent) >= 8, null, {
      polling: 100,
    })
    await capture('drive', ['#dash', '#keys', '#target'])
  } finally {
    await page.keyboard.up('KeyW')
  }
  await page.keyboard.down('KeyS')
  try {
    await untilText('#dash b', /^0$/)
  } finally {
    await page.keyboard.up('KeyS')
  }
  await key('R')
  await untilText('#keys', 'Nastúpiť')
  await capture('exit', ['#view', '#keys'])
  await key('M')
  await page.locator('.map canvas').waitFor()
  assert.equal(await page.locator('.map [data-id]').count(), mountains.length)
  await capture('map', ['#panel', '.map canvas', '#close'])
  await button('Benzínka').click()
  await untilText('#place', 'Benzínka')
  await key('M')
  await button('Moja garáž').click()
  await untilText('#place', 'Moja garáž')
  await key('M')
  await page.locator('.map [data-id="2"]').click()
  await untilText('#place', mountains[1].name)
  await key('M')
  await page.locator('.map canvas').waitFor()
  await key('M')
  await page.locator('#panel').waitFor({ state: 'hidden' })
}
async function reconnect() {
  await button('Nový účet').tap()
  await credentials(pass)
  await button(/Vytvoriť účet/).tap()
  await page.locator('#showroom[open]').waitFor()
  await capture('mobile-cars', ['#showroom .primary', '#showroom h2', '#showroom .choices'])
  await button(/Späť/).tap()
  await button('Prihlásiť sa').tap()
  await credentials('incorrect-local-test')
  await button(/Vstúpiť do garáže/).tap()
  await untilText('#error', /Nesprávne/)
  await credentials(pass)
  await button(/Vstúpiť do garáže/).tap()
  await untilText('#money', balance)
  await untilText('#keys', 'Nastúpiť')
  await capture('mobile-return', ['#view', '#money', '#keys', '#hint'])
  assert.deepEqual(errors, [])
}
try {
  const output = await Promise.race([
    once(server.stdout, 'data', { signal: AbortSignal.timeout(timeout) }),
    exit.then(([code]) => {
      throw Error('Test server stopped with code ' + code)
    }),
  ])
  url = String(output[0]).trim()
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
  assert.ok((await fetch(url)).ok)
  browser = await chromium.launch({
    executablePath: await binary.executablePath(),
    args: binary.args.filter(
      (a) => a !== '--disable-web-security' && a !== '--allow-running-insecure-content'
    ),
    headless: true,
    timeout,
  })
  const desktop = await open({ width: 1200, height: 800 })
  await assemble()
  await drive()
  await desktop.close()
  const mobile = await open({ width: 390, height: 844 }, true)
  await reconnect()
  await mobile.close()
  console.log('Passed desktop drive and mobile login recovery. Balance', balance)
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(
      'Browser errors',
      errors,
      await page
        .locator('body')
        .innerText({ timeout: 3000 })
        .catch(() => ''),
      'Status',
      await page
        .locator('#notice, #error, #feedback')
        .allTextContents()
        .catch(() => [])
    )
    await page.screenshot({ path: '/tmp/ride-failure.png', timeout: 12000 }).catch(() => {})
  }
  throw error
} finally {
  await browser?.close()
  server.kill()
  await exit
}
