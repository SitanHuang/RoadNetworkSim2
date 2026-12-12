import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { Game } from '../src/city/game.ts'
import { at } from '../src/core/geometry.ts'
import { speed } from '../src/walk/network.ts'
import { corridor } from '../test/fixture.ts'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
  const errors = []
  page.on('pageerror', (error) => errors.push(error))
  const click = (key) =>
    page
      .locator('[data-action="' + key + '"]')
      .first()
      .click()
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')

  const city = corridor()
  city.name = 'Walk test'
  city.walk = { enabled: true, share: 2, paths: [] }
  const game = new Game(city, 180)
  const { walk, rng, time } = game.sim
  const trip = { source: 8, destination: 9, origin: 1, target: 4, start: 0, purpose: 'Work' }
  walk.assign([trip], rng)
  walk.step(time)
  const [walker] = walk.walkers
  const camera = { ...at(walker.points, time * speed), zoom: 3 }
  const buffer = Buffer.from(JSON.stringify({ state: game.save(), camera }))
  await page
    .locator('#open')
    .setInputFiles({ name: 'walk.json', mimeType: 'application/json', buffer })
  await page.waitForFunction(() => document.getElementById('name').textContent === 'Walk test')
  const bounds = await page.locator('#map').boundingBox()
  const centre = [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2]
  await page.mouse.move(...centre)
  assert.match(await page.locator('#tip').textContent(), /Pedestrian/)
  await page.mouse.click(...centre)
  const panel = page.locator('#panel')
  assert.match(await panel.innerText(), /Pedestrian 1/)
  await click('follow')
  await click('rate/5')
  await page.waitForTimeout(1500)
  await click('pause')
  await page.mouse.move(...centre)
  assert.match(await page.locator('#tip').textContent(), /Pedestrian 1/)
  await click('zone-id/9')
  await page.keyboard.press('Backspace')
  assert.match(await panel.innerText(), /Pedestrian 1/)
  assert.deepEqual(errors, [])
  console.log('Offline pedestrian selection, tracking and return passed')
} finally {
  await browser.close()
}
