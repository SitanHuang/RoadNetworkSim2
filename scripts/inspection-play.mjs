import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1024, height: 720 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const panel = page.locator('#panel')
  const dialog = page.locator('dialog')
  const title = () => panel.locator('h1').first().innerText()
  const back = page.locator('aside [data-action="previous"]')
  const link = (prefix, root = panel) =>
    root.locator('button[data-action^="' + prefix + '"]').first()
  const click = (key) =>
    page
      .locator('[data-action="' + key + '"]:visible')
      .first()
      .click()
  const position = (root) => root.evaluate((el) => el.scrollTop)
  const visit = async (target, root = panel) => {
    await target.scrollIntoViewIfNeeded()
    await target.hover()
    const offset = await position(root)
    await target.click()
    await back.waitFor()
    assert.ok(await back.evaluate((el) => el.getBoundingClientRect().bottom < innerHeight))
    return offset
  }
  const previous = () => page.keyboard.press('Backspace')
  const coordinates = async () => {
    await page.mouse.move(120, 150)
    const start = await page.locator('#position').innerText()
    await page.mouse.move(280, 270)
    return [start, await page.locator('#position').innerText()]
  }
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  page.setDefaultTimeout(6000)

  await page.keyboard.press('Control+f')
  await page.fill('#query', 'Highfield')
  const camera = await coordinates()
  await visit(link('zone-id/'))
  assert.notDeepEqual(await coordinates(), camera)
  assert.match(await back.innerText(), /Back to Find/)
  const zone = await title()
  const scroll = await visit(link('land-map/housing'))
  assert.ok(scroll > 0)
  await visit(link('zone-id/'))
  await previous()
  assert.equal(await page.inputValue('[data-field="landMetric"]'), 'housing')
  await back.click()
  assert.equal(await title(), zone)
  assert.equal(await position(panel), scroll)
  await previous()
  assert.equal(await page.inputValue('#query'), 'Highfield')
  assert.deepEqual(await coordinates(), camera)
  assert.ok(await back.isHidden())

  await click('tool/districts')
  await click('district/new')
  const map = await page.locator('#map').boundingBox()
  for (const [x, y] of [
    [60, 60],
    [map.width - 60, 60],
    [map.width - 60, map.height - 60],
    [60, map.height - 60],
  ])
    await page.mouse.click(map.x + x, map.y + y)
  await page.keyboard.press('Enter')
  await click('district/list')
  await visit(link('district-id/'))
  const district = await title()
  await click('district/period/60')
  const places = panel.locator('details[data-group="zone-id/"]')
  await places.locator('summary').click()
  const offset = await visit(places.locator('button').last())
  await visit(link('district-id/'))
  await click('district/period/180')
  await previous()
  await back.click()
  assert.equal(await title(), district)
  assert.ok(await places.evaluate((el) => el.open))
  assert.equal(await position(panel), offset)
  assert.ok(await panel.locator('[data-action="district/period/60"].on').isVisible())
  await previous()
  assert.equal(await title(), 'Districts')
  assert.ok(await back.isHidden())

  await click('stats')
  await click('window/180')
  await click('series/delay')
  const chart = link('queue-history/', dialog)
  await chart.scrollIntoViewIfNeeded()
  const chartPosition = await position(dialog)
  await chart.click()
  await click('corridor-window/30')
  await link('timing/open/', dialog).click()
  assert.match(await dialog.locator('#report-back').innerText(), /Corridor history/)
  await previous()
  assert.ok(await dialog.locator('[data-action="corridor-window/30"].on').isVisible())
  await click('previous-report')
  assert.equal(await position(dialog), chartPosition)
  const stats = await visit(link('focus/', dialog), dialog)
  assert.match(await back.innerText(), /Traffic statistics/)
  await click('roadstats/history')
  await click('road-window/30')
  const road = await title()
  const endpoints = await panel
    .locator('.buttons [data-action^="node-id/"]')
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.action.split('/')[1]))
  const junction = panel.locator('[data-action^="node-id/"]').last()
  const bottom = await visit(junction)
  await visit(link('focus/'))
  await click('road-window/15')
  await previous()
  assert.match(await title(), /Junction/)
  await previous()
  assert.equal(await title(), road)
  assert.equal(await position(panel), bottom)
  assert.ok(await panel.locator('[data-action="roadstats/history"].on').isVisible())
  assert.ok(await panel.locator('[data-action="road-window/30"].on').isVisible())
  await back.click()
  assert.equal(await position(dialog), stats)
  assert.ok(await dialog.locator('[data-action="window/180"].on').isVisible())
  assert.ok(await dialog.locator('[data-action="series/delay"].on').isVisible())
  await click('trial/open')
  await click('trial/pin')
  await dialog.locator('input[name=start]').fill('07:45')
  await dialog.locator('input[name=warmup]').fill('5')
  await dialog.locator('input[name=minutes]').fill('3')
  await dialog.locator('input[name=limit]').fill('5')
  await click('trial/run')
  const selected = dialog.locator('[data-field="trial-junction"]')
  await selected.waitFor({ timeout: 20000 })
  await selected.selectOption({ index: 1 })
  const id = await selected.inputValue()
  const comparison = await visit(
    link('node-id/', dialog.locator('#trial-junction-results')),
    dialog,
  )
  assert.match(await back.innerText(), /Compare plans/)
  await previous()
  assert.equal(await selected.inputValue(), id)
  assert.equal(await position(dialog), comparison)
  await click('close')

  await click('tool/route')
  await page.fill('#route-0', endpoints[0])
  await page.fill('#route-1', endpoints[1])
  await page.keyboard.press('Enter')
  await visit(link('focus/'))
  await previous()
  assert.deepEqual(
    [await page.inputValue('#route-0'), await page.inputValue('#route-1')],
    endpoints,
  )
  assert.match(await panel.innerText(), /Car route/)

  await click('residents')
  await link('residents/open/', dialog).click()
  const resident = await dialog.locator('h1').innerText()
  await visit(link('residents/place/', dialog), dialog)
  await previous()
  assert.equal(await dialog.locator('h1').innerText(), resident)
  await previous()
  assert.match(await dialog.locator('h1').innerText(), /Residents/)
  await click('close')

  await click('files')
  await click('examples')
  await click('new/northmoor')
  await page.waitForFunction(
    () => document.querySelector('#name').textContent === 'Northmoor',
    undefined,
    { timeout: 30000 },
  )
  assert.ok(await back.isHidden())
  await click('tool/transit')
  await visit(link('tx/line/'))
  const line = await panel.locator('.tx-heading').innerText()
  await visit(link('tx/stop/'))
  await visit(link('node-id/'))
  await previous()
  assert.match(await panel.innerText(), /Street access/)
  await previous()
  assert.equal(await panel.locator('.tx-heading').innerText(), line)
  await previous()
  assert.ok(await back.isHidden())
  assert.deepEqual(errors, [])
  console.log(
    'Returning to Find, land maps, districts, roads, statistics, comparisons, routes, residents and transit passed.',
  )
} finally {
  await browser.close()
}
