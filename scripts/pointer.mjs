import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  for (const deviceScaleFactor of [1, 1.25, 2]) {
    const page = await browser.newPage({
      viewport: { width: 1367, height: 769 },
      deviceScaleFactor,
      offline: true,
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e))
    page.setDefaultTimeout(6000)
    const click = (key) =>
      page
        .locator('[data-action="' + key + '"]')
        .first()
        .click()
    await page.goto(pathToFileURL(resolve('index.html')).href)
    await page.waitForSelector('#panel .values')
    await click('pause')
    await click('files')
    await click('examples')
    await click('new/empty')
    await page.waitForFunction(() => document.querySelector('#name').textContent === 'New town')
    await click('tool/road')
    await page.mouse.click(180, 200)
    await page.mouse.click(700, 560)
    await page.mouse.click(700, 560, { button: 'right' })
    const position = () => page.locator('#position').textContent()
    await page.mouse.move(700, 560)
    const initial = await position()
    for (const delta of [-180, -180, -180, 200, 200, 150]) {
      await page.mouse.wheel(0, delta)
      await page.waitForTimeout(385)
      assert.equal(await position(), initial)
      assert.equal(await page.locator('#tip').textContent(), 'Junction')
    }
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(563, 379, { steps: 9 })
    await page.waitForTimeout(110)
    await page.mouse.up({ button: 'middle' })
    await page.waitForTimeout(350)
    assert.equal(await position(), initial)
    assert.equal(await page.locator('#tip').textContent(), 'Junction')
    // Measure the rendered centre of the snap ring in CSS pixels.
    const error = await page.evaluate(() => {
      const map = document.querySelector('#map'),
        rect = map.getBoundingClientRect()
      const scaleX = map.width / rect.width
      const scaleY = map.height / rect.height
      const cursorX = (563 - rect.left) * scaleX
      const cursorY = (379 - rect.top) * scaleY
      const x = Math.round(cursorX),
        y = Math.round(cursorY)
      const d = Math.ceil(8 * Math.max(scaleX, scaleY)),
        w = 2 * d + 1
      const data = map.getContext('2d').getImageData(x - d, y - d, w, w).data
      let sx = 0,
        sy = 0,
        n = 0
      for (let i = 0; i < w * w; i++) {
        if (data[i * 4 + 1] - data[i * 4] > 60 && data[i * 4 + 3] > 150) {
          sx += x + (i % w) - d + 0.5 - cursorX
          sy += y + Math.floor(i / w) - d + 0.5 - cursorY
          n++
        }
      }
      return Math.hypot(sx / scaleX, sy / scaleY) / n
    })
    console.log('Scale', deviceScaleFactor, 'pointer error', error, 'CSS px')
    assert.ok(error < 1)
    // After release, keep the cursor still and check for a reversal over 60 frames.
    await page.mouse.down({ button: 'middle' })
    await page.mouse.move(723, 299, { steps: 3 })
    await page.mouse.up({ button: 'middle' })
    const samples = await page.evaluate(async () => {
      const coords = []
      for (let frame = 0; frame < 60; frame++) {
        await new Promise(requestAnimationFrame)
        const fields = document.querySelector('#position').textContent.trim().split(/\s+/)
        coords.push([Number(fields[1]), Number(fields[3])])
      }
      return coords
    })
    const origin = initial.trim().split(/\s+/)
    assert.ok(samples.at(-1)[0] < Number(origin[1]) && samples.at(-1)[1] > Number(origin[3]))
    for (let i = 1; i < samples.length; i++) {
      const [x, y] = samples[i],
        [beforeX, beforeY] = samples[i - 1]
      assert.ok(
        x <= beforeX && y >= beforeY,
        'Map reversed at frame ' + i + ' from ' + samples[i - 1] + ' to ' + samples[i],
      )
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}
