import assert from 'node:assert/strict'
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
  async function selectRoad(id) {
    await page.keyboard.press('Control+f')
    await page.fill('#query', 'Road ' + id)
    await click('focus/' + id)
  }
  const field = (key) => page.locator('[data-field="' + key + '"]')
  await selectRoad(3282)
  await click('timing/open/3282')
  const readout = page.locator('.timing-readout')
  const draft = () =>
    page.locator('.timing-panel table input').evaluateAll((inputs) => inputs.map((el) => el.value))
  const first = await draft()
  console.log('original', first, await readout.innerText())
  assert.match(await page.locator('.timing-panel table').innerText(), /13 of 41/)
  await shot('timing-rush', 'dialog')
  await click('timing/align')
  const aligned = await draft()
  assert.match(await readout.innerText(), /40.4 s/)
  console.log('aligned', aligned, await readout.innerText())
  assert.notDeepEqual(first, aligned)
  assert.equal(first[0], aligned[0])
  await shot('timing-aligned', 'dialog')
  await click('timing/balance')
  assert.equal((await readout.innerText()).match(/11\.4 s/g)?.length, 2)
  console.log('both ways', await draft(), await readout.innerText())
  await shot('timing-both', 'dialog')
  const both = await draft()
  await click('timing/plot-back')
  assert.deepEqual(await draft(), [...both].reverse())
  await shot('timing-return', 'dialog')
  await click('timing/plot-out')
  assert.deepEqual(await draft(), both)
  await click('timing/align')
  await click('timing/apply')
  await click('timing/open/3282')
  assert.deepEqual(await draft(), aligned)
  await page.keyboard.press('Escape')
  await click('undo')
  await selectRoad(3282)
  await click('timing/open/3282')
  assert.deepEqual(await draft(), first)
  await click('timing/reverse')
  const last = page.locator('[data-travel]').last()
  const originalTravel = Number(await last.innerText())
  await field('timing/speed').fill('41')
  assert.ok(Number(await last.innerText()) > originalTravel)
  await click('timing/align')
  console.log('reverse', await readout.innerText())
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1024, height: 720 })
  await click('city')
  await field('theme').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await click('timing/open/3282')
  await field('timing/first').selectOption({ index: 1 })
  await field('timing/count').selectOption('8')
  await click('timing/align')
  await shot('timing-dark', 'dialog')
  assert.equal(
    await page.locator('.time-space').evaluate((node) => getComputedStyle(node).filter),
    'none',
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
