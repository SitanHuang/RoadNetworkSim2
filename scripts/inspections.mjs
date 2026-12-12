import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')

const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(12000)
  const action = (key) => page.locator(`[data-action="${key}"]`).first()
  const click = (key) => action(key).click()
  const panel = page.locator('#panel')
  const shot = async (name) => {
    await page.waitForTimeout(200)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(
      await panel.evaluate((p) => p.scrollWidth <= p.clientWidth + 1),
      name + ' panel overflow',
    )
  }
  const held = page.locator('#held')
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('demand-clock')
  await shot('clock')
  await click('demand/08:00')
  assert.equal(await held.innerText(), 'Demand 08:00')
  const tick = Number(await page.locator('#clock').getAttribute('data-tick'))
  await click('rate/120')
  await page.waitForFunction(
    (start) => Number(document.querySelector('#clock').dataset.tick) >= start + 330,
    tick,
  )
  await click('pause')
  await click('layer/speed')
  await click('map-window/180')
  await page.waitForSelector('[data-action="map-window/180"].on')
  await shot('traffic-history')
  await click('layer/flow')
  await page.waitForSelector('[data-action="map-window/180"].on')
  await click('map-window/15')
  await shot('volume-history')
  await panel.locator('.flat').first().click()
  await page.waitForSelector('[data-action="road-window/15"].on')
  await click('layer/speed')
  await click('map-window/30')
  await page.waitForSelector('[data-action="road-window/30"].on')
  await shot('queue-summary')
  await click('roadstats/modes')
  await click('road-window/720')
  await page.waitForSelector('[data-action="map-window/720"].on')
  assert.equal(await panel.locator('.mode-table').count(), 2)
  await shot('road-modes')
  await click('roadstats/history')
  assert.ok(await action('road-window/720').evaluate((b) => b.classList.contains('on')))
  await shot('long-history')
  await click('roadstats/demand')
  const place = panel.locator('[data-action^="zone-id/"]').first()
  // The last ten-second sample can still rank a road after its queue clears.
  // Advance until a trip with a district endpoint reaches that road.
  if (!(await place.count())) {
    await click('rate/5')
    await place.waitFor({ timeout: 30000 })
    await click('pause')
  }
  await place.hover()
  await shot('hover')
  const before = await page.locator('#map').screenshot()
  await place.click({ button: 'right' })
  await shot('center')
  assert.ok(!before.equals(await page.locator('#map').screenshot()))
  await place.click()
  await panel.locator('.mode-table').waitFor()
  await shot('district-live')
  await click('district-window/1440')
  await shot('district-day')
  assert.match(await panel.innerText(), /Completed journeys/)
  await click('district-window/0')
  await panel.locator('.mode-table').waitFor()
  await click('demand-clock')
  await page.locator('#demand-at').fill('02:17')
  await click('demand/custom')
  await click('save')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await held.waitFor()
  assert.equal(await held.innerText(), 'Demand 02:17')
  await click('demand-clock')
  await click('demand/live')
  assert.ok(await held.isHidden())
  assert.deepEqual(errors, [])
  console.log(
    'Demand, map periods, directional modes, previews, district statistics and save reload passed offline.',
  )
} finally {
  await browser.close()
}
