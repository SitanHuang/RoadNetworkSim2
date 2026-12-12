import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')

function lowContrastControls() {
  function luminance(css) {
    const channels = css
      .match(/[\d.]+/g)
      .slice(0, 3)
      .map((value) => {
        const s = Number(value) / 255
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      })
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  }
  const failures = []
  for (const control of document.querySelectorAll(
    'button:enabled, select:enabled, input:enabled:not([type=checkbox])',
  )) {
    if (!control.getClientRects().length) continue
    let bg = control
    while (bg && getComputedStyle(bg).backgroundColor === 'rgba(0, 0, 0, 0)') bg = bg.parentElement
    if (!bg) continue
    const a = luminance(getComputedStyle(control).color)
    const b = luminance(getComputedStyle(bg).backgroundColor)
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    if (ratio < 4.5)
      failures.push([
        control.dataset.action ?? control.dataset.field,
        control.innerText?.slice(0, 25),
        ratio.toFixed(2),
      ])
  }
  return failures
}

const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, offline: true })
  page.setDefaultTimeout(5000)
  const failures = []
  page.on('pageerror', (e) => failures.push(e.message))
  const button = (cmd) => page.locator('[data-action="' + cmd + '"]').first()
  const click = (cmd) => button(cmd).click()
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  for (const theme of ['dark', 'light']) {
    const check = async (state) => {
      for (const issue of await page.evaluate(lowContrastControls))
        failures.push([theme, state, ...issue])
    }
    await click('city')
    await page.locator('[data-field=theme]').selectOption(theme)
    await check('city')
    await click('close')
    await click('tool/transit')
    await click('tx/new/metro')
    await page.mouse.click(420, 320)
    const after = page.locator('#panel table button[data-action="tx/insert/1"]')
    await after.waitFor()
    assert.equal(await after.evaluate((button) => button.matches('.on')), true)
    await check('metro')
    await page.locator('#panel').screenshot({ path: '/tmp/metro-' + theme + '.png' })
    await after.hover()
    await check('hover')
    await click('tx/insert/0')
    await page.mouse.move(300, 312)
    await check('prepend')
    await click('tx/cancel')
    for (const tool of ['inspect', 'road', 'zone', 'walk', 'terrain', 'route']) {
      await click('tool/' + tool)
      await check(tool)
    }
    for (const panel of ['help', 'stats', 'files']) {
      await click(panel)
      await check(panel)
      await click('close')
    }
  }
  assert.deepEqual(failures, [])
  console.log('Light and dark control contrast passed')
} finally {
  await browser.close()
}
