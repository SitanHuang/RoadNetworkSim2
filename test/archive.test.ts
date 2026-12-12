import { corridor } from './fixture.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { linton } from '../src/city/linton.ts'
import { archive, unpack } from '../src/runtime/archive.ts'
import { CityStore } from '../src/ui/storage.ts'

test('a packed worker snapshot resumes the same simulation and keeps the display attachments', async () => {
  const game = new Game(linton(), 28800)
  for (let i = 0; i < 450; i++) game.step()
  const state = game.save()
  const underlay = { x: 200, y: -25, width: 400, opacity: 0.42, src: 'data:image/png;base64,AA==' }
  const camera = { x: 100, y: 65, zoom: 1.8 }
  const baseline = structuredClone(game.sim.history.samples)
  const archived = structuredClone(archive(state))
  const save = { state: { ...archived, baseline, underlay }, camera }
  const original = JSON.stringify({ ...state, underlay, baseline })
  for (let i = 0; i < 50; i++) game.step()
  const loaded = await unpack(save)
  assert.deepEqual(loaded.camera, camera)
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.state)), JSON.parse(original))
  const resumed = Game.load(loaded.state)
  for (let i = 0; i < 50; i++) resumed.step()
  assert.equal(JSON.stringify(resumed.sim.save()), JSON.stringify(game.sim.save()))
})

test('a packed save can be listed and restored without persistent storage', async () => {
  const game = new Game(linton(), 28800)
  const unavailable = async () => {
    throw new DOMException('unavailable', 'SecurityError')
  }
  const files = new CityStore({ read: unavailable, entries: unavailable, store: unavailable })
  files.onWarning(() => {})
  await files.store('auto', { state: archive(game.save()), camera: { x: 64, y: 87, zoom: 3 } })
  const [entry] = await files.entries()
  assert.equal(entry.name, 'Linton')
  assert.equal(entry.time, 28800)
  const loaded = await files.restoreAuto()
  assert.equal(loaded!.game.sim.time, 28800)
  assert.equal(loaded!.camera.zoom, 3)
})

test('road observations cover preparation and survive compressed and portable saves', async () => {
  const { prepare } = await import('../src/city/prepare.ts')
  const { recordedMinutes, exportRoadHistory } = await import('../src/city/road-history.ts')
  const game = prepare({ city: corridor(), scale: 1, minutes: 15 })
  assert.equal(recordedMinutes(game, 60), 15)
  const state = game.save()
  const large = { ...archive(state), roadHistory: exportRoadHistory(game) }
  const data = await unpack({ state: large, camera: { x: 1, y: 1, zoom: 1 } })
  for (const saved of [state, data.state]) {
    const resumed = Game.load(JSON.parse(JSON.stringify(saved)))
    assert.equal(recordedMinutes(resumed, 60), 15)
  }
})

test('new, replaced and cleared comparisons supersede worker state in both snapshot formats', async () => {
  const game = new Game(linton(), 28800)
  for (let i = 0; i < 450; i++) game.step()
  const worker = game.save()
  const camera = { x: 0, y: 0, zoom: 1 }
  for (const duration of [60, 15, 0]) {
    if (duration) game.pinBaseline(duration)
    else {
      game.baseline = undefined
      game.baselineTrips = undefined
    }
    for (const snapshot of [worker, archive(worker)]) {
      const state = { ...snapshot, baseline: game.baseline, baselineTrips: game.baselineTrips }
      const loaded = await unpack({ state, camera })
      assert.deepEqual(loaded.state.baselineTrips, game.baselineTrips)
      assert.deepEqual(loaded.state.baseline, game.baseline)
    }
    Object.assign(worker, { baseline: game.baseline, baselineTrips: game.baselineTrips })
    for (let i = 0; i < 150; i++) game.step()
  }
})
