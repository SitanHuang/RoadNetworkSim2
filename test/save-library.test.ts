import test from 'node:test'
import assert from 'node:assert/strict'
import { checkpointLimit, planSave, type Entry, type Revision } from '../src/ui/saves/catalog.ts'
import { compressSave, expandSave, describe } from '../src/runtime/save-file.ts'
import { archive } from '../src/runtime/archive.ts'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'

function library() {
  let entries: Entry[] = []
  let sequence = 0
  const put = (rev: Partial<Revision> = {}) => {
    const id = String(++sequence)
    const change = planSave(entries, {
      id,
      cityId: 'town',
      name: 'Newtown',
      when: sequence * 60_000,
      time: 100 + sequence,
      interval: 10,
      bytes: 50,
      ...rev,
    })
    entries = entries
      .filter((e) => !change.remove.includes(e.id) && !change.put.some((p) => p.id === e.id))
      .concat(change.put)
    return change.put[0]
  }
  return { put, rows: () => entries }
}

test('renames keep a city together and same-name imports have independent autosaves', () => {
  const { put, rows } = library()
  const a = put()
  const b = put({ cityId: 'another' })
  put({ previous: a.id, name: 'West' })
  assert.deepEqual(
    rows()
      .filter((e) => e.latest)
      .map((e) => e.name),
    ['Newtown', 'West'],
  )
  assert.ok(rows().includes(b))
})
test('a competing tab never replaces a newer revision with a stale one', () => {
  const { put, rows } = library()
  const first = put()
  const latest = put({ previous: first.id })
  const conflict = put({ previous: first.id })
  assert.notEqual(latest.cityId, conflict.cityId)
  assert.equal(rows().filter((e) => e.latest).length, 2)
})
test('timed saves rotate within the city and named revisions stay pinned', () => {
  const { put, rows } = library()
  let last = put({ label: 'Before bridge' })
  const start = last
  for (let i = 0; i < 105; i++) last = put({ previous: last.id })
  const timed = rows().filter((e) => e.timed)
  assert.equal(timed.length, checkpointLimit)
  assert.equal(timed.at(-1)!.when - start.when, 100 * 60_000)
  assert.equal(rows().find((e) => e.id === start.id)?.label, 'Before bridge')
  assert.equal(rows().filter((e) => e.latest).length, 1)
  assert.equal(rows().length, checkpointLimit + 2)
})
test('restoring protects the prior autosave even with checkpoints off', () => {
  const { put, rows } = library()
  const first = put({ label: 'Original', interval: 0 })
  const prior = put({ previous: first.id, interval: 0 })
  put({ previous: prior.id, restore: true, interval: 0 })
  assert.equal(rows().find((e) => e.id === prior.id)?.label, 'Before restore')
  assert.equal(rows().filter((e) => e.timed).length, 0)
})
test('the file payload preserves the map, live traffic, attachments and plan history', async () => {
  const game = new Game(corridor(), 30000)
  game.underlay = {
    x: 0,
    y: 1,
    height: 100,
    width: 200,
    opacity: 0.3,
    src: 'data:image/png;base64,AA==',
  }
  for (let i = 0; i < 500; i++) game.step()
  const state = game.save(),
    camera = { x: 10, y: 200, zoom: 2 }
  const history = [
    { time: game.sim.time, plan: 'test', number: 1, extent: { x: 0, y: 0, width: 20, height: 20 } },
  ]
  for (const snapshot of [state, archive(state)]) {
    const data = await compressSave({ state: snapshot, camera, history })
    const copy = await expandSave(data)
    assert.deepEqual(copy, JSON.parse(JSON.stringify({ state, camera, history })))
    assert.ok(data.size < JSON.stringify(copy).length)
    assert.equal(describe(copy.state.city).roads, game.city.roads.length)
    assert.equal(Game.load(copy.state).sim.tick, game.sim.tick)
  }
})

import { CityStore } from '../src/ui/storage.ts'

test('tab-only storage supports separate city histories, restore and deletion', async () => {
  const unavailable = async () => {
    throw new DOMException('Blocked', 'SecurityError')
  }
  const files = new CityStore({ read: unavailable, store: unavailable, entries: unavailable })
  const game = new Game(corridor())
  const data = await compressSave({ state: game.save(), camera: { x: 1, y: 2, zoom: 1 } })
  const rev = { name: game.city.name, cityId: 'a', time: 0, when: 1, id: 'one', interval: 10 }
  await files.restoreAuto()
  await files.commit(rev, data)
  await files.commit({ ...rev, id: 'two', previous: 'one', when: 2, label: 'Keep' }, data)
  await files.commit({ ...rev, id: 'three', when: 3, cityId: 'b' }, data)
  assert.deepEqual(
    (await files.entries()).map((e) => e.id),
    ['three', 'two'],
  )
  assert.equal((await files.restoreAuto())?.entry?.id, 'three')
  assert.equal((await files.read('two'))?.state.city.name, rev.name)
  await files.commit({ ...rev, id: 'four', when: 4, previous: 'two' }, data)
  await files.forget('two')
  assert.deepEqual(
    (await files.entries()).map((e) => e.id),
    ['four', 'three'],
  )
})

import { removeFamily } from '../src/ui/saves/catalog.ts'
import { SaveSession } from '../src/ui/saves/session.ts'

test('a city can only be removed if its latest save has not changed', () => {
  const { put, rows } = library()
  const a = put({ label: 'A' })
  const b = put({ previous: a.id })
  put({ cityId: 'elsewhere' })
  assert.deepEqual(removeFamily(rows(), 'town', a.id).remove, [])
  assert.deepEqual(removeFamily(rows(), 'town', b.id).remove.sort(), [a.id, b.id])
})

test('a timer and two overlapping quick saves commit in order for one city', async () => {
  const game = new Game(corridor())
  const files = new CityStore({
    read: async () => undefined,
    store: async () => {},
    entries: async () => [],
  })
  const session = new SaveSession(
    () => game,
    async () => ({ state: archive(game.save()), camera: { x: 0, y: 0, zoom: 1 } }),
    files,
  )
  const first = session.save()
  const second = session.save('  New terminal  ')
  const third = session.save('')
  const [a, b, c] = await Promise.all([first, second, third])
  assert.equal(a.cityId, c.cityId)
  assert.equal(session.head?.id, c.id)
  assert.equal(b.label, 'New terminal')
  assert.equal(c.label, 'Snapshot')
  assert.equal((await files.entries()).length, 2)
  session.activate()
  assert.notEqual(session.cityId, a.cityId)
  session.activate(c)
  assert.equal((await session.save()).cityId, a.cityId)
})

test('startup retries if a concurrent autosave has just replaced the selected revision', async () => {
  const game = new Game(corridor())
  let read = 0
  const files = new CityStore({
    entries: async () => [
      { id: read ? 'new' : 'old', cityId: 'a', name: 'Town', latest: true, when: 1, time: 0 },
    ],
    read: async (id) => {
      read++
      if (id === 'new') return { state: game.save(), camera: { x: 0, y: 0, zoom: 1 } }
    },
    store: async () => {},
  })
  assert.equal((await files.restoreAuto())?.entry?.id, 'new')
  const missing = new CityStore({
    entries: async () => [{ id: 'gone', name: 'Town', latest: true, when: 1, time: 0 }],
    read: async () => undefined,
    store: async () => {},
  })
  assert.equal(await missing.restoreAuto(), undefined)
  assert.match(missing.status.warning, /autosave/i)
})
