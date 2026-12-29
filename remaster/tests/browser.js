// Playwright QA inventory • only real keyboard, mouse and touchscreen actions.
// Desktop: register, refuse unsaved entry, purchase kit, fit, compare bumper previews,
// mount, save, shift both ways, drive, stop, exit, map selection and keyboard toggle.
// Mobile viewport: login layout, incorrect password, reconnect and verify saved balance.
// Screenshots and DOM bounds provide evidence for a separate visual review.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
import { CFG } from '../shared/config.js'
import { mountains } from '../shared/world.js'

const timeout = 60000
const server = spawn(process.execPath, [fileURLToPath(new URL('../server/main.js', import.meta.url))], {
  env: { ...process.env, RIDGE_DB: ':memory:', PORT: '0', HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true,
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
  const path = join(tmpdir(), 'ride-' + name + '.png')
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
  await button(/Iskra/).click()
  await page.keyboard.press('ArrowRight')
  await capture('iskra', ['#showroom .primary', '#showroom h2'])
  await button(/Vybrať rám zdarma/).click()
  await untilText('#money', CFG.cash + ' $')
  await key('R')
  await untilText('#notice', /Dokonči montáž/)
  await capture('garage', ['#view', '#keys', '#hint', '#money'])
  await key('B')
  await untilText('#panel h2', '0/6')
  assert.equal(await page.locator('.buildApps button').count(), 2)
  await page.locator('#bodyApp').click()
  assert.equal(await page.locator('#design optgroup option').count(), 72)
  await page.selectOption('#design', '66')
  assert.ok(await page.locator('#fit').isDisabled())
  await page.locator('[data-slot="5"]').click()
  await page.locator('#awards').click()
  await page.locator('#tryWinch').click()
  await capture('bumper', ['#tryWinch', '#awards', '#fit', '.variants'])
  await page.locator('#reset').click()
  await page.locator('[data-category="0"]').click()
  await page.locator('[data-choice="0"]').click()
  await page.locator('#fit').click()
  await untilText('#panel h2', '1/6')
  await page.locator('#bodyApp').click()
  await page.selectOption('#design', '24')
  assert.ok(await page.locator('#fit').isDisabled())
  await page.selectOption('#design', '0')
  await page.locator('#fit').click()
  await untilText('#bodyApp small', /6 \/ 6/)
  await capture('notebook', ['#panel', '#feedback', '#panel .primary'])
  await page.locator('#tuneApp').click()
  assert.equal(await page.locator('.packingList > span').count(), 8)
  await page.locator('#fit').click()
  await untilText('#rating', 'Osadené T1')
  await page.locator('[data-level="2"]').click()
  await capture('engine', ['#showroom .primary', '#showroom h2', '.levels'])
  await page.locator('[data-level="3"]').click()
  assert.ok(await page.locator('#fit').isDisabled())
  await page.locator('[data-system="wheels"]').click()
  assert.equal(await page.locator('[data-rim]').count(), 20)
  await page.locator('[data-rim="18"]').click()
  await capture('wheels', ['.rimGrid', '#fit'])
  await page.locator('#fit').click()
  await untilText('#reason', /Tuning osadený|Už osadené/)
  await page.locator('[data-section="awd"]').click()
  await page.locator('[data-system="winch"]').click()
  await capture('front', ['#fit', '[data-side="front"]'])
  await page.locator('[data-side="rear"]').click()
  await capture('rear', ['#fit', '[data-side="rear"]'])
  await page.locator('#fit').click()
  await untilText('[data-system="winch"] small', '✓')
  await page.locator('#showroom .leave').click()
  await page.locator('#saveBuild').click()
  await untilText('#feedback', /Uložené|Auto uložené/)
  const cash = Number.parseInt(
    (await page.locator('#panel strong.gold').innerText()).replace(/\s/g, ''),
    10
  )
  balance = cash + ' $'
  const budget = CFG.cash - 4300
  assert.ok(
    cash >= budget - CFG.prices.winch * (1 + CFG.marketLimit) &&
      cash <= budget - CFG.prices.winch * (1 - CFG.marketLimit)
  )
  await page.locator('#leaveBook').click()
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
  assert.equal(await page.locator('.map [data-id]').count(), 11)
  assert.equal(await page.locator('.map [data-id=\"12\"]').count(), 0)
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
  browser = await chromium.launch(
    process.platform === 'win32'
      ? {
          channel: 'chrome',
          args: ['--force-high-performance-gpu'],
          headless: true,
          timeout,
        }
      : {
          executablePath: await binary.executablePath(),
          args: binary.args.filter(
            (a) => a !== '--disable-web-security' && a !== '--allow-running-insecure-content'
          ),
          headless: true,
          timeout,
        }
  )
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
    await page.screenshot({ path: join(tmpdir(), 'ride-failure.png'), timeout: 12000 }).catch(() => {})
  }
  throw error
} finally {
  await browser?.close()
  server.kill()
  await exit
}
