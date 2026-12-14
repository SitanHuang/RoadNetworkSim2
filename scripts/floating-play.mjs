import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (cmd) =>
    page
      .locator('[data-action="' + cmd + '"]')
      .first()
      .click()
  const panel = page.locator('#panel')
  const windows = page.locator('.floating')
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('tool/districts')
  const map = await page.locator('#map').boundingBox()
  for (const [left, right] of [
    [50, 410],
    [460, 830],
  ]) {
    await click('district/new')
    for (const [x, y] of [
      [left, 50],
      [right, 50],
      [right, 500],
      [left, 500],
    ])
      await page.mouse.click(map.x + x, map.y + y)
    await page.keyboard.press('Enter')
    await click('district/list')
  }
  const rows = panel.locator('[data-action^="district-id/"]')
  await rows.nth(0).click({ modifiers: ['Shift'] })
  assert.equal(await windows.count(), 1)
  assert.equal(await panel.locator('h1').innerText(), 'Districts')
  await rows.nth(1).click()
  await panel.locator('.float-button').click()
  assert.equal(await windows.count(), 2)
  const a = windows.nth(0),
    b = windows.nth(1)
  await a.locator('[data-option="district/period/60"]').click()
  await page.keyboard.press('Delete')
  assert.ok(await panel.locator('[data-action="district/remove"]').isVisible())
  assert.ok(await b.locator('[data-option="district/period/1440"].on').isVisible())
  assert.ok(await panel.locator('[data-action="district/period/1440"].on').isVisible())
  assert.notEqual(
    await a.locator('.head b').first().innerText(),
    await b.locator('.head b').first().innerText(),
  )
  await b.locator('.floating-body').evaluate((el) => (el.scrollTop = 160))
  assert.equal(await a.locator('.floating-body').evaluate((el) => el.scrollTop), 0)
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'districts.png') })
  await b.locator('[data-float="collapse"]').click()
  const pos = await b.boundingBox()
  await page.mouse.move(pos.x + 75, pos.y + 15)
  await page.mouse.down()
  await page.mouse.move(125, 185, { steps: 6 })
  await page.mouse.up()
  assert.ok(Math.abs((await b.boundingBox()).x - 50) < 3)
  await b.locator('[data-float="collapse"]').click()
  await b.locator('[data-float="close"]').click()
  await a.locator('[data-float="close"]').click()
  await click('stats')
  await page
    .locator('dialog [data-action^="focus/"]')
    .first()
    .click({ modifiers: ['Shift'] })
  await page.locator('dialog .floating').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('body > .floating').waitFor()
  await a.locator('[data-option="roadstats/history"]').click()
  await a.locator('[data-link^="node-id/"]').first().click()
  assert.equal(await windows.count(), 2)
  await click('tool/search')
  await panel
    .locator('[data-action^="zone-id/"]')
    .first()
    .click({ modifiers: ['Shift'] })
  await panel
    .locator('[data-action^="zone-id/"]')
    .nth(1)
    .click({ modifiers: ['Shift'] })
  await page.waitForFunction(
    () =>
      !Array.from(document.querySelectorAll('.floating')).some((w) =>
        w.textContent.includes('Reading active journeys'),
      ),
  )
  assert.equal(await windows.count(), 4)
  assert.equal(await page.locator('.floating [data-field],.floating [id]').count(), 0)
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 1024, height: 680 })
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.floating')].every(
      (w) => w.getBoundingClientRect().right <= innerWidth,
    ),
  )
  await click('files')
  await click('examples')
  await click('new/empty')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'New town')
  assert.equal(await windows.count(), 0)
  assert.deepEqual(errors, [])
  console.log('Floating comparison checks passed')
} finally {
  await browser.close()
}
