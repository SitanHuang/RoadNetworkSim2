// Run with node --experimental-strip-types scripts/driveway-play.mjs
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { Random } from '../src/core/demand.ts'
import { dt } from '../src/core/simulation.ts'

function blockedDriveway() {
  const game = prepare({ ...scenario('beijing-urban'), minutes: 0 })
  const { sim } = game
  const save = sim.save()
  const seed = 7331
  const hazards = new Random(seed ^ 0x1a5d328)
  save.seed = seed
  save.incidents.exposure = -Math.log(1 - hazards.draw())
  save.hazards = hazards.state
  sim.restore(save)
  for (let i = 0; i < 3600 / dt; i++) {
    game.step()
    const waiting = sim.pending.find((t) => t.entry?.edge === 1399 && t.entryWait?.offer)
    if (waiting && i > 60 / dt) {
      return { state: game.save(), source: waiting.source, driver: waiting.entryWait.offer.id }
    }
  }
  throw new Error('No driver offered a gap in the first hour.')
}

const { state, source, driver } = blockedDriveway()
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(8000)
  const panel = page.locator('#panel')
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  async function shot(name) {
    await page.waitForTimeout(200)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(await panel.evaluate((p) => p.scrollWidth <= p.clientWidth + 1), name + ' overflow')
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await page.locator('#open').setInputFiles({
    name: 'beijing.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ state })),
  })
  await page.waitForFunction(() => document.querySelector('#name').textContent.includes('Beijing'))
  await click('stats')
  await page.locator(`dialog [data-action="zone-id/${source}"]`).first().click()
  const site = panel.locator('[data-action^="driveway/1399/"]').first()
  await site.hover()
  await site.click()
  await page.mouse.move(20, 90)
  assert.match(await panel.locator('.entry-queues').first().innerText(), /Est\. [0-9]+ s/)
  await shot('driveway-district')
  await panel.locator('.entry-queues [data-action="focus/1399"]').first().click()
  await site.click()
  await shot('driveway-road')
  const driverLink = panel.locator(`.entry-gap [data-action="vehicle/${driver}"]`).first()
  await driverLink.hover()
  await shot('driveway-driver')
  await driverLink.click()
  assert.match(await panel.innerText(), new RegExp(String(driver)))
  await click('previous')
  await click('city')
  await page.locator('[data-field=theme]').selectOption('dark')
  await page.locator('dialog [data-action=close]').click()
  await shot('driveway-dark')
  assert.deepEqual(errors, [])
  console.log('Driveway locations, waiting causes and yielding drivers passed offline.')
} finally {
  await browser.close()
}
