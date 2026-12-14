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
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  async function shot(name) {
    await page.mouse.move(20, 100)
    await page.waitForTimeout(300)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'inner-' + name + '.png') })
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' overflow',
    )
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await click('examples')
  const start = performance.now()
  await click('new/beijing-inner')
  await page.waitForFunction(
    () =>
      document.querySelector('#name').textContent === 'Beijing · Inner city' &&
      !document.querySelector('dialog').open,
    undefined,
    { timeout: 120000 },
  )
  console.log('Startup', Math.round(performance.now() - start), 'ms')
  const legend = page.locator('#legend')
  assert.match(await legend.innerText(), /Moving sample/)
  await shot('start')
  for (const mode of ['roads', 'auto']) {
    await click('city')
    await page.locator('[data-field="detail"]').selectOption(mode)
    await page.locator('dialog [data-action=close]').first().click()
    await page.waitForFunction(
      (expected) =>
        document.querySelector('#legend').innerText.includes('Moving sample') === expected,
      mode === 'auto',
    )
  }
  await click('layer/speed')
  await shot('traffic')
  await click('layer/flow')
  await shot('volume')
  await click('layer/network')
  await click('tool/transit')
  const lines = panel.locator('[data-action^="tx/line/"]')
  assert.equal(await lines.count(), 4)
  await shot('metro')
  await lines.filter({ hasText: '2号线' }).first().click()
  await shot('ring')
  await click('tx/section/demand')
  assert.ok(await panel.locator('.tx-choice').count())
  await shot('choices')
  const walkTable = panel.getByText('Walk to first stop', { exact: true })
  await walkTable.scrollIntoViewIfNeeded()
  await walkTable.evaluate((element) => element.scrollIntoView({ block: 'center' }))
  assert.match(await panel.innerText(), /Rate\s+Share/)
  await shot('walking')
  await click('tx/section/riders')
  await click('tx/group/origins')
  await panel.locator('[data-action^="tx/origin/"]').first().waitFor()
  await shot('origins')
  await page.setViewportSize({ width: 1550, height: 1000 })
  await click('tool/search')
  await page.fill('#query', '官园')
  await click('zone-id/2496')
  await click('reach/open')
  await click('reach-mode/transit')
  await click('reach-minutes/60')
  // The fitted map is centred on the preset's street bounds.
  const box = await page.locator('#map').boundingBox()
  const zoom = Math.min((box.width - 150) / 9850, (box.height - 145) / 11350)
  await page.mouse.click(
    box.x + box.width / 2 + 20 + (22200 - 18925) * zoom,
    box.y + box.height / 2 - 20 + (16387.5 - 12175) * zoom,
  )
  await panel.getByText('Walk to first stop', { exact: true }).waitFor()
  assert.match(await panel.innerText(), /北京体育馆/)
  assert.match(await panel.innerText(), /天坛东门/)
  assert.match(await panel.innerText(), /车公庄/)
  await shot('stadium')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
