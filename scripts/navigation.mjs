import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
const [save, html = 'index.html', ratio = '1.5', wheelDelta = '9'] = process.argv.slice(2)

try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: Number(ratio),
    offline: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (cmd) =>
    page
      .locator('[data-action="' + cmd + '"]')
      .first()
      .click()
  await page.goto(pathToFileURL(resolve(html)).href)
  await page.waitForSelector('#panel .values')
  await click('rate/1')
  if (save) await page.locator('#open').setInputFiles(save)
  else {
    await click('files')
    await click('new/chicago')
  }
  await page.waitForFunction(() => document.querySelector('#name').textContent === 'Chicago')
  await page.waitForTimeout(1200)
  await page.exposeFunction('middle', async (down) => {
    if (down) {
      await page.mouse.move(540, 430)
      await page.mouse.down({ button: 'middle' })
    } else {
      await page.mouse.move(540 + 390 * Math.sin(119 / 13), 430 + 240 * Math.sin(119 / 11))
      await page.mouse.up({ button: 'middle' })
    }
  })
  for (const tool of ['inspect', 'transit']) {
    await click('tool/' + tool)
    await click('fit')
    await page.waitForTimeout(250)
    const stats = await page.evaluate(async (step) => {
      const canvas = document.querySelector('#map')
      const tick = () => Number(document.querySelector('#clock').dataset.tick)
      const start = tick()
      const results = []
      function wheel(deltaY) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', { clientX: 708, clientY: 460, deltaY, cancelable: true }),
        )
      }
      for (const [phase, delta] of [
        ['zoom in', -step],
        ['pan', 0],
        ['zoom out', step],
      ]) {
        const extent = () => parseFloat(document.querySelector('#extent').textContent)
        const before = extent()
        if (!delta) await window.middle(true)
        const gaps = []
        const from = performance.now()
        let prior = from
        for (let i = 0; i < 120; i++) {
          if (delta) wheel(delta)
          else
            canvas.dispatchEvent(
              new PointerEvent('pointermove', {
                pointerId: 1,
                clientX: 540 + 390 * Math.sin(i / 13),
                clientY: 430 + 240 * Math.sin(i / 11),
                buttons: 4,
              }),
            )
          await new Promise(requestAnimationFrame)
          const now = performance.now()
          gaps.push(now - prior)
          prior = now
        }
        const ms = prior - from
        if (!delta) {
          await window.middle(false)
          await new Promise((resolve) => setTimeout(resolve, 600))
        }
        if (delta && (extent() - before) * delta <= 0)
          throw new Error(phase + ' failed: ' + before + ' → ' + extent())
        gaps.sort((a, b) => a - b)
        results.push({
          phase,
          km: extent(),
          fps: Math.round(120000 / ms),
          p95: Math.round(gaps[113]),
          max: Math.round(gaps.at(-1)),
          over50: gaps.filter((x) => x > 50).length,
        })
      }
      return { results, simSeconds: (tick() - start) * 0.4 }
    }, Number(wheelDelta))
    console.log(tool, stats)
    assert.ok(stats.simSeconds > 0)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
