import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(7000)
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  const panel = page.locator('#panel')
  const shot = async (name, selector = '#panel') => {
    await page.waitForTimeout(170)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(
      await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' overflow',
    )
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await click('new/chicago-rush')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  await click('layer/speed')
  await click('traffic-metric/signals')
  await page.waitForSelector('[data-action="map-window/15"].on')
  await page.mouse.move(33, 90)
  await shot('signals-map', '#legend')
  const report = page.locator('dialog .signal-report')
  await click('stats')
  await click('window/60')
  await report.scrollIntoViewIfNeeded()
  assert.match(await report.innerText(), /46 of 26,973/)
  await shot('signals-table', 'dialog')
  await report.locator('[data-action="node-id/3275"]').first().click()
  await page.waitForSelector('[data-action="road-window/60"].on')
  assert.match(await panel.innerText(), /22 of 32/)
  await panel.getByText('Missed greens', { exact: true }).scrollIntoViewIfNeeded()
  await shot('signals-junction')
  await click('stats')
  await click('window/15')
  await report.locator('[data-action="focus/3282"]').first().click()
  await page.waitForSelector('[data-action="map-window/15"].on')
  assert.match(await panel.innerText(), /5 of 9/)
  await shot('signals-road')
  await click('road-window/60')
  assert.match(await panel.innerText(), /22 of 32/)
  await page.setViewportSize({ width: 1024, height: 720 })
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await shot('signals-dark', '#legend')
  assert.equal(
    await page.locator('#legend button').evaluateAll((buttons) =>
      buttons
        .filter((b) => b.scrollWidth > b.clientWidth + 1)
        .map((b) => b.textContent)
        .join(','),
    ),
    '',
  )
  assert.match(await page.locator('#legend').innerText(), /46 of 26,973/)
  await click('traffic-metric/speed')
  await click('map-window/0')
  await page.waitForSelector('[data-action="map-window/0"].on')
  assert.deepEqual(errors, [])
  console.log('Signal map, periods, junction and road inspection passed offline.')
} finally {
  await browser.close()
}
