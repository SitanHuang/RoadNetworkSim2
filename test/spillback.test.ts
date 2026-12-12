import { entryBoundary } from '../src/core/routes.ts'
import { Spillback } from '../src/experiment/spillback.ts'
import { Game } from '../src/city/game.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { View } from '../src/ui/view.ts'
import { roadHint, roadColor } from '../src/ui/map/network.ts'
import { mapWindowButtons } from '../src/ui/map/guides.ts'
import { roadDetail } from '../src/ui/roads/inspection.ts'
import { queueReport } from '../src/ui/roads/queue-report.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { QueueHistory } from '../src/city/queue-history.ts'
import { Writer } from '../src/city/road-archive.ts'
import type { Car } from '../src/core/driving.ts'
import { Simulation } from '../src/core/simulation.ts'
import { packSamples } from '../src/core/road-samples.ts'
import { corridor } from './fixture.ts'

function scene() {
  const sim = new Simulation(corridor(), 0, 42)
  const samples = sim.roadSamples
  const from = sim.traffic.get(5)!
  function observe(changes: Partial<Car> = {}, tail: Partial<Car> = {}) {
    const car = {
      speed: 0,
      x: from.edge.length - from.edge.setback,
      hold: 'storage',
      path: [5, 6],
      blockedBy: 10,
      ...changes,
    } as Car
    const blocker = { id: 10, path: [6], speed: 0, ...tail } as Car
    samples.observe({ ...from, count: 1, queue: 1, lanes: [[car]] }, new Map([[10, blocker]]))
  }
  return { samples, observe }
}

test('a receiving queue blocks two upstream lanes in one reading and clears in the next', () => {
  const { samples, observe } = scene()
  observe()
  observe()
  samples.endSnapshot()
  samples.endSnapshot()
  samples.sample()
  const log = new QueueHistory()
  log.record(1, samples.lastSamples, samples.last)
  const downstream = log.report(6, 1, 1)
  assert.equal(downstream.spillback, 1)
  assert.equal(downstream.spillSamples, 2)
  assert.equal(downstream.blocked, 0)
  assert.equal(log.report(-6, 1, 1).spillback, 0)
  assert.equal(log.report(5, 1, 1).spillback, 0)
})

test('red, remote holds, obstructions and moving traffic do not imply spillback', () => {
  const { samples, observe } = scene()
  for (const change of [
    { hold: 'signal' } as const,
    { x: 50 },
    { blockedBy: undefined },
    { speed: 2 },
  ]) {
    observe(change)
    samples.endSnapshot()
  }
  observe({}, { speed: 4 })
  samples.endSnapshot()
  observe({}, { path: [7] })
  samples.endSnapshot()
  samples.sample()
  const log = new QueueHistory()
  log.record(1, 6, samples.last)
  assert.equal(log.report(6, 1, 1).spillback, 0)
  assert.equal(log.report(6, 1, 1).spillSamples, 6)
})

test('legacy queue minutes have no spillback readings and the rolling denominator includes subsequent quiet periods', () => {
  const writer = new Writer()
  for (const n of [1, 1, 6, 0, 0]) writer.put(n)
  const log = new QueueHistory()
  log.restore(writer.finish())
  assert.equal(log.report(-6, 1, 1).spillSamples, 0)
  const data = packSamples(
    new Map([
      [
        -6,
        {
          samples: 2,
          blocked: 1,
          queue: 1,
          count: 1,
          speed: 0,
          holds: [1, 0, 0, 0, 0, 0, 0, 0],
          greens: 1,
          missed: 1,
          spillback: 2,
        },
      ],
    ]),
  )
  log.record(2, 6, data)
  log.record(3, 6, new Int32Array(0))
  const copy = new QueueHistory()
  copy.restore(log.save())
  for (const history of [log, copy]) {
    for (let i = 0; i < 3; i++) {
      const row = history.report(-6, 1, 3)
      assert.equal(row.samples, 14)
      assert.equal(row.spillSamples, 8)
      assert.equal(row.spillback, 2)
      assert.equal(row.missed, 1)
      assert.equal(history.report(6, 1, 3).spillSamples, 12)
    }
    assert.equal(history.report(-6, 3, 3).spillback, 0)
    assert.equal(history.report(-6, 3, 3).spillSamples, 6)
  }
})

test('the spillback map, road inspector and city ranking agree on direction and coverage', () => {
  const layout = corridor()
  layout.nodes[2].control = 'stop'
  const game = new Game(layout, 0)
  recordRoadStats(game)
  const { sim } = game
  const view = new View()
  view.layer = 'speed'
  view.trafficMetric = 'spillback'
  view.mapMinutes = view.roadMinutes = 15
  const road = game.city.roads[1]
  assert.match(roadHint(game, road, view), /No spillback readings/)
  assert.doesNotMatch(mapWindowButtons(view), /map-window\/0"/)
  sim.tick = 150
  sim.roadSamples.lastSamples = sim.roadSamples.lastSpillSamples = 6
  sim.roadSamples.last = packSamples(
    new Map([
      [
        -6,
        {
          samples: 6,
          blocked: 2,
          queue: 2,
          count: 2,
          speed: 0,
          holds: [2, 0, 0, 0, 0, 0, 0, 0],
          spillback: 2,
        },
      ],
    ]),
  )
  recordRoadStats(game)
  const plain = new Game(corridor(), 0)
  recordRoadStats(plain)
  plain.sim.tick = sim.tick
  plain.sim.roadSamples.lastSamples = plain.sim.roadSamples.lastSpillSamples = 6
  plain.sim.roadSamples.last = sim.roadSamples.last
  recordRoadStats(plain)
  assert.match(roadHint(plain, road, view), /Queue across sections.*2 of 6/)
  assert.match(roadDetail(plain, road, view), /Across sections.*2 of 6/)
  assert.doesNotMatch(queueReport(plain, 15), /class="spill-report"/)
  for (const g of [game, Game.load(JSON.parse(JSON.stringify(game.save())))]) {
    assert.match(roadHint(g, road, view), /W → 2.*2 of 6.*33.3%/)
    assert.match(roadDetail(g, road, view), /Spillback.*2 of 6/)
    assert.match(queueReport(g, 15), /Spillback.*focus\/6.*2 of 6/s)
    assert.notEqual(roadColor(g, road, view), roadColor(g, g.city.roads[0], view))
  }
})

test('a legacy mid-minute save retains speed coverage but starts spillback at the next reading', () => {
  const { samples, observe } = scene()
  samples.restore({ samples: 4, rows: [] })
  observe()
  samples.endSnapshot()
  samples.restore(samples.save())
  samples.endSnapshot()
  samples.sample()
  const log = new QueueHistory()
  log.record(1, samples.lastSamples, samples.last, samples.lastSpillSamples)
  const row = log.report(6, 1, 1)
  assert.equal(row.samples, 6)
  assert.equal(row.spillSamples, 2)
  assert.equal(row.spillback, 1)
  assert.equal(log.report(7, 1, 1).spillSamples, 2)
})

test('splitting a street does not displace measured changes between matched directions', () => {
  const before = new Simulation(corridor())
  const city = corridor()
  city.roads[0].b = 3
  city.roads[0].points = [city.nodes[0], city.nodes[2]]
  const after = new Simulation(city)
  const log = new Spillback()
  log.record('before', 5, 20)
  log.record('after', 5, 15)
  log.record('before', 6, 3)
  log.record('after', 6, 2)
  const { rows } = log.report(before.graph, after.graph)
  assert.equal(rows[0].boundaryBefore, 'section')
  assert.equal(rows[0].boundaryAfter, 'junction')
  assert.deepEqual(
    rows.map((x) => [x.id, x.before, x.after]),
    [
      [6, 3, 2],
      [5, 20, undefined],
      [5, undefined, 15],
    ],
  )
})

test('a queue crossing a free section boundary is distinguished from a lane change or cross street', () => {
  const city = corridor()
  function entry() {
    const graph = new Simulation(city).graph
    return entryBoundary(graph, graph.edges.get(6)!)
  }
  assert.equal(entry(), 'section')
  city.roads[0].lanes = 2
  assert.equal(entry(), 'lanes')
  city.roads[0].lanes = 1
  city.nodes[1].control = 'signal'
  assert.equal(entry(), 'junction')
  city.nodes[1].control = 'free'
  city.roads.push({ ...city.roads[0], id: 10, oneWay: true, a: 2, b: 4 })
  assert.equal(entry(), 'junction')
})
