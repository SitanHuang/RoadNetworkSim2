import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(4000)
  const key = (k) => page.keyboard.press(k)
  const click = (a) =>
    page
      .locator('[data-action="' + a + '"]')
      .first()
      .click()
  const title = () => page.locator('#wiki-title').innerText()
  const input = page.locator('#wiki-query')
  const shot = async (name) => {
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'wiki-' + name + '.png') })
  }
  await page.goto(pathToFileURL(resolve('index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await click('help')
  await shot('contents')
  for (const [q, expected] of [
    ['mode split', 'Inbound and outbound trips by mode'],
    ['fixed rush hour', 'Trip generation and destinations'],
    ['boardings', 'Passengers, loads and demand'],
    ['platform', 'Stations and platforms'],
    ['metro vs regional', 'Bus, metro and regional rail'],
    ['exit full', 'Road queues and demand'],
  ]) {
    await key('Control+f')
    await input.fill(q)
    await key('Enter')
    assert.equal(await title(), expected)
    assert.ok(await page.locator('article mark').count())
    await shot(q.replaceAll(' ', '-'))
  }
  await page.locator('#wiki-back').click()
  assert.equal(await title(), 'Bus, metro and regional rail')
  await page.locator('#wiki-forward').click()
  assert.equal(await input.inputValue(), 'exit full')
  await key('Escape')
  assert.equal(await input.inputValue(), '')
  await input.fill('<img onerror=alert()>')
  assert.equal(await page.locator('#wiki-topics img').count(), 0)
  await input.fill('')
  await page.setViewportSize({ width: 1024, height: 640 })
  const topics = page.locator('#wiki-topics button')
  const count = await topics.count()
  for (let i = 0; i < count; i++) {
    await topics.nth(i).click()
    const name = await title()
    assert.equal(name, await topics.nth(i).innerText())
    const overflow = await page
      .locator('.manual article')
      .evaluate((a) => a.scrollWidth - a.clientWidth)
    assert.equal(overflow, 0, name)
  }
  await click('close')
  await page.setViewportSize({ width: 1366, height: 768 })
  await click('city')
  await page.locator('[data-field="theme"]').selectOption('dark')
  await click('close')
  await click('files')
  await click('examples')
  await click('new/empty')
  await page.waitForSelector('dialog', { state: 'hidden' })
  await key('r')
  await page.mouse.click(150, 340)
  await page.mouse.click(880, 340)
  await key('u')
  await shot('road')
  await click('tx/tab/stops')
  await key('F1')
  assert.equal(await title(), 'Stations and platforms')
  await shot('station-dark')
  await click('close')
  for (const x of [250, 750]) {
    await click('tx/tab/stops')
    await click('tx/place/metro')
    await page.mouse.click(x, 326)
    const details = await page.locator('#panel').innerText()
    assert.match(details, /112 × 18 m/)
    assert.match(details, /Street side/)
    await click('tx/auto-angle')
  }
  await click('tx/tab/lines')
  await click('tx/new/metro')
  for (const x of [250, 750]) await page.mouse.click(x, 334)
  await key('Enter')
  await page.waitForSelector('.tx-route')
  assert.equal(await page.locator('.tx-route [data-action^="tx/stop/"]').count(), 2)
  await shot('new-line')
  await click('tx/tab/stops')
  const stations = page.locator('#tx-live [data-action^="tx/stop/"]')
  assert.equal(await stations.count(), 2)
  await stations.first().click()
  await page.waitForSelector('[data-field="tx/angle"]')
  assert.ok(await page.locator('#tx-live [data-action^="tx/line/"]').count())
  assert.deepEqual(errors, [])
  console.log(count, 'articles tested offline, including search, history and metro construction')
} finally {
  await browser.close()
}
