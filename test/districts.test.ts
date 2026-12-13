import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { growthBalance } from '../src/city/development.ts'
import type { City, Point } from '../src/core/model.ts'
import {
  addDistrict,
  centroid,
  districtAt,
  districtOf,
  validateDistrict,
} from '../src/districts/model.ts'
import { districtReport } from '../src/districts/report.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { service } from '../src/transit/model.ts'
import type { BoardingHistory } from '../src/transit/boarding.ts'
import { corridor } from './fixture.ts'

function rectangle(left: number, right: number, top = -100, bottom = 100) {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ]
}

test('district boundaries can share corners and edges in either direction', () => {
  const city = corridor()
  const west = addDistrict(city, rectangle(-100, 0), '  West  ')
  const east = addDistrict(city, rectangle(0, 100).reverse(), 'East')
  addDistrict(city, rectangle(100, 200, 100, 150))
  addDistrict(city, rectangle(20, 60, 100, 130))
  assert.equal(west.name, 'West')
  assert.equal(districtOf(city, city.zones[0]), west)
  assert.equal(districtAt(city, { x: 10, y: 50 }), east)
  assert.equal(districtAt(city, { x: 100, y: 50 }), east)
  assert.equal(districtAt(city, { x: 15, y: 101 }), undefined)
  assert.equal(validateDistrict(city, rectangle(0, 100), east.id), undefined)
  city.districts!.reverse()
  assert.equal(districtOf(city, city.zones[0]), west)
})

test('a zone belongs to the district containing its area centroid, independent of vertex spacing', () => {
  const city = corridor()
  const district = addDistrict(city, rectangle(45, 55))
  const polygon = rectangle(0, 100)
  polygon.push({ x: 0, y: 40 }, { x: 0, y: 20 }, { x: 0, y: 10 })
  assert.deepEqual(centroid(polygon), { x: 50, y: 0 })
  assert.deepEqual(centroid(polygon.reverse()), { x: 50, y: 0 })
  city.zones[0].polygon = polygon
  assert.equal(districtOf(city, city.zones[0]), district)
})

test('invalid rings and overlapping interiors are rejected before modifying the layout', () => {
  const city = corridor()
  const box = rectangle(0, 100, 0, 100)
  addDistrict(city, box)
  const next = city.next
  for (const polygon of [
    box.slice(0, 2),
    [box[0], box[2], box[1], box[3]],
    [...box, box[0]],
    [box[0], box[1], { x: 10, y: 0 }, box[3]],
    box,
    [...box].reverse(),
    rectangle(-40, 40, 0, 100),
    rectangle(10, 90, 10, 90),
    rectangle(-10, 110, -10, 110),
    rectangle(-10, 110, 40, 60),
    [
      { x: 0, y: 50 },
      { x: 50, y: 0 },
      { x: 100, y: 50 },
      { x: 50, y: 100 },
    ],
  ]) {
    assert.ok(validateDistrict(city, polygon))
    assert.throws(() => addDistrict(city, polygon))
  }
  assert.equal(city.next, next)
  assert.equal(city.districts!.length, 1)
})

test('a concave boundary leaves room for a second district inside the notch', () => {
  const city = corridor()
  const outer: Point[] = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 60, y: 100 },
    { x: 60, y: 10 },
    { x: 40, y: 10 },
    { x: 40, y: 100 },
    { x: 0, y: 100 },
  ]
  addDistrict(city, outer)
  assert.equal(validateDistrict(city, rectangle(40, 60, 10, 100)), undefined)
  assert.ok(validateDistrict(city, rectangle(40, 60, 9, 100)))
})

function withDistricts() {
  const city = corridor()
  city.zones.push({
    ...city.zones[1],
    id: city.next++,
    polygon: rectangle(30, 40),
    occupied: 700,
    capacity: 900,
  })
  city.zones.push({
    ...city.zones[1],
    id: city.next++,
    use: 'school',
    polygon: rectangle(60, 70),
    occupied: 300,
    capacity: 500,
  })
  addDistrict(city, rectangle(-100, 100), 'Centre')
  addDistrict(city, rectangle(100, 1300), 'East')
  return city
}

function report(game: Game, minutes = 1440, index = 0) {
  return districtReport(game, game.city.districts![index], minutes)
}

test('population and jobs agree with growth while all land uses retain capacity', () => {
  const city = withDistricts()
  const game = new Game(city, 0)
  const centre = report(game)
  const east = report(game, 1440, 1)
  assert.equal(centre.area, 40000)
  assert.equal(centre.residents, 5000)
  assert.equal(centre.jobs, 700)
  assert.deepEqual(centre.byUse.school, { count: 1, occupied: 300, capacity: 500 })
  assert.deepEqual(centre.byUse.retail, { count: 0, occupied: 0, capacity: 0 })
  assert.equal(centre.residents + east.residents, growthBalance(city).residents)
  assert.equal(centre.jobs + east.jobs, growthBalance(city).jobs)
  assert.equal(centre.transitShare, undefined)
})

test('journeys count once per named district, preserving the separate zone and city totals', () => {
  const game = new Game(withDistricts(), 0)
  const history = game.sim.districtTrips
  history.record({ source: 8, destination: 10 }, 'metro')
  history.record({ source: 8, destination: 8 }, 'walk')
  history.record({ source: 9, destination: 8 }, 'scheduledBus')
  history.record({ source: 8, destination: -1 }, 'taxi')
  history.record({ source: -1, destination: 11 }, 'truck')
  history.record({ source: 10, destination: 9 }, 'mixed')
  history.record({ source: -1, destination: -2 }, 'car')
  history.record({ source: 8, destination: 9, purpose: 'Regional' }, 'car')
  assert.equal(report(game).total, 0)
  history.sample(60)
  const r = report(game)
  assert.equal(r.internal.metro, 1)
  assert.equal(r.internal.walk, 1)
  assert.equal(r.inbound.scheduledBus, 1)
  assert.equal(r.inbound.truck, 1)
  assert.equal(r.outbound.mixed, 1)
  assert.equal(r.outbound.taxi, 1)
  assert.equal(r.total, 6)
  assert.equal(r.transit, 3)
  assert.equal(r.transitShare, 0.5)
  assert.equal(report(game, 1440, 1).total, 2)
  assert.equal(history.totals(8, 60).outbound.metro, 1)
  assert.equal(history.citywide(60, 1).totals.car, 1)
  history.sample(960)
  assert.equal(report(game, 15).total, 0)
  assert.equal(report(game, 60).total, 6)
  history.sample(86460)
  assert.equal(report(game).total, 0)
})

test('the recording window starts at creation and an edit changes membership for future arrivals', () => {
  const game = new Game(corridor(), 0)
  const history = game.sim.districtTrips
  const arrival = { source: 8, destination: 9 }
  history.record(arrival, 'car')
  history.sample(60)
  game.sim.tick = 225
  game.edit((city) => addDistrict(city, rectangle(-100, 100)))
  history.record(arrival, 'taxi')
  history.sample(120)
  game.sim.tick = 300
  game.edit((city) => (city.districts![0].polygon = rectangle(-100, 1300)))
  history.record(arrival, 'walk')
  history.sample(180)
  const r = report(game)
  assert.equal(r.since, 90)
  assert.equal(r.until, 180)
  assert.equal(r.outbound.car, 0)
  assert.equal(r.outbound.taxi, 1)
  assert.equal(r.internal.walk, 1)
  assert.equal(r.total, 2)
})

test('pending arrivals survive a save and the display gets each closed minute once', () => {
  const game = new Game(withDistricts(), 0)
  game.sim.districtTrips.record({ source: 8, destination: 10 }, 'rail')
  game.sim.tick = 45
  const state = JSON.stringify(game.save())
  const worker = Game.load(JSON.parse(state))
  const display = Game.load(JSON.parse(state))
  const writer = new FrameWriter(worker)
  for (let minute = 1; minute <= 2; minute++) {
    worker.sim.districtTrips.record({ source: 9, destination: 8 }, 'car')
    worker.sim.tick = minute * 150
    worker.sim.districtTrips.sample(worker.sim.time)
    applyFrame(display, structuredClone(writer.write(worker)))
    assert.equal(report(display).internal.rail, 1)
    assert.equal(report(display).inbound.car, minute)
    assert.deepEqual(report(display), report(worker))
  }
})

test('undo restores earlier journeys and boardings without counting the time a district was absent', () => {
  const city = withDistricts()
  const { stops, line } = stations(city)
  const [centre, east] = city.districts!
  const game = new Game(city, 0)
  const trips = game.sim.districtTrips
  const request = { source: 8, destination: 9 }
  const batch: BoardingHistory = {
    since: 0,
    total: 1,
    batches: [[10, line.id, stops[0].id, 8, 9, stops[1].id, 0, 0]],
  }
  trips.record(request, 'car')
  trips.boardings(batch, 0)
  trips.sample(60)
  game.sim.tick = 150
  game.edit((layout) => layout.districts!.shift())
  assert.equal(trips.districts(60).has(centre.id), false)
  assert.deepEqual(trips.frame(0).districtStarts, [[east.id, 0]])
  game.undo()
  assert.equal(report(game).outbound.car, 1)
  assert.equal(report(game).boardings, 1)
  trips.record(request, 'metro')
  game.sim.tick = 225
  game.undo(true)
  trips.record(request, 'taxi')
  trips.boardings(batch, 0)
  trips.sample(120)
  game.sim.tick = 300
  assert.equal(trips.districtFor(8), undefined)
  assert.deepEqual([...trips.districts(60).keys()], [east.id])
  assert.equal(report(game).inbound.taxi, 1)
  game.undo()
  trips.record(request, 'walk')
  trips.sample(180)
  const restored = report(game)
  assert.equal(restored.since, 0)
  assert.equal(restored.total, 3)
  assert.equal(restored.boardings, 1)
  assert.equal(restored.outbound.car, 1)
  assert.equal(restored.outbound.metro, 1)
  assert.equal(restored.outbound.taxi, 0)
  assert.equal(restored.outbound.walk, 1)
  assert.equal(report(game, 1).total, 1)
  assert.equal(report(game, 60, 1).total, 4)
})

test('a new district in the same location has separate history and deleted records expire after a day', () => {
  const game = new Game(withDistricts(), 0)
  const trips = game.sim.districtTrips
  const request = { source: 8, destination: 10 }
  trips.record(request, 'rail')
  trips.sample(60)
  game.sim.tick = 150
  game.edit((city) => city.districts!.shift())
  game.edit((city) => addDistrict(city, rectangle(-100, 100), 'Centre'))
  trips.record(request, 'car')
  trips.sample(120)
  assert.equal(report(game, 60, 1).internal.rail, 0)
  assert.equal(report(game, 60, 1).internal.car, 1)
  game.sim.tick = 300
  game.undo()
  trips.sample(86460)
  game.sim.tick = 86460 / 0.4
  game.undo()
  assert.equal(report(game).total, 0)
  assert.equal(report(game).since, 86460)
})

test('the displayed window survives a worker frame between deletion and undo', () => {
  const worker = new Game(withDistricts(), 0)
  const display = Game.load(structuredClone(worker.save()))
  const id = worker.city.districts![0].id
  const trips = worker.sim.districtTrips
  const request = { source: 8, destination: 10 }
  function sample(minute: number) {
    const writer = FrameWriter.afterEdit(display.sim.tick)
    worker.sim.tick = minute * 150
    trips.sample(worker.sim.time)
    applyFrame(display, structuredClone(writer.write(worker)))
  }
  trips.record(request, 'walk')
  sample(1)
  display.edit((city) => city.districts!.shift())
  worker.sim.replace(structuredClone(display.city))
  trips.record(request, 'car')
  sample(2)
  assert.equal(display.sim.districtTrips.districts(15).has(id), false)
  display.undo()
  worker.sim.replace(structuredClone(display.city))
  assert.equal(report(display).internal.walk, 1)
  trips.record(request, 'taxi')
  sample(3)
  assert.equal(report(display).total, 2)
  assert.equal(report(display).internal.car, 0)
  assert.equal(report(display).internal.taxi, 1)
  assert.equal(report(display).internal.walk, 1)
})

test('report periods can expand, shrink and roll through midnight on the worker and display', () => {
  const worker = new Game(withDistricts(), 0)
  const display = Game.load(structuredClone(worker.save()))
  const writer = new FrameWriter(worker)
  for (let i = 1; i <= 1450; i++) {
    worker.sim.districtTrips.record({ source: 8, destination: 9 }, 'car')
    worker.sim.tick = i * 150
    worker.sim.districtTrips.sample(i * 60)
    applyFrame(display, structuredClone(writer.write(worker)))
    if (i % 10 !== 0) continue
    for (const game of [worker, display]) {
      const a = report(game, 15)
      assert.equal(a.total, Math.min(i, 15))
      assert.equal(report(game, 1440).total, Math.min(i, 1440))
      assert.equal(report(game, 60).total, Math.min(i, 60))
      assert.equal(a.total, Math.min(i, 15))
    }
  }
})

function stations(city: City) {
  const stops = [0, 1200].map((x) => ({ id: city.next++, x, y: 0, parking: 0, name: String(x) }))
  const line = service(
    city.next++,
    'Line',
    'metro',
    stops.map((s) => s.id),
  )
  city.transit = { stops, lines: [line] }
  return { stops, line }
}

test('stop boardings include transfers and use the same closed reporting window as journeys', () => {
  const city = withDistricts()
  const { stops, line } = stations(city)
  const game = new Game(city, 0)
  const rider = [8, 9, stops[1].id, 0, 0]
  const history: BoardingHistory = {
    since: 0,
    total: 1,
    batches: [[59, line.id, stops[0].id, ...rider]],
  }
  game.sim.districtTrips.boardings(history, 0)
  game.sim.districtTrips.sample(60)
  history.batches.push(
    [61, line.id, stops[0].id, ...rider, ...rider],
    [62, line.id, stops[1].id, ...rider],
  )
  history.total += 2
  game.sim.districtTrips.boardings(history, 1)
  game.sim.districtTrips.sample(120)
  const r = report(game, 1)
  assert.deepEqual(r.stops, [stops[0]])
  assert.deepEqual(r.lines, [line])
  assert.equal(r.boardings, 2)
  assert.equal(report(game, 2).boardings, 3)
  assert.equal(report(game, 1, 1).boardings, 1)
  assert.equal(r.total, 0)
})

test('moving a station entrance does not move its past boardings to a different district', () => {
  const city = withDistricts()
  const { line } = stations(city)
  line.first = 0
  line.headway = 120
  const game = new Game(city, 0)
  const request = { source: 8, destination: 9, origin: 1, target: 4, purpose: 'Work', start: 0 }
  const sim = game.sim
  assert.deepEqual(sim.transit.assign([request], { state: 1, draw: () => 0 }), [])
  while (sim.time < 180) sim.step(0)
  assert.equal(report(game).boardings, 1)
  game.edit((city) => (city.transit!.stops[0].entrance = { x: 110, y: 0 }))
  assert.equal(report(game).stops.length, 0)
  assert.equal(report(game).boardings, 1)
  assert.equal(report(game, 60, 1).boardings, 0)
})
