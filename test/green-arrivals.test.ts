import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { history, recordRoadStats } from '../src/city/road-history.ts'
import { QueueHistory } from '../src/city/queue-history.ts'
import { RoadSamples } from '../src/core/road-samples.ts'
import { corridor } from './fixture.ts'

function approach(start: number, short = false) {
  const city = corridor()
  if (short) city.nodes[2].x = 480
  Object.assign(city.nodes[short ? 2 : 1], {
    control: 'signal',
    cycle: 60,
    split: 0.5,
    priority: short ? 6 : 5,
  })
  const game = new Game(city, start)
  recordRoadStats(game)
  const { sim } = game
  sim.request({ source: 8, destination: 9, purpose: 'Work', origin: 1, target: 4, start })
  sim.step(0)
  const car = [...sim.cars.values()][0]
  car.x = short ? 399 : 277
  car.speed = 10
  return game
}

test('arrivals are projected to the stop line and counted in the detection minute', () => {
  for (const [start, green] of [
    [54, 1],
    [18, 0],
  ]) {
    const game = approach(start)
    while (game.sim.time < 60) game.sim.step(0)
    recordRoadStats(game)
    for (const copy of [game, Game.load(structuredClone(game.save()))]) {
      const row = history(copy).constraints.report(5, 1, 1)
      assert.equal(row.arrivals, 1)
      assert.equal(row.onGreen, green)
      assert.ok(Math.abs(row.expectedGreen - 0.45) < 0.002)
    }
  }
})

test('a short approach counts a crossing in the step that entered the link only once', () => {
  const { sim } = approach(54, true)
  sim.step(0)
  const saved = sim.roadSamples.save()
  assert.equal(saved.rows.find(([id]) => id === 6)?.[1].arrivals, 1)
  sim.roadSamples.restore(saved)
  while (sim.time < 59) sim.step(0)
  const row = sim.roadSamples.save().rows.find(([id]) => id === 6)![1]
  assert.equal(row.arrivals, 1)
  assert.equal(row.onGreen, 1)
})

test('driveway destinations, entries past the detector and demand-responsive signals are omitted', () => {
  for (const omit of ['driveway', 'late', 'actuated']) {
    const { sim } = approach(54)
    const car = [...sim.cars.values()][0]
    if (omit === 'driveway') car.path = [5]
    if (omit === 'late') car.x = 279
    if (omit === 'actuated') sim.graph.edges.get(5)!.to.actuated = { main: 40, cross: 40 }
    sim.step(0)
    assert.equal(sim.roadSamples.save().rows.length, 0)
  }
})

test('the rolling window keeps arrival-only minutes and weights each green share by traffic', () => {
  const samples = new RoadSamples()
  const log = new QueueHistory()
  for (let minute = 1; minute <= 3; minute++) {
    for (let i = 0; i < minute; i++) samples.arrival(-5, i === 0, minute / 4)
    if (minute === 3) samples.greenEnd(-5, true)
    samples.endSnapshot()
    samples.sample()
    log.record(minute, 1, samples.last)
  }
  const copy = new QueueHistory()
  copy.restore(log.save())
  for (const history of [log, copy]) {
    for (const first of [1, 1, 2, 2, 3, 3]) {
      const report = history.report(-5, first, 3)
      assert.equal(report.onGreen, 4 - first)
      assert.equal(report.arrivals, first === 1 ? 6 : first === 2 ? 5 : 3)
      assert.ok(
        Math.abs(report.expectedGreen - (first === 1 ? 3.5 : first === 2 ? 3.25 : 2.25)) < 0.012,
      )
      assert.equal(report.missed, 1)
      assert.equal(report.queue, 0)
    }
  }
})

test('projection times span minute boundaries without changing the number of holds or misses', () => {
  const samples = new RoadSamples()
  const log = new QueueHistory()
  const expected: number[] = []
  for (const minute of [20, 21]) {
    for (let i = 0; i < 47; i++) {
      const t = (minute - 1) * 60 + 11.4 + i * 1.2
      samples.arrival(-5, i < 18, 0.55, t - (minute - 1) * 60)
      expected.push(t)
    }
    samples.arrival(6, false, 0.4, 75)
    samples.greenEnd(-5, true)
    samples.endSnapshot()
    const pending = samples.save()
    const row = pending.rows[0][1]
    row.holds[0] = 2
    row.queue = 2
    row.blocked = 1
    row.spillback = 1
    samples.restore(pending)
    samples.sample()
    log.record(minute, 1, samples.last)
  }
  const restored = new QueueHistory()
  restored.restore(log.save())
  for (const history of [log, restored]) {
    const row = history.report(-5, 20, 21)
    assert.equal(row.missed, 2)
    assert.equal(row.spillback, 2)
    assert.equal(row.queue, 4)
    assert.equal(row.arrivals, 94)
    assert.equal(row.onGreen, 36)
    assert.ok(Math.abs(row.expectedGreen - 51.7) < 1e-8)
    const times = history.arrivalTimes(-5, 20, 21)
    assert.equal(times.length, expected.length)
    times.forEach((t, i) => assert.ok(Math.abs(t - expected[i]) < 1e-8))
    assert.deepEqual(history.arrivalTimes(6, 21, 21), [1275])
  }
})
