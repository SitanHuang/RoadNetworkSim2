import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const panel = page.locator('#panel')
  const dialog = page.locator('dialog')
  const click = (key) =>
    page
      .locator('[data-action="' + key + '"]')
      .first()
      .click()
  const field = (key) => page.locator('[data-field="' + key + '"]')
  const change = async (key, value) => {
    await field(key).fill(value)
    await field(key).blur()
  }
  const close = () => dialog.getByRole('button', { name: 'Close', exact: true }).click()
  const find = async (name) => {
    await page.keyboard.press('Control+f')
    await page.fill('#query', name)
    await page
      .locator('#results [data-action^="zone-id/"]')
      .filter({ hasText: name })
      .first()
      .click()
  }
  const shot = async (name) => {
    await page.mouse.move(45, 88)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'mobility-' + name + '.png') })
    for (const root of [panel, page.locator('#ribbon')])
      assert.ok(
        await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        name + ' overflow',
      )
  }
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  page.setDefaultTimeout(7000)
  await click('stats')
  await click('trial/open')
  await click('trial/pin')
  await close()
  await click('city')
  const toggle = field('mobility/enabled')
  assert.equal(await toggle.isChecked(), true)
  await toggle.uncheck()
  assert.equal(await field('mobility/availability').count(), 0)
  await toggle.check()
  await change('mobility/availability', '55')
  await change('mobility/parkingFee', '4')
  await field('mobility/reliability').scrollIntoViewIfNeeded()
  await shot('city')
  await close()
  await find('Highfield')
  assert.equal(await field('carAvailability').getAttribute('placeholder'), '55')
  await change('carAvailability', '0')
  await find('Civic Quarter')
  assert.equal(await field('parkingFee').getAttribute('placeholder'), '4')
  await change('parkingSpaces', '0')
  await change('parkingFee', '8')
  await shot('district')
  await change('parkingFee', '')
  assert.equal(await field('parkingFee').getAttribute('placeholder'), '4')
  await click('layer/mobility')
  await click('fit')
  const count = Number(await panel.locator('[data-requests]').getAttribute('data-requests'))
  await click('rate/60')
  await page.waitForFunction(
    (initial) => Number(document.querySelector('[data-requests]')?.dataset.requests) > initial,
    count,
  )
  await click('pause')
  await shot('parking')
  await page.keyboard.press('F1')
  assert.match(await page.locator('#wiki-title').innerText(), /Mobility/)
  await close()
  await click('mobility-metric/transit')
  await click('mobility-metric/drive')
  await click('mobility-metric/unserved')
  await shot('modes')
  await click('stats')
  await dialog.locator('.mobility-stats').scrollIntoViewIfNeeded()
  await shot('stats')
  await dialog.locator('[data-action="mobility-map"]').click()
  await click('stats')
  await click('trial/open')
  const windowMinutes = page.locator('input[name=minutes]')
  assert.equal(await windowMinutes.getAttribute('max'), '1440')
  await windowMinutes.fill('3')
  await page.locator('input[name=multimodal]').check()
  await click('trial/run')
  const table = page.locator('#trial-mode-results')
  await table.waitFor({ timeout: 30000 })
  assert.match(await table.innerText(), /Private car/)
  await table.scrollIntoViewIfNeeded()
  await shot('comparison')
  await close()
  await click('city/mobility')
  await field('theme').selectOption('dark')
  await close()
  await page.setViewportSize({ width: 1024, height: 720 })
  await shot('dark')
  await click('save')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await page.waitForSelector('#panel .values')
  await find('Civic Quarter')
  assert.equal(await field('parkingSpaces').inputValue(), '0')
  await change('parkingSpaces', '')
  assert.equal(await field('parkingSpaces').inputValue(), '')
  await find('Highfield')
  assert.equal(await field('carAvailability').inputValue(), '0')
  assert.deepEqual(errors, [])
  console.log(
    'Offline mobility controls, overrides, maps, live counts, dark mode and snapshots passed.',
  )
} finally {
  await browser.close()
}
