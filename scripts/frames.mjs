const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
const failures = []
page.on('pageerror', (e) => {
  console.error(e)
  failures.push(e)
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.error(m.text())
    failures.push(m.text())
  }
})
page.setDefaultTimeout(4000)
const click = (cmd) =>
  page
    .locator('[data-action="' + cmd + '"]')
    .first()
    .click()
const field = (key) => page.locator('[data-field="' + key + '"]')
const source = process.argv[2]
const streets = new Map([
  ['chicago-rush', 3282],
  ['beijing-inner', 2395],
])
const duration = Number(process.argv[3] ?? 8) * 1000
const shot = async (name) => {
  await page.waitForTimeout(300)
  await page.screenshot({ path: '/tmp/' + name + '.png' })
}
const txt = (id) => page.locator('#' + id).innerText()
try {
  page.setDefaultTimeout(35000)
  await page.goto('file://' + process.cwd() + '/index.html')
  await page.waitForSelector('#panel .values')
  await click('rate/1')
  const road = streets.get(source)
  if (road) {
    await click('files')
    await click('examples')
    await click('new/' + source)
    await page.waitForFunction(
      () => document.querySelector('#name').textContent !== 'Linton',
      undefined,
      { timeout: 120000 },
    )
    await click('layer/speed')
    await click('map-window/15')
    await click('directions')
    await page.keyboard.press('Control+f')
    await page.fill('#query', 'Road ' + road)
    await click('focus/' + road)
    await click('rate/1')
    await page.waitForSelector('[data-action="directions"].on')
    await page.waitForTimeout(2500)
  } else {
    await page.locator('#open').setInputFiles(source)
    await page.waitForFunction(() => document.querySelector('#name').textContent !== 'Linton')
    await page.waitForTimeout(3500)
  }
  if (process.env.INDIVIDUAL) {
    await click('city')
    await field('detail').selectOption('individual')
    await click('close')
  }
  console.log((await txt('panel')).slice(0, 160), await txt('fps'))
  await shot(road ? source + '-street' : 'regional')
  for (const move of [false, true]) {
    const res = await page.evaluate(
      async ({ move, duration }) => {
        const el = document.getElementById('map')
        const start = performance.now()
        const stamps = []
        const ticks = () => Number(document.getElementById('clock').dataset.tick)
        const first = ticks()
        if (move)
          el.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 500, clientY: 450 }))
        for (let i = 0; performance.now() - start < duration; i++) {
          if (move && i % 3 === 0)
            el.dispatchEvent(
              new WheelEvent('wheel', {
                deltaY: Math.sin(i / 25) * 10,
                clientX: 500 + Math.cos(i / 58) * 300,
                clientY: 450,
              }),
            )
          await new Promise((r) => requestAnimationFrame(r))
          stamps.push(performance.now())
        }
        const dt = (performance.now() - start) / 1000
        const times = stamps
          .slice(1)
          .map((x, i) => x - stamps[i])
          .sort((a, b) => a - b)
        return {
          dt,
          elapsed: (ticks() - first) * 0.4,
          frames: stamps.length,
          fps: stamps.length / dt,
          p95: times[Math.floor(times.length * 0.95)],
          worst: times.at(-1),
          over100ms: times.filter((ms) => ms > 100).length,
        }
      },
      { move, duration },
    )
    console.log(move ? 'wheel' : 'static', res)
  }
  const name = await txt('name')
  await page.reload()
  await page.waitForFunction(
    (expected) => document.querySelector('#name')?.textContent === expected,
    name,
  )
  console.log('Reopened autosave', name, await txt('clock'))
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
