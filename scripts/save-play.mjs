import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')
const browser = await chromium.launch({ executablePath: process.env.CHROME })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1100, height: 720 } })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    window.requests = 0
    Object.defineProperty(navigator.storage, 'persisted', { value: async () => false })
    Object.defineProperty(navigator.storage, 'persist', {
      value: async () => {
        window.requests++
        return true
      },
    })
  })
  const dialog = page.locator('dialog')
  const ready = () => dialog.locator('#save-library:not([inert])').waitFor()
  const click = (key) => page.locator(`[data-action="${key}"]`).first().click()
  const command = (key) => dialog.locator(`[data-save="${key}"]`).click()
  const input = (name) => dialog.locator(`[name="${name}"]`)
  const version = (label) => dialog.locator('[data-version]').filter({ hasText: label })
  await page.goto(pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href)
  await page.waitForSelector('#panel .values')
  await click('pause')
  await page.keyboard.press('Control+Shift+s')
  await page.waitForSelector('[name=snapshot]:focus')
  for (const label of ['Before <works>', 'After & beyond']) {
    await input('snapshot').fill(label)
    await command('snapshot')
    await version(label).waitFor()
  }
  await input('checkpoint').selectOption('15')
  await ready()
  assert.equal(await page.evaluate(() => window.requests), 0)
  await command('persist')
  await ready()
  assert.equal(await page.evaluate(() => window.requests), 1)
  assert.match(await dialog.innerText(), /Persistent storage was granted/)
  await input('search').fill('before')
  assert.equal(await dialog.locator('[data-version]').count(), 1)
  await version('Before <works>').click()
  const [download] = await Promise.all([page.waitForEvent('download'), command('export')])
  const data = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(data.state.city.name, 'Linton')
  await input('search').fill('')
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme })
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: resolve(process.env.SCREENSHOTS, 'files-' + colorScheme + '.png'),
      })
  }
  await click('close')
  await click('stats')
  await click('trial/open')
  await click('trial/saved')
  await version('Before <works>').click()
  assert.equal(
    await version('Before <works>').evaluate((el) => document.activeElement === el),
    true,
  )
  await dialog.locator('[data-plan="b"]').click()
  await command('assign')
  assert.match(await dialog.locator('[data-plan="b"]').innerText(), /Before <works>/)
  await command('live')
  assert.match(await dialog.locator('[data-plan="b"]').innerText(), /Current map/)
  await version('After & beyond').click()
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: resolve(process.env.SCREENSHOTS, 'files-comparison.png') })
  await command('compare')
  await dialog.locator('[data-action="trial/run"]').waitFor()
  assert.match(await dialog.innerText(), /Before <works>[\s\S]*After & beyond/)
  const tick = await page.locator('#clock').getAttribute('data-tick')
  await input('minutes').fill('5')
  await input('warmup').fill('2')
  await input('limit').fill('5')
  await click('trial/run')
  await dialog.locator('#trial-mode-results').waitFor({ timeout: 30000 })
  assert.equal(await page.locator('#clock').getAttribute('data-tick'), tick)
  await click('close')
  await click('files')
  await version('Before <works>').click()
  await command('plan')
  assert.match(await dialog.locator('[data-plan="a"]').innerText(), /Before <works>/)
  assert.match(await dialog.locator('[data-plan="b"]').innerText(), /Current map/)
  await command('compare')
  await dialog.locator('[data-action="trial/run"]').waitFor()
  await click('close')
  await click('files')
  await version('Before <works>').click()
  await command('restore')
  await dialog.waitFor({ state: 'hidden' })
  await click('files')
  await version('Before restore').waitFor()
  assert.equal(await input('checkpoint').inputValue(), '15')
  await version('Before <works>').click()
  await command('copy')
  await dialog.waitFor({ state: 'hidden' })
  await click('files')
  await dialog.locator('[data-city]').nth(1).waitFor()
  assert.equal(await dialog.locator('[data-city]').count(), 2)
  const cities = dialog.locator('[data-city]')
  assert.equal(await dialog.locator('[data-save="delete-city"]').count(), 0)
  await cities.nth(1).click()
  page.once('dialog', (d) => d.dismiss())
  await command('delete-city')
  await ready()
  assert.equal(await cities.count(), 2)
  await version('After & beyond').click()
  page.once('dialog', (d) => d.accept())
  await command('forget')
  await ready()
  assert.equal(await version('After & beyond').count(), 0)
  page.once('dialog', (d) => d.accept())
  await command('delete-city')
  await ready()
  assert.equal(await cities.count(), 1)
  await click('close')

  // Earlier snapshots had no city ID or counts in the index.
  await page.evaluate(async (save) => {
    const request = indexedDB.open('road-network-sim', 1)
    const db = await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction(['index', 'cities'], 'readwrite')
    tx.objectStore('index').put({ id: 'earlier', name: 'Legacy', time: 0, when: 0 }, 'earlier')
    tx.objectStore('cities').put(save, 'earlier')
    db.close()
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onabort = () => reject(tx.error)
    })
  }, data)
  await click('files')
  await cities.filter({ hasText: 'Legacy' }).click()
  await command('inspect')
  await ready()
  assert.match(await dialog.locator('.save-detail').innerText(), /Residents[\s\S]*Export size/)
  assert.equal(await dialog.locator('[data-save="delete-city"]').count(), 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
