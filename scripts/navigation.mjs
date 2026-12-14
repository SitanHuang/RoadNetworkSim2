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
    await click('examples')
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
      const extent = () => parseFloat(document.querySelector('#extent').textContent)
      const settle = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      function probe() {
        canvas.dispatchEvent(
          new PointerEvent('pointermove', { pointerId: 1, clientX: 708, clientY: 460 }),
        )
        return document
          .querySelector('#position')
          .textContent.match(/-?\d+(?:\.\d+)?/g)
          .map(Number)
      }
      const start = tick()
      const begin = performance.now()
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
        const before = extent()
        const [x, y] = probe()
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
        const renderer = document.querySelector('#traffic').hidden ? '2D' : 'WebGL'
        if (!delta) await window.middle(false)
        // Measure the final extent and cursor anchor after easing, outside
        // the frame timing sample. A stationary pan must fail the test.
        await settle(600)
        const [endX, endY] = probe()
        const displacement = Math.hypot(endX - x, endY - y)
        if (!delta && displacement < 1) throw new Error('Pan did not change the world position')
        if (delta && displacement > 0.2)
          throw new Error('Zoom shifted the cursor by ' + displacement + ' m')
        if (delta && (extent() - before) * delta <= 0)
          throw new Error(phase + ' failed to change the extent from ' + before + ' to ' + extent())
        gaps.sort((a, b) => a - b)
        results.push({
          phase,
          renderer,
          km: extent(),
          fps: Math.round(120000 / ms),
          p95: Math.round(gaps[113]),
          max: Math.round(gaps.at(-1)),
          over50: gaps.filter((x) => x > 50).length,
        })
      }
      const simSeconds = (tick() - start) * 0.4
      const wallSeconds = (performance.now() - begin) / 1000
      return {
        results,
        simSeconds: +simSeconds.toFixed(1),
        wallSeconds: +wallSeconds.toFixed(2),
        pace: +(simSeconds / wallSeconds).toFixed(2),
      }
    }, Number(wheelDelta))
    console.log(tool, stats)
    assert.ok(stats.pace >= 0.8, 'The simulation fell below 80% of real time')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
