import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { scenario } from '../src/city/examples.ts'
import { prepare } from '../src/city/prepare.ts'
import { traceQueue } from '../src/ui/roads/queue-trace.ts'

function backup() {
  const game = prepare({ ...scenario('beijing-inner'), minutes: 0 })
  const { sim } = game
  sim.rng.state = 7331
  sim.conditions.frequency = 0
  for (let i = 0; i < 6000; i++) {
    game.step()
    if (i % 10) continue
    for (const car of sim.cars.values()) {
      if (car.hold !== 'storage' || car.speed >= 1.4) continue
      const { sections } = traceQueue(sim, car)
      if (sections.length >= 3 && sections.at(-1).front.hold === 'signal') {
        return { state: game.save(), sections, first: car.id }
      }
    }
  }
  throw new Error('No traffic signal held a queue across two upstream roads.')
}
const { state, sections, first } = backup()
console.log(sections.map((s) => [s.edge.id, s.edge.road.name, s.count, s.front.hold]))
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const panel = page.locator('#panel')
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('files')
  await page.locator('#open').setInputFiles({
    name: 'queue.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ state })),
  })
  await page.waitForFunction(() => document.querySelector('#name').textContent.includes('Beijing'))
  await click('tool/search')
  await page.locator('#query').fill('阜成门桥出口')
  assert.equal(await page.locator('#results button').count(), 2)
  const road = sections[0].edge.road.id
  await page.locator('#query').fill('Road ' + road)
  await click('focus/' + road)
  const link = panel.locator('[data-preview^="spill/' + first + '/"]')
  await panel.locator('.queue-trace').first().scrollIntoViewIfNeeded()
  await link.hover()
  assert.match(await panel.innerText(), /Red signal/)
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await page.waitForTimeout(300)
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'queue-trace.png') })
  await link.click({ button: 'right' })
  assert.equal(await link.getAttribute('data-action'), 'focus/' + sections.at(-1).edge.road.id)
  await link.click()
  await page.waitForSelector('[data-action="corridor-view/' + sections.at(-1).edge.road.id + '"]')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
