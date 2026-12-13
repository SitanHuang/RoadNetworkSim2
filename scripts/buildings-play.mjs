import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Game } from '../src/city/game.ts'
import { scenario } from '../src/city/examples.ts'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype
    window.stats = { fills: 0, transforms: 0, labels: [] }
    for (const key of ['translate', 'transform', 'fillRect', 'fill', 'fillText', 'clearRect']) {
      const original = proto[key]
      proto[key] = function (...args) {
        if (this.canvas.id === 'scenery') {
          if (key === 'clearRect') window.stats = { fills: 0, transforms: 0, labels: [] }
          else if (key === 'translate' || key === 'transform') window.stats.transforms++
          else if (key === 'fillText') window.stats.labels.push(args[0])
          else window.stats.fills++
        }
        return original.apply(this, args)
      }
    }
  })
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  const click = (key) =>
    page
      .locator('[data-action="' + key + '"]')
      .first()
      .click()
  const shot = async (name) => {
    await page.mouse.move(50, 55)
    await page.waitForTimeout(300)
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: resolve(process.env.SCREENSHOTS, 'buildings-' + name + '.png'),
      })
    const { labels, fills, transforms } = await page.evaluate(() => window.stats)
    console.log(name, { fills, transforms, labels: labels.length })
    return { labels, fills, transforms }
  }
  const load = async (city, camera) => {
    const game = new Game(city, 7.75 * 3600)
    const buffer = Buffer.from(JSON.stringify({ state: game.save(), camera }))
    await page
      .locator('#open')
      .setInputFiles({ name: 'map.json', mimeType: 'application/json', buffer })
    await page.waitForFunction(
      (name) => document.querySelector('#name').textContent === name,
      city.name,
    )
  }
  await click('pause')
  await shot('linton')
  const { city } = scenario('chicago')
  await load(city)
  const chicago = await shot('chicago')
  await click('layer/zones')
  await shot('chicago-land')
  await click('layer/network')
  const sample = scenario('linton').city
  sample.name = 'Building detail'
  const site = (name, fields) =>
    Object.assign(
      sample.zones.find((z) => z.name === name),
      fields,
    )
  site('Highfield', { capacity: 420, occupied: 310 })
  site('The Orchard', { capacity: 1000, occupied: 780 })
  site('Westgate', { capacity: 2700, occupied: 1800, floorRatio: 1.2, construction: 43200 })
  site('Civic Quarter', { capacity: 4000, occupied: 0, abandoned: true })
  await load(sample, { x: 530, y: 360, zoom: 1.12 })
  const { labels: street } = await shot('street')
  await click('fit')
  const { labels: whole } = await shot('town')
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await page.locator('dialog').getByRole('button', { name: 'Close', exact: true }).click()
  await shot('dark')
  await click('layer/speed')
  await shot('traffic')
  assert.ok(chicago.labels.length > 0)
  assert.ok(chicago.fills < 1000 && chicago.transforms < 1000, 'City view drew individual lots')
  assert.ok([...street, ...whole].some((text) => text.includes('Expansion')))
  assert.ok(whole.some((text) => text.includes('Abandoned')))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
