import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })

try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1024, height: 720 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const panel = page.locator('#panel')
  const click = (key) =>
    page
      .locator('[data-action="' + key + '"]')
      .first()
      .click()
  const field = (name) => panel.locator('[data-field="' + name + '"]')
  const permission = field('junction/redTurn')
  const uTurn = field('junction/uTurn')
  const approach = field('approach')
  const movement = panel.locator('tr').filter({ has: page.locator('[data-action="node-id/12"]') })
  const shot = async (name) => {
    await page.mouse.move(20, 90)
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'red-turn-' + name + '.png') })
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      name + ' overflow',
    )
  }
  // Linton, southbound on Station Road and westbound on North Way at J12.
  const plan = async () => {
    await click('tool/route')
    await page.fill('#route-0', '6')
    await page.fill('#route-1', '43')
    await click('replan')
  }
  const estimate = async (label) => {
    await plan()
    assert.match(await movement.innerText(), label)
    return Number.parseFloat(await movement.locator('td').last().innerText())
  }

  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  page.setDefaultTimeout(6500)
  const allowed = await estimate(/Right on red · stop and yield/)
  await movement.scrollIntoViewIfNeeded()
  await shot('route')
  await movement.locator('button').click()
  await approach.selectOption('8')
  assert.equal(await permission.isChecked(), true)
  assert.equal(await uTurn.isChecked(), false)
  await permission.uncheck()
  await uTurn.check()
  await approach.selectOption('-13')
  assert.equal(await permission.isChecked(), true)
  assert.equal(await uTurn.isChecked(), false)
  await approach.selectOption('8')
  assert.equal(await permission.isChecked(), false)
  assert.equal(await uTurn.isChecked(), true)
  await field('turn/8/44').uncheck()
  assert.equal(await permission.count(), 0)
  await click('undo')
  const restored = await estimate(/Signal · right/)
  await movement.locator('button').click()
  await approach.selectOption('8')
  assert.equal(await permission.isChecked(), false)
  assert.equal(await uTurn.isChecked(), true)
  await uTurn.scrollIntoViewIfNeeded()
  await shot('junction')
  await click('junction/lanes')
  assert.match(await panel.innerText(), /U-turn · lane 1/)
  await shot('lanes')
  await click('junction/lane-in:1')
  assert.doesNotMatch(await panel.innerText(), /U-turn · lane 1/)
  await click('junction/lane-cancel')
  await click('save')
  await page.waitForFunction(() =>
    document.querySelector('#notice').textContent.includes('Snapshot saved'),
  )
  await page.reload()
  await page.waitForSelector('#panel .values')
  await click('pause')
  const ordinary = await estimate(/Signal · right/)
  assert.equal(ordinary, restored)
  assert.ok(allowed > 0 && allowed < ordinary)
  await movement.locator('button').click()
  await approach.selectOption('8')
  assert.equal(await permission.isChecked(), false)
  assert.equal(await uTurn.isChecked(), true)
  await permission.check()
  await uTurn.uncheck()
  assert.equal(await estimate(/Right on red · stop and yield/), allowed)

  // Require southbound traffic to continue past J12, then turn back at J130.
  await movement.locator('button').click()
  await approach.selectOption('8')
  await field('turn/8/44').uncheck()
  await field('turn/8/17').uncheck()
  await page.keyboard.press('Control+f')
  await page.fill('#query', 'Junction 130')
  await click('node-id/130')
  await approach.selectOption('13')
  await field('turn/13/135').uncheck()
  await field('turn/13/131').uncheck()
  await uTurn.check()
  await plan()
  const returnLink = panel.locator('[data-action="node-id/130"]')
  assert.match(await returnLink.innerText(), /U-turn/)
  await returnLink.scrollIntoViewIfNeeded()
  await shot('return')
  assert.deepEqual(errors, [])
  console.log(
    `Linton J12 passed offline. Signal turn ${ordinary} s, right on red ${allowed} s. Turn ban, undo, snapshot restore and J130 U-turn passed.`,
  )
} finally {
  await browser.close()
}
