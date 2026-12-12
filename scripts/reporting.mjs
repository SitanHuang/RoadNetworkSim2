import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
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
  await click('new/chicago-rush')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  await click('tool/transit')
  await shot('service-now')
  for (const minutes of [15, 60, 180, 1440]) {
    await click('tx/period/' + minutes)
    await shot('service-' + minutes)
  }
  const totals = await panel.locator('tbody tr').first().innerText()
  console.log('First service', totals)
  const rush = JSON.parse(gunzipSync(await readFile('src/presets/chicago-rush.json.gz')))
  const firstLine = rush.city.transit.lines[0]
  const boarded = rush.simulation.transit.counts[firstLine.id].boarded
  assert.ok(boarded > 1000 && totals.includes(boarded.toLocaleString('en-US')))
  await first('tx/line/').click()
  await shot('service-route')
  await click('tx/section/demand')
  await shot('service-demand')
  const day = await panel.locator('.tx-choice').first().innerText()
  await click('tx/period/15')
  assert.notEqual(await panel.locator('.tx-choice').first().innerText(), day)
  await click('tx/section/riders')
  await click('tx/group/origins')
  const before = await panel.locator('.tx-intent').first().innerText()
  await click('tx/window/1440')
  assert.notEqual(await panel.locator('.tx-intent').first().innerText(), before)
  const origin = first('tx/origin/')
  await origin.click({ button: 'right' })
  await shot('origins-day')
  await origin.click()
  await shot('origin-chosen')
  await click('tx/window/live')
  await click('tx/group/destinations')
  await click('tx/section/route')
  await first('tx/stop/').click()
  await click('tx/window/1440')
  await shot('stop-day')
  await click('stats')
  await click('window/1440')
  await click('journey-mode/share')
  const plot = page.locator('.journey-plot')
  await plot.scrollIntoViewIfNeeded()
  await plot.locator('g[data-counts]').nth(2).hover()
  await shot('journey-share', 'dialog')
  for (const scope of ['through', 'outbound', 'inbound', 'internal']) {
    await click('journey-scope/' + scope)
    await shot('journey-' + scope, 'dialog')
  }
  await click('journey-mode/metro')
  await shot('journey-metro', 'dialog')
  await click('close')
  await click('tool/inspect')
  await click('layer/speed')
  await click('map-window/1440')
  await shot('traffic-day')
  await click('layer/flow')
  await shot('flow-day')
  assert.match(await page.locator('#legend').innerText(), /675/)
  await panel.locator('[data-live="queues"] tr[data-road] button').first().click()
  await first('corridor-view/').click()
  await click('corridor-window/720')
  await click('corridor-mode/queue')
  await page.locator('.corridor-selected .corridor-strip').hover()
  await shot('corridor-rush', 'dialog')
  await click('close')
  await click('layer/growth')
  await shot('growth-rush')
  assert.deepEqual(errors, [])
  console.log('Chicago mode shares, line periods and passenger history passed.')
} finally {
  await browser.close()
}
