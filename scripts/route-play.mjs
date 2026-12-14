import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const panel = page.locator('#panel')
  const click = (action) =>
    page
      .locator('[data-action="' + action + '"]')
      .first()
      .click()
  const shot = async (name) => {
    await page.mouse.move(45, 96)
    await page.waitForTimeout(300)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'route-' + name + '.png') })
    assert.ok(await panel.evaluate((p) => p.scrollWidth <= p.clientWidth + 1), name + ' overflow')
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await click('examples')
  await click('new/beijing-inner')
  await page.waitForFunction(
    () =>
      document.querySelector('#name').textContent === 'Beijing · Inner city' &&
      !document.querySelector('dialog').open,
    undefined,
    { timeout: 120000 },
  )
  page.setDefaultTimeout(6500)
  await page.keyboard.press('p')
  await page.fill('#route-0', '533')
  await page.fill('#route-1', '618')
  await page.keyboard.press('Enter')
  assert.match(await panel.innerText(), /Car route/)
  await shot('car')
  await click('route-choice/transit')
  await click('route-choice/fit')
  console.log(await panel.innerText())
  assert.match(await panel.innerText(), /东单/)
  await shot('transfer')
  await page.locator('.route-step').filter({ hasText: 'Change platforms' }).first().click()
  await shot('platform')
  await click('swap')
  assert.equal(await page.inputValue('#route-0'), '618')
  await click('route-choice/car')
  await click('replan')
  assert.match(await panel.innerText(), /Car route/)
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await page.setViewportSize({ width: 1024, height: 720 })
  await click('route-choice/transit')
  await click('route-choice/fit')
  await shot('dark')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
