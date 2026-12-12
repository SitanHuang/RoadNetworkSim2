import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (cmd) =>
    page
      .locator('[data-action="' + cmd + '"]')
      .first()
      .click()
  const field = (id) => page.locator('[data-field="' + id + '"]')
  const shot = (name) => page.screenshot({ path: '/tmp/chi-' + name + '.png' })
  const start = performance.now()
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  if (process.argv[2]) await page.locator('#open').setInputFiles(process.argv[2])
  else {
    await click('files')
    await click('new/chicago')
    await page.locator('dialog #preparing').waitFor()
    await page.locator('dialog [data-action="close"]').click()
    assert.equal(await page.locator('#name').textContent(), 'Linton')
    await click('files')
    await click('new/chicago')
  }
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  console.log('Startup and load', Math.round(performance.now() - start), 'ms')
  await click('tool/transit')
  await page.waitForTimeout(2800)
  const lines = page.locator('#panel [data-action^="tx/line/"]')
  assert.equal(await lines.count(), 7)
  assert.ok(await field('tx/muted').isChecked())
  console.log(await page.locator('#tx-live').innerText())
  await shot('transit')
  await click('tx/tab/matrix')
  await shot('matrix')
  await click('tx/tab/lines')
  await lines.first().click()
  assert.ok(await page.locator('.tx-changes button').count())
  await shot('route')
  await click('tx/section/demand')
  assert.ok(await page.locator('.tx-choice').count())
  await shot('demand')
  await click('tx/section/riders')
  await shot('riders')
  await click('tx/section/runs')
  await page.locator('[data-action^="tx/run/"]').first().click()
  assert.ok((await page.locator('.tx-occupancy i').count()) > 1)
  await shot('consist')
  await click('tx/tab/lines')
  await field('tx/muted').uncheck()
  await shot('roads')
  await field('tx/muted').check()
  await click('city')
  await field('theme').selectOption('dark')
  await click('close')
  await shot('night')
  await lines.first().click()
  await shot('dark-route')
  await click('tx/section/edit')
  await field('tx/color').fill('#115599')
  await field('tx/color').dispatchEvent('change')
  assert.equal(await field('tx/color').inputValue(), '#115599')
  await page.mouse.move(624, 504)
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -115)
  await page.waitForTimeout(500)
  await shot('detail')
  await click('rate/5')
  await page.waitForTimeout(3000)
  await click('pause')
  await click('save')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  await click('tool/transit')
  await lines.first().click()
  await click('tx/section/edit')
  assert.equal(await field('tx/color').inputValue(), '#115599')
  await click('pause')
  for (const [id, expected] of [
    ['noon', '12:00'],
    ['rush', '18:30'],
    ['match', '20:45'],
  ]) {
    await click('files')
    await page.locator('dialog[open] [data-action="new/chicago-noon"]').waitFor()
    if (id === 'noon') await shot('files')
    await click('new/chicago-' + id)
    await page.waitForFunction((t) => document.getElementById('clock').textContent === t, expected)
    await page.waitForSelector('dialog', { state: 'hidden' })
    assert.equal(await page.locator('#name').textContent(), 'Chicago')
    await page.waitForTimeout(400)
    await shot(id)
    await click('tool/transit')
    assert.equal(await lines.count(), 7)
  }
  await click('rate/60')
  await page.waitForFunction(() => document.querySelector('#clock').textContent >= '20:46')
  if (process.env.STADIUM) {
    await click('tool/search')
    await page.locator('#query').fill('Soldier Field')
    await page.locator('#results button').first().click()
    await page.mouse.move(540, 400)
    await click('rate/300')
    await page.waitForFunction(
      () => document.getElementById('clock').textContent >= '21:30',
      undefined,
      { timeout: 180000 },
    )
    await click('pause')
    const entries = page.locator('#detail table')
    await entries.waitFor()
    console.log('Stadium queues', await entries.innerText())
    assert.ok((await entries.locator('tbody tr').count()) >= 2)
    assert.ok(
      await page.locator('#panel').evaluate((panel) => panel.scrollWidth <= panel.clientWidth),
    )
    await shot('stadium')
    await entries.locator('[data-action^="focus/"]').first().click()
    assert.ok((await page.locator('#panel').innerText()).includes('Museum Campus Drive'))
    await shot('approach')
  }
  assert.deepEqual(errors, [])
  console.log('Chicago transit, service colour and offline reload passed')
} finally {
  await browser.close()
}
