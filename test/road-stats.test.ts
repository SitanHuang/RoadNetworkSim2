import { demandAction } from '../src/ui/roads/demand.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import type { Car } from '../src/core/driving.ts'
import { examine, movements, trips } from '../src/ui/roads/analysis.ts'
import { recordRoadStats, series } from '../src/ui/roads/history.ts'
import { roadDetail, setRoadStats } from '../src/ui/roads/inspection.ts'
import { View } from '../src/ui/view.ts'
import { corridor } from './fixture.ts'

function scene() {
  const city = corridor()
  const road = city.roads[1]
  road.lanes = 2
  city.roads[2].name = 'Station <&>'
  city.zones[0].name = '<Hill>'
  const game = new Game(city, 7 * 3600)
  const v = new View()
  v.selection = { type: 'road', id: road.id }
  const { sim } = game
  // The display receives car positions without the worker's lane arrays.
  function append(id: number, x: number, data: Partial<Car>) {
    sim.cars.set(id, {
      id,
      x,
      path: [6, 7],
      approach: 5,
      lane: 0,
      speed: 0,
      standstill: 2,
      source: 8,
      destination: 9,
      purpose: 'Work',
      ...data,
    } as Car)
  }
  append(1, 250, { hold: 'leader', standstill: 14 })
  append(2, 380, { hold: 'storage', speed: 1 })
  append(3, 390, { speed: 8, standstill: 0, source: -1 })
  append(4, 70, { speed: 4, standstill: 0, lane: 1, path: [6], purpose: 'School' })
  append(5, 390, { speed: 10, path: [-6, -5], standstill: 0 })
  append(6, 50, { path: [7], hold: 'signal' })
  const t = sim.traffic.get(6)!
  t.flow = 12
  t.queue = 99
  return { game, road, v }
}

test('lane counts use live vehicles and the first stopped vehicle in each lane', () => {
  const { game, road } = scene()
  const [east, west] = examine(game.sim, road)
  assert.equal(east.count, 4)
  assert.equal(east.queued, 2)
  assert.ok(Math.abs(east.kmh - 11.7) < 1e-8)
  assert.equal(east.lanes[0].firstStop?.id, 2)
  assert.equal(east.longest?.id, 1)
  assert.equal(east.exits, 12)
  assert.equal(west.count, 1)
  assert.equal(west.queued, 0)
  assert.equal(west.kmh, 36)
})

test('a final driveway, an external origin and a scheduled bus stay distinct', () => {
  const { game, road } = scene()
  Object.assign(game.sim.cars.get(1)!, { busRun: 9, purpose: 'B1', vehicle: 'bus' })
  const [east] = examine(game.sim, road)
  assert.deepEqual(
    movements(east).map((m) => [m.key, m.count, m.queued]),
    [
      [7, 3, 2],
      [undefined, 1, 0],
    ],
  )
  assert.deepEqual(
    trips(east, 'source').map((r) => [r.key, r.count]),
    [
      [8, 2],
      [-1, 1],
    ],
  )
  assert.deepEqual(
    trips(east, 'purpose').map((r) => [r.key, r.count]),
    [
      ['Work', 2],
      ['School', 1],
    ],
  )
})

test('the road panel links queue heads, exits, junctions and trip origins', () => {
  const { game, road, v } = scene()
  const main = roadDetail(game, road, v)
  assert.match(main, /Exit full/)
  assert.match(main, /2 of 2 queued/)
  assert.match(main, /Station &lt;&amp;&gt;/)
  assert.match(main, /data-action="vehicle\/2"/)
  assert.match(main, /data-action="node-id\/3"/)
  setRoadStats(v, 'turns')
  const turns = roadDetail(game, road, v)
  assert.match(turns, /data-action="focus\/7"/)
  assert.match(turns, /Station &lt;&amp;&gt;/)
  setRoadStats(v, 'demand')
  const demand = roadDetail(game, road, v)
  assert.match(demand, /data-action="zone-id\/8"/)
  assert.match(demand, /data-action="node-id\/1"/)
  assert.match(demand, /&lt;Hill&gt;/)
  setRoadStats(v, 'history')
  assert.match(roadDetail(game, road, v), /minute/)
})

test('a one-minute reading keeps stopped and empty directions separate', () => {
  const { game, road, v } = scene()
  recordRoadStats(game)
  game.sim.tick += 150
  Object.assign(game.sim.traffic.get(6)!, { count: 1, queue: 1, speed: 0 })
  recordRoadStats(game)
  assert.equal(series(game, 6)[0]?.kmh, 0)
  assert.equal(series(game, -6)[0]?.kmh, undefined)
  setRoadStats(v, 'history')
  const html = roadDetail(game, road, v)
  assert.match(html, /1 min samples/)
  assert.match(html, /07:01/)
  assert.doesNotMatch(html, /NaN|Infinity/)
})

test('one-way and closed roads have no counterflow measurements', () => {
  const city = corridor()
  city.roads[0].oneWay = true
  city.roads[1].closed = true
  const game = new Game(city)
  assert.equal(examine(game.sim, city.roads[0]).length, 1)
  assert.equal(examine(game.sim, city.roads[1]).length, 0)
  assert.match(roadDetail(game, city.roads[1], new View()), /Closed/)
})

test('minute readings ignore repeated frames, preserve gaps and expire after half an hour', () => {
  const { game } = scene()
  const { sim } = game
  const link = sim.traffic.get(6)!
  const tick = sim.tick
  const minute = (n: number, flow: number) => {
    sim.tick = tick + 150 * n
    link.flow = flow
    recordRoadStats(game)
  }
  minute(0, 99)
  assert.equal(series(game, 6).length, 0)
  Object.assign(link, { count: 2, queue: 1, speed: 4 })
  minute(1, 11)
  minute(1, 22)
  minute(3, 33)
  const data = series(game, 6)
  assert.deepEqual(
    data.map((s) => s?.exits),
    [11, undefined, 33],
  )
  assert.equal(data[0]!.kmh, 14.4)
  assert.equal(data[0]!.queue, 1)
  assert.equal(series(game, -6)[0]!.kmh, undefined)
  minute(31, 42)
  assert.equal(series(game, 6).length, 30)
  assert.ok(!series(game, 6).some((s) => s?.exits === 11))
})

test('a road keeps its history across index changes but a split starts a new series', () => {
  const { game } = scene()
  recordRoadStats(game)
  game.sim.tick += 150
  recordRoadStats(game)
  game.sim.cars.clear()
  game.edit((c) => {
    c.roads.shift()
  })
  assert.equal(series(game, 6)[0]?.exits, 12)
  game.edit((c) => {
    c.roads[0].a = 1
  })
  assert.ok(series(game, 6).every((s) => !s))
})

test('the demand panel ranks recorded pairs on an empty road and can fit both ends', () => {
  const trip = { source: 8, destination: 9, purpose: 'Work', origin: 1, target: 4, start: 0 }
  const game = new Game(corridor(), 0)
  game.city.zones[0].name = 'West <Park>'
  const v = new View()
  v.width = 900
  v.height = 500
  v.selection = { type: 'road', id: 5 }
  recordRoadStats(game)
  game.sim.roadDemand.record(5, trip)
  game.sim.roadDemand.record(5, { ...trip, vehicle: 'taxi', source: -2 })
  game.sim.roadDemand.sample()
  game.sim.tick = 150
  recordRoadStats(game)
  setRoadStats(v, 'demand')
  const html = () => roadDetail(game, game.city.roads[0], v)
  assert.match(html(), /West &lt;Park&gt;/)
  assert.match(html(), /2 exits/)
  assert.match(html(), /1 min recorded/)
  assert.match(html(), /data-action="od-pair\/5\/8\/9"/)
  assert.match(html(), /data-action="node-id\/2"/)
  demandAction(game, v, 'od-mode', 'taxi')
  assert.match(html(), /1 exit\b/)
  assert.doesNotMatch(html(), /West &lt;Park&gt;/)
  demandAction(game, v, 'od-mode', 'all')
  demandAction(game, v, 'od-pair', '5', '8', '9')
  assert.ok(v.screen({ x: 1200, y: 0 }).x < v.width)
  assert.ok(v.screen({ x: 0, y: 0 }).x > 0)
  assert.match(html(), /Back to road/)
  demandAction(game, v, 'od-back', '')
  assert.equal(v.zoom, 1)
  assert.doesNotMatch(html(), /Back to road/)
  demandAction(game, v, 'od-view', 'ends')
  assert.match(html(), /<th>From<\/th><th>Exits<\/th>/)
})
