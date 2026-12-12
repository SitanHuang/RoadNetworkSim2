import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { emptyCity } from '../src/core/model.ts'
import { CityStore } from '../src/ui/storage.ts'
import type { Entry, Save } from '../src/ui/storage.ts'
import { Preferences } from '../src/ui/preferences.ts'

function sample(name = 'Mill') {
  const game = new Game(emptyCity(name), 31200)
  return { state: game.save(), camera: { x: -132, y: 9, zoom: 0.7 } }
}

function repository() {
  const saves = new Map<string, Save>()
  return {
    saves,
    async read(id: string) {
      return structuredClone(saves.get(id))
    },
    async entries() {
      const rows: Entry[] = []
      for (const [id, save] of saves)
        rows.push({ id, when: 1, name: save.state.city.name, time: 31200 })
      return rows
    },
    async store(id: string, save?: Save) {
      if (save) saves.set(id, structuredClone(save))
      else saves.delete(id)
    },
  }
}

test('a normal browser save restores the game clock, camera and metadata', async () => {
  const disk = repository(),
    storage = new CityStore(disk)
  const save = sample()
  await storage.store('auto', save)
  const loaded = await storage.restoreAuto()
  assert.equal(loaded!.game.sim.time, 31200)
  assert.deepEqual(loaded!.camera, save.camera)
  assert.equal((await storage.entries())[0].name, 'Mill')
  assert.equal(storage.status.warning, '')
})

test('an unreadable autosave is kept intact while later autosaves stay in the tab', async () => {
  const disk = repository(),
    storage = new CityStore(disk)
  const bad = sample('Unrecognised')
  bad.state.version = 400
  await disk.store('auto', bad)
  const notices: string[] = []
  storage.onWarning((message) => notices.push(message))
  assert.equal(await storage.restoreAuto(), undefined)
  assert.equal(storage.status.recovery, true)
  assert.match(notices[0], /autosave/i)
  assert.equal(storage.recoveryJSON(), JSON.stringify(bad))
  assert.deepEqual(await storage.entries(), [])
  const fresh = sample('Fresh')
  await storage.store('auto', fresh)
  await storage.store('my-copy', fresh)
  assert.equal(disk.saves.get('auto')!.state.version, 400)
  assert.equal(disk.saves.get('my-copy')!.state.city.name, 'Fresh')
  assert.equal((await storage.read('auto'))!.state.city.name, 'Fresh')
  assert.ok((await storage.entries()).find((e) => e.id === 'auto')!.temporary)
  await storage.store('auto')
  assert.equal(disk.saves.get('auto')!.state.version, 400)
})

test('when storage is blocked, named snapshots, switching and deleting work in memory', async () => {
  const unavailable = async () => {
    throw new DOMException('Unavailable', 'SecurityError')
  }
  const storage = new CityStore({ read: unavailable, store: unavailable, entries: unavailable })
  const notices: string[] = []
  storage.onWarning((message) => notices.push(message))
  assert.equal(await storage.restoreAuto(), undefined)
  const save = sample()
  await storage.store('first', save)
  save.state.city.name = 'Modified'
  await storage.store('auto', save)
  const entries = await storage.entries()
  assert.equal(entries.length, 2)
  assert.ok(entries.every((e) => e.temporary))
  assert.equal((await storage.read('first'))!.state.city.name, 'Mill')
  const loaded = await storage.read('first')
  loaded!.camera.x = 0
  assert.equal((await storage.read('first'))!.camera.x, -132)
  await storage.store('first')
  assert.equal((await storage.entries()).length, 1)
  await assert.rejects(storage.read('first'), /available/)
  assert.equal(notices.length, 1)
  assert.match(notices[0], /export json/i)
  assert.equal(storage.status.temporary, true)
})

test('quota exhaustion keeps existing snapshots readable without duplicating the auto entry', async () => {
  const disk = repository()
  await disk.store('first', sample('First'))
  await disk.store('auto', sample('Yesterday'))
  disk.store = async () => {
    throw new DOMException('Too large', 'QuotaExceededError')
  }
  const storage = new CityStore(disk)
  await storage.store('auto', sample('Today'))
  assert.match(storage.status.warning, /full/i)
  assert.equal((await storage.read('first'))!.state.city.name, 'First')
  assert.equal((await storage.read('auto'))!.state.city.name, 'Today')
  assert.equal(disk.saves.get('auto')!.state.city.name, 'Yesterday')
  assert.equal((await storage.entries()).length, 2)
})

test('settings still change if access to localStorage itself throws', () => {
  const errors: unknown[] = []
  const settings = new Preferences(
    () => {
      throw new DOMException('Denied', 'SecurityError')
    },
    (e) => errors.push(e),
  )
  assert.equal(settings.getItem('theme'), null)
  settings.setItem('theme', 'dark')
  assert.equal(settings.getItem('theme'), 'dark')
  assert.equal(errors.length, 1)
})
