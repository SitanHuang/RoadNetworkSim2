import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1366, height: 768 },
    colorScheme: 'light',
  })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const panel = page.locator('#panel')
  const click = (key) =>
    page
      .locator('[data-action="' + key + '"]:visible')
      .first()
      .click()
  const field = (key) => panel.locator('[data-field="' + key + '"]')
  const example = async (key, name) => {
    await click('files')
    await click('examples')
    await click('new/' + key)
    await page.waitForFunction(
      (value) => document.querySelector('#name').textContent === value,
      name,
    )
  }
  const capture = async (name) => {
    await page.mouse.move(12, 12)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, name + '.png') })
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), name)
  }
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await example('empty', 'New town')
  await click('tool/road')
  const name = field('roadName')
  await name.fill('Quay Street')
  await name.blur()
  const point = (x) => page.mouse.click(x, 300)
  await point(120)
  await point(270)
  await page.mouse.click(270, 300, { button: 'right' })
  await name.fill('')
  await name.blur()
  await point(270)
  await point(420)
  await field('freshName').check()
  await point(570)
  assert.ok(!(await field('freshName').isChecked()))
  await point(720)
  await page.mouse.click(720, 460)
  await click('tool/inspect')
  const inspect = async (x, y = 300) => {
    await page.mouse.click(x, y)
    return field('name').inputValue()
  }
  assert.equal(await inspect(340), 'Quay Street')
  const next = await inspect(495)
  assert.ok(next && next !== 'Quay Street')
  assert.equal(await inspect(645), next)
  assert.notEqual(await inspect(720, 380), next)
  console.log('Road extensions, fresh names and turns passed')

  await example('northmoor', 'Northmoor')
  await click('tool/transit')
  const lines = panel.locator('#tx-live [data-action^="tx/line/"]')
  assert.equal(await lines.count(), 3)
  await click('tx/period/60')
  for (const [mode, line, count] of [
    ['metro', 'M1', 4],
    ['rail', 'R1', 2],
    ['bus', 'B1', 5],
  ]) {
    await click('tx/mode/' + mode)
    assert.equal(await lines.count(), 1)
    assert.ok((await lines.first().innerText()).includes(line))
    assert.ok(await panel.locator('[data-action="tx/period/60"].on').count())
    await capture('services-' + mode)
    await click('tx/tab/stops')
    assert.equal(await panel.locator('#tx-live tbody tr').count(), count)
    await click('tx/tab/matrix')
    assert.equal(await panel.locator('.tx-axis[data-action]').count(), 1)
    await click('tx/tab/lines')
  }
  await click('stats')
  await click('service-mode/rail')
  const section = page.locator('section:has([data-action="service-mode/rail"])').last()
  assert.match(await section.innerText(), /R1 · Airport/)
  assert.doesNotMatch(await section.innerText(), /B1 · Northfield|M1 · Western/)
  await click('close')
  await click('files')
  await click('history')
  const key = page.locator('#history-key')
  await page.waitForSelector('#history-key i')
  assert.match(await key.innerText(), /Rail/)
  const map = page.locator('svg[aria-label="Historical street and rail plan"]')
  const before = await map.innerHTML()
  await page.locator('#history-transit').uncheck()
  assert.doesNotMatch(await key.innerText(), /Rail/)
  assert.notEqual(await map.innerHTML(), before)
  await capture('history-streets')
  await page.locator('#history-transit').check()
  assert.equal(await map.innerHTML(), before)
  assert.deepEqual(errors, [])
  console.log('Northmoor mode filters, statistics and history passed')
} finally {
  await browser.close()
}
