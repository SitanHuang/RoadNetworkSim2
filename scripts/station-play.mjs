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
    await page.mouse.move(21, 12)
    await page.waitForTimeout(300)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'access-' + name + '.png') })
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' overflow',
    )
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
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
  page.setDefaultTimeout(6000)
  await click('tool/transit')
  await click('tx/tab/stops')
  await click('tx/stop/2584')
  await click('study/open/2584')
  const row = panel.locator('[data-action="study/zone/2501"]')
  await shot('west')
  console.log((await panel.innerText()).slice(0, 480))
  assert.match(await panel.innerText(), /23 \/ 53/)
  await click('study/range/400')
  assert.match(await panel.innerText(), /hypothetical/)
  await click('study/range/800')
  await row.click()
  await shot('gap')
  await click('study/build')
  await click('walk/bridge')
  const box = await page.locator('#map').boundingBox()
  const zoom = Math.min(box.width - 80, box.height - 90) / 1600
  const point = (x, y) => [
    box.x + box.width / 2 + (x - 15630) * zoom,
    box.y + box.height / 2 + (y - 11820) * zoom,
  ]
  await page.mouse.click(...point(15310, 11709))
  await page.mouse.click(...point(15520, 11709))
  assert.match(await panel.innerText(), /Proposed link\s*0 entrances/)
  await page.keyboard.press('Escape')
  assert.match(await panel.innerText(), /23 \/ 53/)
  await page.mouse.click(...point(15310, 11709))
  await page.mouse.click(...point(15520, 11709), { button: 'right' })
  assert.match(await panel.innerText(), /23 \/ 53/)
  await page.mouse.click(...point(15250, 11709))
  await page.mouse.move(...point(15621, 11820))
  await page.waitForFunction(() =>
    document.querySelector('#tip').textContent.includes('阜成门 · Entrance'),
  )
  await page.mouse.click(...point(15621, 11820))
  await shot('proposal')
  assert.match(await panel.innerText(), /Proposed link\s*\+7 entrances/)
  await click('walk/apply')
  await shot('built')
  console.log('Bridge', (await panel.innerText()).slice(0, 210))
  await page.keyboard.press('Control+z')
  await panel.getByText('23 / 53').waitFor()
  await page.keyboard.press('Control+y')
  await panel.getByText('30 / 53').waitFor()
  await click('study/return')
  await shot('connected')
  assert.match(await panel.innerText(), /30 \/ 53/)
  assert.match(await panel.innerText(), /Change after edits\s*\+[1-9]/)
  await click('study/entrance/0')
  await shot('route')
  await page.setViewportSize({ width: 1100, height: 720 })
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await click('study/fit')
  await shot('night')
  await page.keyboard.press('Escape')
  await panel.locator('[data-field="tx/name"]').waitFor()
  if (process.env.TRIAL) {
    await click('stats')
    await click('trial/open')
    await click('trial/previous')
    const modes = page.locator('input[name=multimodal]')
    assert.equal(await modes.isChecked(), false)
    await modes.check()
    await page.locator('input[name=seed]').fill('7331')
    await page.locator('input[name=start]').fill('07:45')
    await click('trial/run')
    const table = page.locator('#trial-mode-results')
    await table.waitFor({ timeout: 300000 })
    await table.scrollIntoViewIfNeeded()
    const dialog = page.locator('dialog')
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    assert.ok(await modes.isChecked())
    const all = await table.innerText()
    console.log('All origins', all.slice(0, 550))
    assert.match(all, /Metro/)
    assert.match(all, /Walk/)
    await shot('mode-changes')
    const origin = page.locator('[data-field="trial-origin"]')
    const district = origin.locator('option').filter({ hasText: '月坛北里' })
    await origin.selectOption(await district.getAttribute('value'))
    const local = await table.innerText()
    assert.notEqual(all, local)
    console.log('From 月坛北里', local.slice(0, 450))
    await table.scrollIntoViewIfNeeded()
    await shot('mode-origin')
    await origin.selectOption('')
    assert.equal(await table.innerText(), all)
  }
  assert.deepEqual(errors, [])
  console.log('Beijing walk access and bridge edit passed offline.')
} finally {
  await browser.close()
}
