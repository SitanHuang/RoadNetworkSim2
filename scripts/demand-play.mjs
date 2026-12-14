import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(12000)
  const panel = page.locator('#panel')
  const action = (key) => page.locator(`[data-action="${key}"]`).first()
  const click = (key) => action(key).click()
  const shot = async (name) => {
    await page.mouse.move(30, 90)
    await page.waitForTimeout(240)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.equal(
      await panel.locator('.tabs button').evaluateAll((buttons) =>
        buttons
          .filter((button) => button.scrollWidth > button.clientWidth + 1)
          .map((button) => button.textContent)
          .join(','),
      ),
      '',
    )
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' overflow',
    )
  }
  async function ramp() {
    await click('tool/search')
    await page.locator('#query').fill('W 18th St · exit')
    await click('focus/4440')
    await click('roadstats/demand')
    await click('road-window/15')
    assert.match(await panel.innerText(), /97 exits/)
    assert.match(await panel.innerText(), /18:15–18:30 · 15 min recorded/)
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await click('examples')
  await click('new/chicago-rush')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  await ramp()
  const pair = 'od-pair/4440/4641/4636'
  assert.equal(await action(pair).innerText(), '4')
  await shot('od-demand')
  await click(pair)
  await action('od-back').waitFor()
  await shot('od-map')
  await click('zone-id/4636')
  await page.keyboard.press('Backspace')
  await click('od-back')
  await click('od-purpose/Event')
  assert.match(await panel.innerText(), /61 exits/)
  await shot('od-events')
  await click('od-purpose/')
  await click('od-mode/truck')
  assert.match(await panel.innerText(), /1 exit\b/)
  await click('od-mode/all')
  await click('od-view/ends')
  await shot('od-ends')
  await click('road-window/1440')
  assert.match(await panel.innerText(), /675 min recorded/)
  await click('od-view/live')
  await click('od-view/pairs')
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await page.setViewportSize({ width: 1024, height: 720 })
  await panel.locator('.od-pairs [data-action^="od-pair/"]').first().click()
  await shot('od-dark')
  await click('save')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  await ramp()
  assert.equal(await action(pair).innerText(), '4')
  assert.deepEqual(errors, [])
  console.log(
    'Chicago pairs, endpoint inspection, filters, history periods and offline restore passed.',
  )
} finally {
  await browser.close()
}
