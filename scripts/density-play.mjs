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
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'density-' + name + '.png') })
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

  await click('layer/zones')
  await page
    .locator('#legend')
    .getByText(/Low.*High/)
    .waitFor()
  assert.match(await page.locator('#legend').innerText(), /Low.*High/s)
  await find('Highfield')
  const tier = field('zoneDensity')
  const capacity = field('capacity')
  const original = await capacity.inputValue()
  await tier.selectOption('high')
  assert.equal(await capacity.inputValue(), original)
  assert.match(await panel.innerText(), /High · zone plan/)
  await shot('high')
  await page.keyboard.press('Control+z')
  await find('Highfield')
  assert.equal(await tier.inputValue(), 'inherit')
  await page.keyboard.press('a')
  await page.keyboard.press('F1')
  assert.match(await page.locator('#wiki-title').innerText(), /Districts and density/)
  await close()
  await page.keyboard.press('z')
  const density = field('density')
  assert.equal(await density.inputValue(), '0')
  await field('use').selectOption('office')
  assert.match(await density.innerText(), /480\/ha/)
  await density.selectOption('3')
  await click('city')
  await field('theme').selectOption('dark')
  await close()
  await shot('tool')
  await field('use').selectOption('hospital')
  assert.match(await panel.innerText(), /Site size/)
  await find('Highfield')
  await field('use').selectOption('hospital')
  assert.equal(await tier.count(), 0)
  assert.deepEqual(errors, [])
  console.log('Land use, density settings, district Help, dark mode and undo passed.')
} finally {
  await browser.close()
}
