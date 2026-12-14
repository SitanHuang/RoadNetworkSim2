import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const dialog = page.locator('dialog')
  const button = (key) => dialog.locator('[data-action="region/' + key + '"]')
  const click = (key) => button(key).click()
  const field = (name) => dialog.locator('[data-field="region/' + name + '"]')
  const markets = dialog.locator('[data-market]')
  const open = () => page.locator('#nav [data-action="region"]').click()
  const close = () => dialog.locator('[data-action="close"]').click()
  const shot = async (name) => {
    await page.mouse.move(5, 80)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'region-' + name + '.png') })
    for (const root of [dialog, page.locator('header')])
      assert.ok(
        await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        name + ' overflow',
      )
  }

  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await page.click('[data-action="pause"]')
  page.setDefaultTimeout(6000)
  await open()
  await shot('empty')
  await click('suggest')
  assert.ok((await markets.count()) > 0)
  await close()
  await page.click('[data-action="undo"]')
  await open()
  assert.equal(await markets.count(), 0)
  await click('add')
  await field('name').fill('North & West')
  await field('inbound').fill('840')
  await field('outbound').fill('300')
  await click('link')
  await dialog.locator('[data-field^="region/minutes/"]').first().fill('23')
  await click('add')
  await field('name').fill('East')
  await field('profile').selectOption('intercity')
  assert.equal(await field('link').locator('option').count(), 1)
  await click('link')
  await click('apply')
  await markets.first().click()
  assert.equal(await field('name').inputValue(), 'North & West')
  assert.equal(await field('inbound').inputValue(), '840')
  assert.equal(await dialog.locator('[data-field^="region/minutes/"]').first().inputValue(), '23')
  await shot('report')
  await close()
  await page.click('#saved')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await page.waitForSelector('#panel .values')
  await page.click('#nav [data-action="city"]')
  await dialog.locator('[data-field="theme"]').selectOption('dark')
  await close()
  await page.setViewportSize({ width: 1024, height: 720 })
  await open()
  assert.equal(await markets.count(), 2)
  await markets.last().click()
  assert.equal(await field('profile').inputValue(), 'intercity')
  await dialog.locator('[data-action^="region/unlink/"]').click()
  await click('delete')
  await click('link')
  await click('apply')
  assert.equal(await markets.count(), 1)
  assert.equal(await dialog.locator('[data-field^="region/minutes/"]').count(), 2)
  await shot('dark')
  await close()
  await page.click('[data-action="undo"]')
  await open()
  assert.equal(await markets.count(), 2)
  await close()

  await page.click('#menu')
  await page.click('[data-action="examples"]')
  await page.click('[data-action="new/northmoor"]')
  await page.waitForFunction(
    () => document.querySelector('#name').textContent === 'Northmoor',
    undefined,
    { timeout: 30000 },
  )
  await open()
  await click('add')
  await field('name').fill('Western region')
  await field('inbound').fill('4000')
  for (const kind of ['air', 'metro', 'rail']) {
    const option = field('link')
      .locator('option[value^="' + kind + '-"]')
      .first()
    await field('link').selectOption(await option.getAttribute('value'))
    await click('link')
  }
  const seats = dialog.locator('[data-field^="region/seats/"]')
  await seats.fill('0')
  await click('apply')
  assert.equal(await seats.evaluate((el) => el.validity.rangeUnderflow), true)
  await seats.fill('15')
  await click('apply')
  await close()
  await page.click('[data-action="rate/60"]')
  await open()
  await field('name').fill('Western draft')
  await page.waitForFunction(
    () => Number(document.querySelector('.region-summary span:nth-child(2) b').textContent) > 0,
    undefined,
    { timeout: 15000 },
  )
  assert.equal(await seats.inputValue(), '15')
  assert.equal(await field('name').inputValue(), 'Western draft')
  await shot('northmoor')
  await close()
  await open()
  assert.equal(await field('name').inputValue(), 'Western region')
  await close()
  await page.click('[data-action="pause"]')
  await page.click('[data-action="tool/transit"]')
  await page
    .locator('#panel [data-action^="tx/line/"]')
    .filter({ hasText: 'Western' })
    .first()
    .click()
  await page.click('[data-action="tx/section/edit"]')
  await page.click('[data-action="tx/delete"]')
  await open()
  const stale = dialog.locator('.region-links tr').filter({ hasText: 'Unavailable' })
  await stale.locator('button').click()
  await click('apply')
  assert.equal(await stale.count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'Linton and Northmoor passed offline. Markets, road, metro, rail and air links, live demand, undo, snapshots and dark mode were tested.',
  )
} finally {
  await browser.close()
}
