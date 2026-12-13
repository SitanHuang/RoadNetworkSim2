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
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'land-' + name + '.png') })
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

  await click('layer/growth')
  await click('growth-metric/value')
  const metric = field('landMetric')
  await panel.locator('.growth-ranking button').first().waitFor()
  await shot('value')
  const choices = await metric
    .locator('option')
    .evaluateAll((options) => options.map((o) => o.value).filter(Boolean))
  assert.ok(choices.length >= 18)
  for (const choice of choices) {
    await metric.selectOption(choice)
    assert.equal(await metric.inputValue(), choice)
    assert.ok(await panel.locator('.growth-ranking button').count())
    assert.doesNotMatch(await panel.innerText(), /NaN|Infinity|undefined/)
  }
  await click('layer/network')
  await find('Highfield')
  const scores = panel.locator('.site-scores')
  await scores.scrollIntoViewIfNeeded()
  assert.ok(
    await scores
      .locator('button')
      .evaluateAll((buttons) => buttons.every((b) => b.clientHeight < 32)),
    'Suitability labels must fit on one line',
  )
  await shot('zone')
  await click('land-map/housing')
  assert.equal(await metric.inputValue(), 'housing')
  await click('city')
  await field('competition').uncheck()
  await field('theme').selectOption('dark')
  await close()
  await page.setViewportSize({ width: 1024, height: 720 })
  await metric.selectOption('workers45')
  await shot('dark')
  await page.keyboard.press('a')
  await click('district/new')
  const bounds = await page.locator('#map').boundingBox()
  for (const [x, y] of [
    [65, 60],
    [bounds.width - 60, 60],
    [bounds.width - 60, bounds.height - 60],
    [65, bounds.height - 60],
    [65, 60],
  ])
    await page.mouse.click(bounds.x + x, bounds.y + y)
  await panel.getByText('Daytime population').waitFor()
  await panel.getByText('Average resident').scrollIntoViewIfNeeded()
  await shot('district')
  await click('land-map/noise')
  assert.equal(await metric.inputValue(), 'noise')
  await click('growth-metric/value')
  await panel.locator('.growth-ranking [data-action^="district-id/"]').first().waitFor()
  await shot('table')
  await click('help/land')
  assert.match(await page.locator('#wiki-title').innerText(), /Land value/)
  assert.deepEqual(errors, [])
  console.log(
    'Land maps, district results, site scores, competition setting, help and dark mode passed.',
  )
} finally {
  await browser.close()
}
