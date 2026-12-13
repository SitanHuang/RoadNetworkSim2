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
  const button = (key) => page.locator('[data-action="' + key + '"]').first()
  const click = (key) => button(key).click()
  const selected = (key) => button('junction/lane-' + key).getAttribute('aria-pressed')
  const field = (key) => panel.locator('[data-field="' + key + '"]')
  const shot = async (name) => {
    await page.mouse.move(5, 80)
    await page.waitForTimeout(200)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'lane-' + name + '.png') })
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' overflow',
    )
  }
  const find = async (node, approach) => {
    await page.keyboard.press('Control+f')
    await page.fill('#query', 'Junction ' + node)
    await click('node-id/' + node)
    await field('approach').selectOption(String(approach))
    await click('junction/lanes')
    assert.equal(await field('junction/approach').inputValue(), String(approach))
  }
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  page.setDefaultTimeout(6000)
  await find(207, 192)
  assert.match(await panel.innerText(), /Lane use/)
  // Lane 3 on the horizontal parkway lies just below the map centre.
  const box = await page.locator('#map').boundingBox()
  const marker = (dx) => page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + 72)
  await marker(-130)
  assert.equal(await selected('in:2'), 'true')
  await marker(130)
  assert.equal(await selected('out:208:2'), 'false')
  await page.keyboard.press('Control+z')
  assert.equal(await selected('out:208:2'), 'true')
  await click('redo')
  assert.equal(await selected('out:208:2'), 'false')
  await click('undo')
  assert.equal(await selected('out:208:2'), 'true')
  assert.equal(await selected('out:211:0'), 'true')
  await shot('shared')
  await click('junction/lane-dedicated')
  assert.equal(await selected('out:208:2'), 'false')
  assert.equal(await selected('out:211:0'), 'true')
  await click('junction/lane-apply')
  assert.match(await panel.innerText(), /Custom lane connections/)
  await click('undo')
  await find(207, 192)
  await click('junction/lane-in:2')
  assert.equal(await selected('out:208:2'), 'true')
  await click('junction/lane-out:211:0')
  assert.match(await panel.innerText(), /No connection/)
  await page.keyboard.press('Escape')
  assert.doesNotMatch(await panel.innerText(), /Custom lane connections/)
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await page.setViewportSize({ width: 1024, height: 720 })
  await find(194, -195)
  await click('junction/lane-in:1')
  assert.equal(await selected('out:198:0'), 'true')
  await shot('dark')
  await field('junction/approach').selectOption('190')
  assert.equal(await selected('in:0'), 'true')
  await click('junction/lane-out:198:0')
  await click('junction/lane-apply')
  await click('save')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await page.waitForSelector('#panel .values')
  await find(194, 190)
  assert.match(await panel.innerText(), /No connection/)
  await click('junction/lane-reset:198')
  assert.equal(await selected('out:198:0'), 'true')
  await click('junction/lane-apply')
  assert.doesNotMatch(await panel.innerText(), /Custom lane connections/)
  // Find can open before the previous dialog's close event is delivered.
  await click('city')
  const preserved = await page.locator('dialog').evaluate(
    (dialog) =>
      new Promise((resolve) => {
        dialog.addEventListener(
          'close',
          () => {
            resolve(
              document.activeElement === query &&
                !!document.querySelector('#results [data-action="node-id/194"]'),
            )
          },
          { once: true },
        )
        dialog.close()
        document.querySelector('[data-action="tool/search"]').click()
        const query = document.getElementById('query')
        query.value = 'Junction 194'
        query.dispatchEvent(new Event('input', { bubbles: true }))
      }),
  )
  assert.ok(preserved, 'Find should retain the query and focus after closing City')
  assert.deepEqual(errors, [])
  console.log(
    'Linton lane connections passed offline. Shared exits, dedicated exits, undo, dark mode, save, reload and reset.',
  )
} finally {
  await browser.close()
}
