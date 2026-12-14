// Run the offline comparison after changing a single service on Beijing's ring line.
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
  const dialog = page.locator('dialog')
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  const input = (name) => dialog.locator(`input[name="${name}"]`)
  const field = (name) => page.locator(`[data-field="${name}"]`)
  async function shot(name) {
    await page.mouse.move(21, 12)
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' overflow',
    )
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'headway-' + name + '.png') })
  }

  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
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
    { timeout: 180000 },
  )
  page.setDefaultTimeout(8000)
  await click('tool/transit')
  await panel.locator('[data-action^="tx/line/"]').filter({ hasText: '2号线' }).first().click()
  await click('tx/section/edit')
  const headway = field('tx/headway')
  assert.equal(await headway.inputValue(), '3')
  await headway.fill('2')
  await headway.press('Tab')
  await click('stats')
  await click('trial/open')
  await click('trial/previous')
  assert.match(await dialog.innerText(), /2号线 · 3 min → 2 min/)
  const modes = input('multimodal')
  assert.ok(await modes.isChecked())
  await modes.uncheck()
  await dialog.locator('.trial-roads').waitFor()
  await shot('excluded')
  await modes.check()
  await input('day').fill('1')
  await input('start').fill('07:45')
  await input('minutes').fill('6')
  await click('trial/warmup')
  assert.equal(await input('warmup').inputValue(), '45')
  assert.equal(await input('minutes').inputValue(), '6')
  await input('warmup').fill('5')
  await input('limit').fill('5')
  assert.match(await dialog.innerText(), /For 2号线 in B, allow about 35 min/)
  await shot('setup')
  await click('trial/run')
  const report = dialog.locator('#trial-line-results')
  await report.waitFor({ timeout: 300000 })
  const picker = field('trial-line')
  assert.match(await picker.locator('option:checked').innerText(), /2号线/)
  const ring = await report.innerText()
  console.log(ring)
  assert.match(ring, /Headway \(min\)\s+3\.0\s+2\.0/)
  assert.match(ring, /Warm-up ended/)
  assert.match(ring, /Departures\s+4\s+6/)
  assert.match(await dialog.locator('#trial-mode-results').innerText(), /Metro/)
  await report.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await shot('line')
  await picker.selectOption({ index: 1 })
  assert.notEqual(await report.innerText(), ring)
  await picker.selectOption({ index: 0 })
  assert.equal(await report.innerText(), ring)
  await modes.uncheck()
  assert.ok(await report.isHidden())
  await dialog.locator('#trial-changed').waitFor()
  await modes.check()
  assert.equal(await report.innerText(), ring)
  await input('minutes').fill('7')
  assert.ok(await report.isHidden())
  await input('minutes').fill('6')
  assert.equal(await report.innerText(), ring)
  await click('close')
  await page.keyboard.press('Control+z')
  await click('stats')
  await click('trial/open')
  assert.match(await dialog.innerText(), /Plan B has changed/)
  assert.ok(await report.isHidden())
  await shot('stale')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
