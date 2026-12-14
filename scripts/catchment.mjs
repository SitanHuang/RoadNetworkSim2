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
  const first = (key) => page.locator(`#panel [data-action^="${key}"]`).first()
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
  await click('tool/search')
  await page.locator('#query').fill('LaSalle')
  await first('zone-id/').click()
  await click('reach/open')
  await shot('access-today')
  assert.match(await panel.innerText(), /Residents within 30 min/)
  const target = await panel.locator('.access b').first().textContent()
  await click('reach-mode/transit')
  await click('reach-minutes/15')
  const origin = first('reach-origin/')
  await origin.hover()
  await shot('access-hover')
  await origin.click()
  await shot('access-transit')
  assert.match(await panel.innerText(), /Expected wait/)
  assert.ok(await panel.locator('.access-leg').count())
  await click('reach/swap')
  assert.notEqual(await panel.locator('.access b').first().textContent(), target)
  await click('reach/swap')
  assert.equal(await panel.locator('.access b').first().textContent(), target)
  await click('reach/refresh')
  await click('reach-minutes/45')
  await click('reach-mode/car')
  await shot('access-car')
  await click('reach-mode/walk')
  await shot('access-walk')
  await page.keyboard.press('F1')
  assert.match(await page.locator('#wiki-title').innerText(), /Destination access/)
  await click('close')
  await page.keyboard.press('Escape')
  await page.locator('[data-action="reach/open"]').waitFor()
  await click('reach/open')
  await click('layer/speed')
  await page.locator('#legend [data-action="traffic-metric/queue"]').waitFor()
  await page.locator('[data-action="reach/open"]').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Destination access, reverse journeys, coverage periods, mode selection and help passed.',
  )
} finally {
  await browser.close()
}
