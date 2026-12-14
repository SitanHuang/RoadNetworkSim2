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
  await click('examples')
  await click('new/chicago-rush')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  await click('layer/speed')
  await click('traffic-metric/spillback')
  const key = page.locator('#legend')
  await page.locator('[data-action="map-window/15"].on').waitFor()
  assert.equal(await page.locator('[data-action="map-window/0"]').count(), 0)
  console.log('Initial coverage', await key.innerText())
  assert.match(await key.innerText(), /90 samples/)
  await shot('spillback-rush', '#legend')
  await click('stats')
  await click('window/15')
  const north = page.locator('dialog .spill-report [data-road="4410"]')
  await north.scrollIntoViewIfNeeded()
  assert.match(await north.innerText(), /14 of 90/)
  await shot('spillback-rush-table', 'dialog')
  const row = north
  const junction = await row.locator('td').nth(1).innerText()
  const fraction = await row.locator('td').nth(3).innerText()
  await row.locator('[data-action="focus/4410"]').click()
  await panel
    .getByText(/Spillback at/)
    .first()
    .waitFor()
  console.log('Inspection', (await panel.innerText()).slice(0, 620))
  await panel
    .locator('.road-line')
    .filter({ hasText: 'Spillback at' })
    .first()
    .scrollIntoViewIfNeeded()
  await shot('spillback-inspect')
  const entry = panel
    .locator('.road-line')
    .filter({ hasText: 'Spillback at' })
    .filter({ hasText: junction })
  assert.ok((await entry.innerText()).includes(fraction))
  await entry.locator('button').click()
  assert.match(await panel.innerText(), /Control/)

  await click('traffic-metric/speed')
  const map = await page.locator('#map').boundingBox()
  for (const [id, reading] of [
    [3107, /0 of 7 greens missed/],
    [4410, /Entry blocked.*14 of 90/],
  ]) {
    await page.keyboard.press('Control+f')
    await page.fill('#query', 'Road ' + id)
    await click('focus/' + id)
    await page.mouse.move(map.x + map.width / 2, map.y + map.height / 2)
    const tip = page.locator('#tip')
    await tip.waitFor()
    assert.match(await tip.innerText(), reading)
    await shot('speed-' + id, '#tip')
  }
  await page.keyboard.press('Escape')
  await click('traffic-metric/spillback')
  await click('rate/300')
  await page.waitForFunction(
    () => document.querySelector('#clock').textContent >= '18:40',
    undefined,
    { timeout: 120000 },
  )
  await click('pause')
  await shot('spillback-map', '#legend')
  console.log('After ten minutes', await key.innerText())
  assert.match(await key.innerText(), /\d+ samples/)
  await page.setViewportSize({ width: 1024, height: 720 })
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await shot('spillback-dark', '#legend')
  assert.equal(
    await key
      .locator('button')
      .evaluateAll((buttons) => buttons.filter((b) => b.scrollWidth > b.clientWidth + 1).length),
    0,
  )
  await click('stats')
  await click('window/15')
  // Five minutes of the original 15-minute window remain. Earlier
  // readings have missed-green counts but no individual queue sizes.
  const signals = page.locator('dialog .signal-report')
  await signals.scrollIntoViewIfNeeded()
  assert.match(await signals.innerText(), /Through/)
  const measured = signals.locator('td[title*="Initial queues"]').first()
  assert.match(await measured.innerText(), /%\*/)
  const label = await measured.getAttribute('title')
  assert.match(label, /through.*still waiting per green/)
  await shot('signals-through-stats', 'dialog')
  await measured.locator('xpath=..').locator('[data-action^="focus/"]').click()
  const counts = panel.locator('.road-line').filter({ hasText: 'Initial queues' }).first()
  await counts.scrollIntoViewIfNeeded()
  assert.match(await counts.innerText(), /through/)
  await shot('signals-through-inspect')
  assert.deepEqual(errors, [])
  console.log('Spillback sampling, map and inspection passed offline.')
} finally {
  await browser.close()
}
