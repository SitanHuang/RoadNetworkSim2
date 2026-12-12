import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { exportRoadHistory, importRoadHistory, recordRoadStats } from '../src/city/road-history.ts'
import { historicalRoad, recordedMinutes, roadExits, series } from '../src/ui/roads/history.ts'
import { corridor } from './fixture.ts'

function sample(game: Game, minute: number) {
  const sim = game.sim
  sim.tick = minute * 150
  const n = minute % 19
  Object.assign(sim.traffic.get(6)!, { flow: n, count: n % 9, queue: n % 3, speed: n / 2 })
  Object.assign(sim.traffic.get(-6)!, { flow: 2, count: 0, queue: 0, speed: 0 })
  if (n) sim.roadMix.record(6, { vehicle: 'truck' })
  sim.roadMix.record(-6, { vehicle: 'taxi' })
  sim.roadMix.record(-6, { vehicle: 'bus', busRun: 2 })
  sim.roadMix.sample()
  recordRoadStats(game)
}

function restore(game: Game) {
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  importRoadHistory(restored, JSON.parse(JSON.stringify(exportRoadHistory(game))))
  recordRoadStats(restored)
  return restored
}

function compare(a: Game, b: Game) {
  for (const duration of [15, 30, 180, 360, 720, 1440]) {
    assert.equal(recordedMinutes(a, duration), recordedMinutes(b, duration))
    assert.deepEqual(
      historicalRoad(a, a.city.roads[1], duration),
      historicalRoad(b, b.city.roads[1], duration),
    )
    for (const id of [6, -6, 7]) {
      assert.deepEqual(roadExits(a, id, duration), roadExits(b, id, duration))
      assert.deepEqual(series(a, id, duration), series(b, id, duration))
    }
  }
}

test('a newly opened city or older save has no measurements until the next minute', () => {
  const game = new Game(corridor(), 10 * 60)
  importRoadHistory(game)
  recordRoadStats(game)
  assert.equal(exportRoadHistory(game), undefined)
  assert.equal(recordedMinutes(game, 1440), 0)
})

test('road measurements survive a JSON round trip with changing limits, quiet roads, gaps and rollover', () => {
  const game = new Game(corridor(), 7 * 60)
  recordRoadStats(game)
  for (let minute = 8; minute <= 1619; minute++) {
    if (minute % 23 === 0) continue
    if (minute === 201 || minute === 1543)
      game.edit((c) => {
        c.roads[1].speed += 15
      })
    sample(game, minute)
  }
  const restored = restore(game)
  compare(game, restored)
  for (const minute of [1620, 1621, 1666, 1810, 3150]) {
    sample(game, minute)
    sample(restored, minute)
    compare(game, restored)
  }
})

test('stale directions are discarded when a road is split between snapshot and restore', () => {
  const game = new Game(corridor(), 0)
  recordRoadStats(game)
  sample(game, 1)
  const archive = exportRoadHistory(game)
  game.edit((c) => {
    c.roads[1].a = 1
  })
  importRoadHistory(game, archive)
  assert.equal(roadExits(game, 6, 60).samples, 0)
  assert.equal(roadExits(game, -6, 60).samples, 0)
  assert.equal(roadExits(game, 7, 60).samples, 1)
  sample(game, 2)
  const restored = restore(game)
  compare(game, restored)
  assert.equal(roadExits(restored, 6, 1440).samples, 1)
})

test('a damaged road history fails explicitly and leaves the original history intact', () => {
  const game = new Game(corridor(), 0)
  recordRoadStats(game)
  sample(game, 1)
  const archive = exportRoadHistory(game)!
  assert.throws(
    () => importRoadHistory(game, { ...archive, data: archive.data.slice(0, -1) }),
    /road history/i,
  )
  assert.equal(roadExits(game, -6, 60).counts.taxi, 1)
})

test('quiet roads and skipped minutes share their record across directions', () => {
  const game = new Game(corridor(), 0)
  recordRoadStats(game)
  for (const minute of [2, 4, 5, 1423]) {
    game.sim.tick = minute * 150
    recordRoadStats(game)
  }
  const archive = exportRoadHistory(game)!
  assert.ok(archive.data.length < 2000)
  assert.equal(exportRoadHistory(game), archive)
  const copy = restore(game)
  assert.equal(recordedMinutes(copy, 1440), 4)
  assert.deepEqual(historicalRoad(copy, copy.city.roads[1], 1440), { count: 0, ratio: 0, flow: 0 })
  const previous = exportRoadHistory(copy)
  sample(copy, 1424)
  assert.notEqual(exportRoadHistory(copy), previous)
  assert.equal(recordedMinutes(copy, 1440), 5)
})

test('large encoded histories preserve directional counts across output chunks', () => {
  const game = new Game(corridor(), 0)
  recordRoadStats(game)
  const { sim } = game
  for (let minute = 1; minute <= 1440; minute++) {
    sim.tick = minute * 150
    for (const [id, link] of sim.traffic) {
      link.flow = (minute % 30) + 4
      for (const vehicle of ['truck', 'taxi', 'service', 'bus'] as const)
        sim.roadMix.record(id, { vehicle })
    }
    sim.roadMix.sample()
    recordRoadStats(game)
  }
  assert.ok(exportRoadHistory(game)!.data.length > 65536)
  const copy = restore(game)
  assert.equal(roadExits(copy, -6, 1440).counts.bus, 1440)
  assert.equal(roadExits(copy, 6, 1440).counts.car, 20880)
  compare(game, copy)
})

test('a snapshot retains completed vehicle classes separately from exits in the current minute', () => {
  const game = new Game(corridor(), 0)
  recordRoadStats(game)
  sample(game, 1)
  game.sim.roadMix.record(6, { vehicle: 'service' })
  const copy = restore(game)
  assert.equal(roadExits(copy, 6, 15).counts.service, 0)
  sample(copy, 2)
  const { counts } = roadExits(copy, 6, 15)
  assert.equal(counts.service, 1)
  assert.equal(counts.truck, 2)
  assert.equal(counts.car, 0)
})
