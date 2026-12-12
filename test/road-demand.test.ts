import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { exportRoadHistory, recordRoadStats } from '../src/city/road-history.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { RoadDemand } from '../src/core/road-demand.ts'
import { roadDemand } from '../src/ui/roads/history.ts'
import { DemandHistory } from '../src/city/demand-history.ts'
import { corridor } from './fixture.ts'

const trip = { source: 8, destination: 9, purpose: 'Work', origin: 1, target: 4, start: 0 }

test('a driveway arrival and a through vehicle are counted once each when they leave the section', () => {
  const game = new Game(corridor(), 0)
  recordRoadStats(game)
  const { sim } = game
  sim.rng.state = 42
  sim.request({ ...trip, vehicle: 'car', exit: { edge: 5, x: 160 } })
  sim.request({ ...trip, vehicle: 'taxi' })
  sim.request({ ...trip, origin: 4, target: 1, source: 9, destination: 8, vehicle: 'truck' })
  while (sim.time < 49) sim.step(0)
  assert.ok(sim.traffic.get(5)!.exits > 0)
  const worker = Game.load(JSON.parse(JSON.stringify(game.save())))
  const frames = new FrameWriter(game)
  for (let m = 1; m <= 5; m++) {
    while (worker.sim.time < m * 60) worker.sim.step(0)
    applyFrame(game, structuredClone(frames.write(worker)))
    recordRoadStats(game)
    recordRoadStats(game)
  }
  const resumed = Game.load(
    JSON.parse(JSON.stringify({ ...worker.save(false), roadHistory: exportRoadHistory(game) })),
  )
  while (resumed.sim.time < 360) resumed.sim.step(0)
  recordRoadStats(resumed)
  for (const current of [game, resumed]) {
    const data = roadDemand(current, 5, 15)
    assert.equal(data.minutes, current === game ? 5 : 6)
    assert.equal(data.total, 2)
    assert.deepEqual(data.pairs, [{ source: 8, destination: 9, count: 2 }])
    assert.deepEqual(data.purposes, [['Work', 2]])
    assert.equal(roadDemand(current, 6, 15).total, 1)
    assert.equal(roadDemand(current, -5, 15, 'truck').total, 1)
    assert.equal(roadDemand(current, 5, 15, 'taxi').total, 1)
    assert.equal(roadDemand(current, 5, 15, 'truck').total, 0)
  }
  game.edit((c) => {
    c.roads[0].b = 3
  })
  assert.equal(roadDemand(game, 5, 15).minutes, 0)
  assert.equal(roadDemand(game, 5, 15).total, 0)
})

test('pair rankings retain direction and signed gateways, including large IDs, parked legs and repeated visits', () => {
  const exits = new RoadDemand()
  const log = new DemandHistory()
  exits.record(45, trip)
  exits.forget(45)
  exits.record(-50000, { ...trip, source: -90000, destination: 63000, parkRide: 4 })
  exits.record(-50000, { ...trip, source: -90000, destination: 63000, vehicle: 'truck' })
  exits.record(-50000, { ...trip, source: -90000, destination: 20, purpose: 'Event' })
  exits.record(-50000, { ...trip, source: 2, destination: 63000, purpose: 'School' })
  exits.record(-50000, { ...trip, busRun: 1 })
  exits.record(50000, { ...trip, source: 63000, destination: -90000 })
  exits.sample()
  log.record(30, exits.last)
  exits.sample()
  log.record(31, exits.last)
  const copy = new DemandHistory()
  copy.restore(JSON.parse(JSON.stringify(log.save())))
  for (const h of [copy, log]) {
    const r = h.report(-50000, 1)
    assert.equal(r.total, 4)
    assert.equal(r.minutes, 2)
    assert.deepEqual(r.pairs[0], { source: -90000, destination: 63000, count: 2 })
    assert.deepEqual(r.origins[0], [-90000, 3])
    assert.deepEqual(r.destinations[0], [63000, 3])
    assert.equal(h.report(-50000, 1, 'parking').total, 1)
    assert.equal(h.report(50000, 1).total, 1)
    assert.equal(h.report(45, 1).total, 0)
    assert.equal(h.report(-50000, 31).total, 0)
  }
})

test('rolling and memory limits remove whole minutes and preserve the coverage of quiet streets', () => {
  const exits = new RoadDemand()
  const log = new DemandHistory(100)
  for (let m = 1; m <= 5; m++) {
    for (let i = 0; i < 10; i++) exits.record(5, trip)
    exits.sample()
    log.record(m, exits.last)
  }
  assert.equal(log.report(5, 1).minutes, 1)
  assert.equal(log.report(5, 1).total, 10)
  exits.sample()
  log.record(1445, exits.last)
  assert.equal(log.report(5, 1).total, 0)
  assert.equal(log.report(5, 1).minutes, 1)
})

test('a legacy mid-minute load does not imply complete coverage of earlier exits', () => {
  const game = new Game(corridor(), 0)
  game.sim.request(trip)
  for (let i = 0; i < 120; i++) game.sim.step(0)
  const saved = JSON.parse(JSON.stringify(game.save()))
  delete saved.simulation.roadDemand
  const loaded = Game.load(saved)
  recordRoadStats(loaded)
  while (loaded.sim.time < 60) loaded.sim.step(0)
  recordRoadStats(loaded)
  assert.equal(roadDemand(loaded, 5, 15).minutes, 0)
  while (loaded.sim.time < 120) loaded.sim.step(0)
  recordRoadStats(loaded)
  assert.equal(roadDemand(loaded, 5, 15).minutes, 1)
})

test('restoring two collectors from one checkpoint keeps later trips independent', () => {
  const initial = new RoadDemand()
  initial.record(5, trip)
  const state = initial.save()
  const a = new RoadDemand(),
    b = new RoadDemand()
  a.restore(state, true)
  b.restore(state, true)
  a.record(5, { ...trip, purpose: 'Event' })
  a.sample()
  b.sample()
  assert.equal(b.last!.rows.length, 4)
  assert.equal(b.last!.kinds.length, 1)
})

test('a purpose filter uses the same exit records as the mode filter', () => {
  const exits = new RoadDemand()
  const log = new DemandHistory()
  exits.record(5, { ...trip, purpose: 'School', vehicle: 'taxi' })
  exits.record(5, { ...trip, vehicle: 'taxi', source: 10 })
  exits.record(5, { ...trip, purpose: 'School', source: 11 })
  exits.sample()
  log.record(14, exits.last)
  assert.equal(log.report(5, 1, 'all', 'School').total, 2)
  assert.deepEqual(log.report(5, 1, 'taxi', 'School').origins, [[8, 1]])
  assert.deepEqual(log.report(5, 1, 'taxi', 'Work').origins, [[10, 1]])
  assert.equal(log.report(5, 1, 'taxi').total, 2)
})
