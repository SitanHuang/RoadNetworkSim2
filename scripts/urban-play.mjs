import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  const panel = page.locator('#panel')
  async function shot(name) {
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' panel overflow',
    )
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  for (const key of ['beijing', 'chicago']) {
    await click('files')
    await click('examples')
    const start = performance.now()
    await click('new/' + key + '-urban')
    await page.waitForFunction(
      () =>
        document.querySelector('#name').textContent.endsWith(' · Urban') &&
        !document.querySelector('dialog').open,
      undefined,
      { timeout: 120000 },
    )
    assert.match(await page.locator('#name').innerText(), new RegExp(key, 'i'))
    console.log(
      key,
      Math.round((performance.now() - start) / 1000) + 's',
      await panel.locator('[data-live="network"]').innerText(),
    )
    await page.waitForTimeout(350)
    await shot(key + '-urban')
    await click('layer/growth')
    await click('city')
    const market = page.locator('[data-field="market"]')
    const target = page.locator('#market-preview tbody tr:first-child td:nth-child(3)')
    assert.equal(await market.inputValue(), 'city')
    const current = await target.innerText()
    await market.selectOption('local')
    assert.notEqual(await target.innerText(), current)
    await market.selectOption('city')
    assert.equal(await target.innerText(), current)
    await shot(key + '-market')
    await page.locator('dialog [data-action="close"]').first().click()
    for (const metric of ['forecast', 'density', 'construction', 'access']) {
      await click('growth-metric/' + metric)
      await page.waitForTimeout(240)
      await shot(key + '-' + metric)
    }
    const selectedZone = await panel
      .locator('.growth-ranking button')
      .first()
      .getAttribute('data-action')
    await click(selectedZone)
    const site = panel.locator('.connections button').first()
    await site.hover()
    await shot(key + '-district')
    const name = await site.textContent()
    const [kind, id] = (await site.getAttribute('data-action')).split('/')
    assert.notEqual(await site.getAttribute('data-action'), selectedZone)
    await site.click()
    await panel.locator('.head h1').first().waitFor()
    assert.equal(
      await panel.locator('.head h1').first().textContent(),
      kind === 'node-id' ? 'Junction ' + id : name,
    )
    await click('previous')
    const lock = panel.locator('[data-field="capacityLocked"]')
    assert.equal(await lock.isChecked(), false)
    await lock.check()
    await click('undo')
    await click(selectedZone)
    assert.equal(await lock.isChecked(), false)
    await click('tool/inspect')
    await click('layer/zones')
    await shot(key + '-zones')
    await click('layer/network')
    await panel.locator('[data-live="queues"] tr[data-road] button').first().click()
    await panel.locator('[data-action^="corridor-view/"]').click()
    await click('corridor-window/15')
    await click('corridor-mode/queue')
    const selected = page.locator('.corridor-selected .corridor-strip')
    await selected.hover()
    assert.ok(await page.locator('[data-corridor-value]').innerText())
    await shot(key + '-queue')
    await click('corridor-window/1440')
    await click('corridor-mode/speed')
    await shot(key + '-speed')
    await click('close')
    await click('tool/inspect')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
