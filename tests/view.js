import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
const images = await mkdtemp(tmpdir() + '/hreben-')
console.log('Screenshots', images)
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import binary from '@sparticuz/chromium'
const browser = await chromium.launch({
  executablePath: await binary.executablePath(),
  args: binary.args,
})
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 690 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.message)
  })
  page.on('console', (e) => {
    if (e.type() === 'error') {
      errors.push(e.text())
      console.log(e.text().slice(0, 800))
    }
  })
  await page.route('**/main.js', async (route) => {
    const res = await route.fetch()
    await route.fulfill({
      response: res,
      body: (await res.text())
        .replace(/antialias:\s*true/, 'antialias:false,preserveDrawingBuffer:true')
        .replace(
          /renderer\.render\(scene,\s*camera\)/,
          'if(!window.drawn){renderer.render(scene,camera);window.drawn=true}'
        )
        .concat(';window.readGame=()=>({me,own,seat,models,scene,view,world,camera,route,send,rig})'),
    })
  })
  await page.addInitScript(() =>
    localStorage.setItem('hreben1', JSON.stringify({ level: Number(location.hash.slice(1)) }))
  )
  for (const level of process.argv
    .slice(2)
    .map(Number)
    .concat(process.argv.length === 2 ? [0] : [])) {
    await page.goto(
      'http://127.0.0.1:' + (process.env.PORT || 5173) + '/?room=automated-check-' + level + '#' + level
    )
    await page.waitForFunction(() => window.drawn)
    assert.equal(await page.evaluate(() => readGame().route.map), level)
    await page.screenshot({ path: images + '/region' + level + '.png', timeout: 45000 })
    console.log('Rendered', level)
    if (!level) {
      await page.locator('#guide').click()
      assert(await page.locator('#dialog').isVisible())
      await page.keyboard.press('Escape')
      await page.keyboard.press('r')
      await page.waitForFunction(() => document.body.classList.contains('walking'))
      await page.waitForTimeout(470)
      assert.equal(
        await page.evaluate(
          () => readGame().camera.position.y > 1.38 && readGame().camera.position.y < 1.9
        ),
        true
      )
      async function walk(key, condition) {
        await page.keyboard.down(key)
        try {
          await page.waitForFunction(condition, null, { timeout: 6000 })
        } catch (error) {
          console.log('Walk stopped', key, await page.evaluate(() => readGame().me))
          throw error
        } finally {
          await page.keyboard.up(key)
        }
      }
      // Clear the stand's 1.84 m walk collision radius before crossing its center.
      await walk('w', () => readGame().me.s > 7.59)
      await walk('d', () => readGame().me.x > 6.08)
      await page.waitForFunction(() => document.querySelector('#action').innerText.includes('Fuel can'))
      await page.keyboard.press('e')
      await page.waitForFunction(() => readGame().me.carry === 'can', null, { timeout: 3000 })
      await walk('a', () => readGame().me.x < 0.18)
      await walk('s', () => readGame().me.s < 2.86)
      await page.keyboard.press('x')
      await page.waitForFunction(() => !readGame().me.carry)
      await page.keyboard.press('e')
      await page.waitForFunction(() => readGame().me.carry === 'can')
      await page.keyboard.press('g')
      await page.waitForFunction(() => readGame().own.can)
      await page.waitForFunction(() => readGame().models.get(readGame().own.id).model.items[1].visible)
      console.log('Walk, collect, drop, pick up and mount canister passed')
      await page.keyboard.press('r')
      await page.waitForFunction(() => !document.body.classList.contains('walking'))
      await page.keyboard.press('Shift')
      await page.waitForFunction(() => document.querySelector('#gear').textContent === '2')
      await page.keyboard.press('Control')
      await page.keyboard.press('w')
      console.log('Help, on-foot view, seat and gear passed')
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
