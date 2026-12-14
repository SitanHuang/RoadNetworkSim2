import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1536, height: 960 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(8000)
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  const shot = async (name) => {
    await page.waitForTimeout(180)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(await page.locator('#panel').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await click('examples')
  await click('new/empty')
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'New town')
  const field = (key) => page.locator('#panel [data-field="' + key + '"]')
  const draw = async (x, y, u, v) => {
    await page.mouse.click(x, y)
    await page.mouse.click(u, v)
    await page.mouse.click(u, v, { button: 'right' })
  }
  await click('tool/road')
  await field('roadName').fill('Market Street')
  await field('roadName').blur()
  await draw(550, 180, 550, 760)
  await field('roadName').fill('Harbour Tunnel')
  await field('roadName').blur()
  await page.keyboard.press('b')
  assert.ok(await field('bridge').isChecked())
  await page.keyboard.press('n')
  assert.ok(await field('tunnel').isChecked())
  assert.ok(!(await field('bridge').isChecked()))
  await draw(150, 470, 950, 470)
  await click('tool/inspect')
  await shot('tunnel-surface')
  const inspect = async (name) => {
    await page.mouse.click(550, 470)
    assert.equal(await field('name').inputValue(), name)
  }
  await inspect('Market Street')
  await page.keyboard.press('h')
  await inspect('Harbour Tunnel')
  await shot('tunnel-underground')
  await click('layer/speed')
  await shot('tunnel-speed')
  await click('layer/growth')
  assert.equal(
    await page.locator('#zoom [data-action="underground"]').getAttribute('aria-pressed'),
    'false',
  )
  await click('layer/network')
  await inspect('Market Street')
  await field('tunnel').check()
  await click('underground')
  await page.mouse.click(550, 320)
  assert.equal(await field('name').inputValue(), 'Market Street')
  await field('tunnel').uncheck()
  await click('underground')
  await inspect('Market Street')
  assert.deepEqual(errors, [])
  console.log('Surface and tunnel selection passed')
} finally {
  await browser.close()
}
