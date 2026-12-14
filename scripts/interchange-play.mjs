import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1536, height: 960 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(8000)
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  const shot = async (name) => {
    await page.waitForTimeout(180)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(await page.locator('#panel').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await click('examples')
  await click('new/chicago-rush')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  const find = async () => {
    await page.keyboard.press('Control+f')
    await page.fill('#query', 'Junction 4427')
    await click('node-id/4427')
  }
  await find()
  const map = await page.locator('#map').boundingBox()
  const x = map.x + map.width / 2,
    y = map.y + map.height / 2
  await click('tool/road')
  const field = (key) => page.locator('#panel [data-field="' + key + '"]')
  await field('kind').selectOption('ramp')
  await click('shape/curve')
  await field('bridge').check()
  await field('roadName').fill('Kennedy connector')
  await field('roadName').blur()
  for (const [dx, dy] of [
    [-360, -12],
    [0, 0],
    [-14, -360],
  ]) {
    await page.mouse.click(x + dx * 0.8, y + dy * 0.8)
  }
  await page.mouse.click(x, y, { button: 'right' })
  await shot('interchange-flyover')
  await find()
  await field('approach').selectOption('4818')
  assert.match(await field('approach').locator('option:checked').innerText(), /C · Eisenhower/)
  assert.match(await page.locator('#panel').innerText(), /D · left/)
  await field('turn/4818/4820').uncheck()
  await shot('interchange-restriction')
  assert.equal(await field('turn/4818/4820').isChecked(), false)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
