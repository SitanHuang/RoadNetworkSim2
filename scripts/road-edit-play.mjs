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
  const field = (key) => panel.locator('[data-field="' + key + '"]')
  await page.keyboard.press('Control+f')
  await page.fill('#query', 'Road 3')
  await click('focus/3')
  await click('road-edit/open')
  assert.equal(await field('road-edit/scope').inputValue(), 'named')
  assert.match(await panel.innerText(), /16 sections/)
  await field('road-edit/scope').selectOption('stretch')
  await field('road-edit/save').check()
  await field('road-edit/to').selectOption('j10')
  await field('road-edit/name').fill('Market West')
  await field('road-edit/speed').fill('35')
  await click('road-edit/apply')
  assert.equal(await field('speed').inputValue(), '35')
  await click('road-edit/open')
  assert.match(await panel.innerText(), /2 sections/)
  await click('road-edit/cancel')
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
  page.setDefaultTimeout(8500)
  const bulk = (key) => field('road-edit/' + key)
  const find = async (query, action) => {
    await page.keyboard.press('Control+f')
    await page.fill('#query', query)
    await click(action)
  }
  const ring = () => find('二环路', 'road-edit/find/822')
  const road = (id) => find('Road ' + id, 'focus/' + id)
  const apply = () => click('road-edit/apply')
  const text = () => panel.innerText()
  await ring()
  console.log(await text())
  assert.match(await text(), /95 sections/)
  assert.match(await text(), /CW · .*CCW · /s)
  await shot('corridor')
  const queues = panel.locator('#road-estimates tbody td:last-child')
  assert.equal(await queues.count(), 2)
  const active = queues.filter({ hasText: /[1-9]/ })
  if (await active.count()) {
    await active.first().getByRole('button').click()
    await shot('queue-focus')
    await click('road-edit/fit')
  }
  await bulk('scope').selectOption('chain')
  const size = () =>
    panel
      .locator('[data-action="road-edit/apply"]')
      .innerText()
      .then((s) => Number(s.split(' ').at(-1)))
  const full = await size()
  assert.ok(full < 95 && full > 30)
  await bulk('scope').selectOption('stretch')
  assert.equal(await size(), 1)
  await click('road-edit/swap')
  assert.equal(await size(), full - 1)
  await shot('stretch')
  await bulk('scope').selectOption('saved')
  await bulk('speed').fill('90')
  await bulk('lanes').fill('4')
  await bulk('access').selectOption('set')
  await bulk('allow/truck').uncheck()
  await bulk('start').fill('7')
  await bulk('end').fill('9')
  await apply()
  assert.equal(await field('speed').inputValue(), '90')
  await road(2391)
  assert.equal(await field('lanes').inputValue(), '4')
  assert.equal(await field('speed').inputValue(), '90')
  assert.equal(await field('allow/truck').isChecked(), false)
  await field('speed').fill('55')
  await field('speed').blur()
  await ring()
  assert.ok(await bulk('keep').isChecked())
  await bulk('speed').fill('85')
  await apply()
  await road(2391)
  assert.equal(await field('speed').inputValue(), '55')
  await click('road-edit/reset')
  assert.equal(await field('speed').inputValue(), '85')
  await click('undo')
  await road(2391)
  assert.equal(await field('speed').inputValue(), '55')
  await road(2396)
  assert.equal(await field('lanes').inputValue(), '1')
  await find('长安街', 'road-edit/find/1521')
  assert.match(await text(), /12 sections/)
  await shot('changan')
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await page.setViewportSize({ width: 1024, height: 720 })
  await shot('changan-dark')
  await bulk('speed').fill('65')
  await apply()
  await click('save')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await page.waitForFunction(
    () => document.querySelector('#name').textContent === 'Beijing · Inner city',
  )
  await road(2114)
  assert.equal(await field('speed').inputValue(), '65')
  await ring()
  assert.match(await text(), /85 km\/h/)
  await page.keyboard.press('Escape')
  assert.equal(await field('speed').inputValue(), '85')
  assert.deepEqual(errors, [])
  console.log(
    'Saved corridors, loops, turn-independent editing, local overrides and undo passed offline.',
  )
} finally {
  await browser.close()
}
