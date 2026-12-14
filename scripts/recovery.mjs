import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright')

const url = pathToFileURL(resolve(process.argv[2] ?? 'index.html')).href
const browser = await chromium.launch({ executablePath: process.env.CHROME, headless: true })
const failures = []
const action = (cmd) => '[data-action="' + cmd + '"]'
const saved = 'dialog [data-version]'
const tick = () => Number(document.querySelector('#clock').dataset.tick)

async function session(blocked = false) {
  // Each test has its own temporary browser profile, including its file:// database.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => failures.push(error))
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text())
  })
  if (blocked)
    await page.addInitScript(() => {
      for (const key of ['localStorage', 'indexedDB']) {
        Object.defineProperty(window, key, {
          get() {
            throw new DOMException('Blocked by test', 'SecurityError')
          },
        })
      }
    })
  await page.goto(url)
  await page.waitForSelector('#panel .values')
  const click = async (cmd) => {
    await page.locator(action(cmd)).first().click()
    if (cmd === 'files') await page.locator('dialog #save-library:not([inert])').waitFor()
  }
  const file = (cmd) => page.locator('dialog ' + action(cmd)).click()
  const field = (key) => page.locator('[data-field="' + key + '"]')
  async function download(cmd) {
    const [result] = await Promise.all([page.waitForEvent('download'), file(cmd)])
    return readFile(await result.path())
  }
  async function snapshot() {
    const label = 'Check ' + Date.now()
    await page.locator('dialog [name=snapshot]').fill(label)
    await page.locator('dialog [data-save=snapshot]').click()
    await page.locator('dialog #save-library:not([inert])').waitFor()
    assert.equal(
      await page.locator(saved).filter({ hasText: label }).count(),
      1,
      await page.locator('dialog').innerText(),
    )
  }
  return { page, click, file, field, download, snapshot }
}

async function disk(replacement) {
  const request = indexedDB.open('road-network-sim', 1)
  const db = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const tx = db.transaction(['index', 'cities'], replacement ? 'readwrite' : 'readonly')
  const cities = tx.objectStore('cities')
  const index = tx.objectStore('index').getAll()
  let data
  index.onsuccess = () => {
    const head = index.result.filter((row) => row.latest).sort((a, b) => b.when - a.when)[0]
    if (replacement) cities.put(replacement, head.id)
    data = cities.get(head.id)
  }
  const count = cities.count()
  db.close()
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  })
  const row =
    data.result instanceof Blob
      ? await new Response(data.result.stream().pipeThrough(new DecompressionStream('gzip'))).json()
      : data.result
  const estimate = await navigator.storage.estimate()
  return {
    version: row.state.version,
    tick: row.state.simulation?.tick,
    count: count.result,
    vehicles: row.state.simulation?.cars.length,
    jsonBytes: new Blob([JSON.stringify(row)]).size,
    used: estimate.usage,
    quota: estimate.quota,
    indexedDB: estimate.usageDetails?.indexedDB,
  }
}

async function soak() {
  const { page, click, file, field, download, snapshot } = await session()
  const ticksPerHour = 3600 / 0.4
  const intervals = 3
  const samples = []
  let speed
  for (let pass = 0; pass <= intervals; pass++) {
    if (pass) {
      await click('rate/300')
      await page.waitForFunction(
        (t) => Number(document.querySelector('#clock').dataset.tick) >= t,
        samples[0].tick + (pass * ticksPerHour) / intervals,
        { timeout: 120000 },
      )
    }
    await click('pause')
    await click('tool/search')
    await page.locator('#query').fill('Market Street')
    await page.locator('#results [data-action^="focus/"]').first().click()
    if (speed) assert.equal(await field('speed').inputValue(), String(speed))
    if (pass) {
      for (const limit of [40, 55, 65, 45 + pass * 5]) {
        speed = limit
        await field('speed').fill(String(limit))
        await field('speed').press('Enter')
      }
      assert.ok(await page.locator(action('undo')).isEnabled())
    }
    await click('files')
    await snapshot()
    const sample = await page.evaluate(disk)
    assert.ok(sample.quota > sample.used)
    assert.equal(sample.count, pass + 1)
    assert.ok(sample.vehicles > 0)
    samples.push(sample)
    console.log('Linton', sample)
    await page.reload()
    await page.waitForSelector('#panel .values')
    assert.ok((await page.evaluate(tick)) >= sample.tick)
  }
  assert.ok(samples.at(-1).tick - samples[0].tick >= ticksPerHour)
  console.log(
    'Change in autosave JSON size (bytes)',
    samples.at(-1).jsonBytes - samples[0].jsonBytes,
  )
  const broken = { state: { version: 999 }, camera: { x: 1, y: 2, zoom: 3 } }
  await page.evaluate(disk, broken)
  await page.reload()
  await page.waitForSelector('#panel .values')
  assert.equal(await page.locator('#storage').innerText(), 'Recovery')
  await click('files')
  assert.match(await page.locator('dialog').innerText(), /previous autosave/i)
  assert.deepEqual(JSON.parse(await download('recovery')), broken)
  await snapshot()
  const copy = await page.evaluate(disk)
  assert.notEqual(copy.version, 999)
  assert.equal(copy.count, samples.at(-1).count + 1)
  await file('close')
  await page.close()
}

async function blocked() {
  const { page, click, file, field, download, snapshot } = await session(true)
  assert.equal(await page.locator('#storage').innerText(), 'Tab only')
  await click('city')
  await field('theme').selectOption('dark')
  assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark')
  await file('close')
  await click('files')
  assert.match(await page.locator('dialog').innerText(), /Export JSON before closing/i)
  await snapshot()
  assert.equal(await page.locator(saved).count(), 1)
  const data = await download('export')
  assert.equal(JSON.parse(data).state.city.name, 'Linton')
  await file('examples')
  await file('new/empty')
  const named = (name) =>
    page.waitForFunction(
      (expected) => document.querySelector('#name').textContent === expected,
      name,
    )
  await named('New town')
  await click('files')
  await page.locator('dialog [data-city]').filter({ hasText: 'Linton' }).click()
  await page.locator('dialog [data-save=restore]').click()
  await named('Linton')
  await click('files')
  await file('examples')
  await file('new/empty')
  await named('New town')
  await page
    .locator('#open')
    .setInputFiles({ name: 'restore.json', mimeType: 'application/json', buffer: data })
  await named('Linton')
  await page.close()
}

try {
  await blocked()
  await soak()
  assert.deepEqual(failures, [])
  console.log('Offline recovery checks passed')
} finally {
  await browser.close()
}
