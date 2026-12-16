import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1366, height: 768 },
    colorScheme: 'light',
  })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const panel = page.locator('#panel')
  const click = (key) =>
    page
      .locator('[data-action="' + key + '"]:visible')
      .first()
      .click()
  const field = (key) => page.locator('[data-field="' + key + '"]')
  const example = async (key, name) => {
    await click('files')
    await click('examples')
    await click('new/' + key)
    await page.waitForFunction(
      (value) => document.querySelector('#name').textContent === value,
      name,
    )
  }
  const capture = async (name) => {
    await page.mouse.move(12, 12)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), name)
  }
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  const strip = page.locator('#sector-strip')
  await strip.locator('button').first().waitFor()
  assert.equal(await strip.locator('button').count(), 4)
  await capture('overview')
  for (const use of ['housing', 'retail', 'office', 'industry']) {
    await strip.locator('[data-action="sector-demand/' + use + '"]').click()
    assert.equal(
      await panel.locator('.sector-active button').getAttribute('data-action'),
      'sector-demand/' + use,
    )
    assert.match(await panel.innerText(), /Market demand/)
    assert.doesNotMatch(await panel.innerText(), /NaN|Infinity|undefined/)
    assert.ok(await panel.locator('.growth-ranking button').count())
    await capture(use)
  }
  await panel.locator('.growth-ranking button').first().click()
  await page.keyboard.press('Backspace')
  await panel.locator('.sector-active').waitFor()
  const pool = panel
    .locator('.row')
    .filter({ hasText: 'Available across the region' })
    .locator('span')
    .last()
  const previous = await pool.innerText()
  await click('city')
  await field('housingCost').fill('45')
  await field('housingCost').press('Tab')
  await field('investmentScale').fill('15')
  await field('investmentScale').press('Tab')
  await click('close')
  await panel
    .locator('.row')
    .filter({ hasText: 'Available across the region' })
    .getByText(previous, { exact: true })
    .waitFor({ state: 'hidden' })
  await panel.getByText('Regional investment · jobs').hover()
  const jobs = (n) => Number(n.replaceAll(',', ''))
  assert.ok(Math.abs(jobs(await pool.innerText()) - 0.15 * jobs(previous)) < 1)
  await capture('investment')
  await click('city')
  assert.equal(await field('housingCost').inputValue(), '45')
  assert.equal(await field('investmentScale').inputValue(), '15')
  await field('localMarkets').uncheck()
  await field('housingCost').waitFor({ state: 'hidden' })
  await field('theme').selectOption('dark')
  await click('close')
  await panel.getByText('Estimates only.', { exact: false }).waitFor()
  await page.setViewportSize({ width: 1024, height: 720 })
  assert.doesNotMatch(await panel.innerText(), /Expect more vacancies/)
  await capture('disabled')
  await click('city')
  await field('localMarkets').check()
  await click('close')
  await click('growth-metric/forecast')
  await click('sector-demand/housing')
  await capture('dark')
  await panel.getByText('Net migration · residents').scrollIntoViewIfNeeded()
  await capture('migration')
  const plot = panel.locator('.growth-trend svg')
  assert.ok(await plot.locator('text').count())
  assert.equal(await plot.evaluate((el) => getComputedStyle(el).filter), 'none')
  await click('help/growth')
  await page.locator('article').getByText('Market demand', { exact: true }).first().waitFor()
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  await click('land-map/access')
  assert.match(await panel.innerText(), /Development/)
  await page.keyboard.press('Backspace')
  await panel.locator('.sector-list').waitFor()
  await example('empty', 'New town')
  await strip.locator('button').first().click()
  await panel.getByText('Build a street', { exact: false }).waitFor()
  await capture('empty')
  assert.deepEqual(errors, [])
  console.log('Demand, site links, settings, navigation and both themes passed')
} finally {
  await browser.close()
}
