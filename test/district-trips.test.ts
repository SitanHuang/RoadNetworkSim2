import { activeJourneys } from '../src/city/active-journeys.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { DistrictTrips } from '../src/core/district-trips.ts'
import { Simulation } from '../src/core/simulation.ts'
import { service, type Mode } from '../src/transit/model.ts'
import { applyFrame, FrameWriter } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

const request = { origin: 1, target: 4, source: 8, destination: 9, start: 0, purpose: 'Work' }
const choose = { state: 1, draw: () => 0 }

function advance(sim: Simulation, until: number) {
  while (sim.time < until) sim.step(0)
}

function sum(counts: Record<string, number>) {
  return Object.values(counts).reduce((a, b) => a + b, 0)
}

test('district windows count both ends at completion and expire through quiet minutes', () => {
  const trips = new DistrictTrips(30)
  trips.record(request, 'car')
  trips.record(request, 'car')
  trips.record({ source: -1, destination: 8 }, 'truck')
  trips.record({ source: 8, destination: -4 }, 'taxi')
  trips.record({ source: -1, destination: -4 }, 'truck')
  trips.record({ source: -1, destination: -4, purpose: 'Regional' }, 'truck')
  trips.sample(60)
  const { inbound, outbound, since, until } = trips.totals(8, 15)
  assert.equal(since, 30)
  assert.equal(until, 60)
  assert.equal(inbound.truck, 1)
  assert.equal(sum(inbound), 1)
  assert.equal(outbound.car, 2)
  assert.equal(outbound.taxi, 1)
  assert.equal(sum(outbound), 3)
  assert.equal(trips.totals(9, 15).inbound.car, 2)
  assert.equal(sum(trips.totals(-1, 15).outbound), 2)
  assert.equal(trips.totals(-4, 15).inbound.taxi, 1)
  for (const minutes of [15, 60, 180, 1440]) {
    trips.sample(minutes * 60)
    assert.equal(trips.totals(9, minutes).inbound.car, 2)
    trips.sample(minutes * 60 + 60)
    assert.equal(trips.totals(9, minutes).inbound.car, 0)
  }
  assert.equal(trips.save().samples.length, 0)
})

test('ordinary road completions survive a mid-minute save without bus runs, failures or parking legs', () => {
  const city = corridor()
  const sim = new Simulation(city, 0, 91)
  for (const vehicle of ['car', 'taxi', 'service', 'truck', 'bus'] as const) {
    sim.request({ ...request, vehicle })
  }
  sim.request({ ...request, vehicle: 'bus', busRun: 25 })
  sim.request({ ...request, vehicle: 'car', parkRide: 50 })
  sim.request({ ...request, origin: -1 })
  advance(sim, 140)
  assert.ok(sim.completed > 0)
  const restored = new Simulation(city)
  restored.restore(JSON.parse(JSON.stringify(sim.save())))
  advance(restored, 300)
  const origin = restored.districtTrips.totals(8, 60)
  assert.equal(sum(origin.outbound), 5)
  assert.equal(sum(origin.inbound), 0)
  for (const vehicle of ['car', 'taxi', 'service', 'truck', 'bus'] as const)
    assert.equal(origin.outbound[vehicle], 1)
  assert.deepEqual(restored.districtTrips.totals(9, 60).inbound, origin.outbound)
})

test('walking-only arrivals are counted at their destination after the walk', () => {
  const city = corridor()
  city.walk = { enabled: true, paths: [] }
  const sim = new Simulation(city, 0, 9)
  assert.deepEqual(sim.walk.assign([request], choose), [])
  advance(sim, 120)
  assert.equal(sim.districtTrips.totals(9, 60).inbound.walk, 0)
  advance(sim, 1200)
  assert.equal(sim.districtTrips.totals(9, 60).inbound.walk, 1)
  assert.equal(sim.districtTrips.totals(8, 60).outbound.walk, 1)
})

function network(modes: Mode[], parking = false) {
  const city = corridor()
  const spacing = 1200
  const end = spacing * (modes.length + Number(parking))
  for (const p of city.zones[1].polygon) p.x += end - spacing
  const stops = Array.from({ length: modes.length + 1 }, (_, i) => ({
    id: city.next++,
    x: spacing * (i + Number(parking)),
    y: 0,
    name: String(i),
    parking: parking && !i ? 1 : 0,
  }))
  const lines = modes.map((mode, i) => ({
    ...service(city.next++, String(i), mode, [stops[i].id, stops[i + 1].id]),
    first: 0,
    headway: 120,
  }))
  city.transit = { stops, lines }
  return new Simulation(city, 0, 12)
}

test('transit counts whole journeys after egress and classifies transfers by distinct modes', () => {
  for (const [modes, category] of [
    [['bus'], 'scheduledBus'],
    [['metro'], 'metro'],
    [['rail'], 'rail'],
    [['metro', 'metro'], 'metro'],
    [['metro', 'rail'], 'mixed'],
    [['bus', 'metro'], 'mixed'],
  ] as const) {
    const sim = network([...modes])
    assert.deepEqual(sim.transit.assign([request], choose), [])
    advance(sim, 900)
    assert.equal(sim.transit.state.totals.completed, 1, modes.join('/'))
    const { inbound } = sim.districtTrips.totals(9, 60)
    assert.equal(sum(inbound), 1)
    assert.equal(inbound[category], 1)
    assert.deepEqual(sim.districtTrips.totals(8, 60).outbound, inbound)
  }
})

test('a park-and-ride arrival is credited once after the final walk', () => {
  const sim = network(['metro'], true)
  const [car] = sim.transit.assign([request], choose)
  assert.ok(car.parkRide)
  sim.request(car)
  advance(sim, 180)
  assert.equal(sum(sim.districtTrips.totals(9, 15).inbound), 0)
  advance(sim, 900)
  const { inbound } = sim.districtTrips.totals(9, 15)
  assert.equal(inbound.mixed, 1)
  assert.equal(sum(inbound), 1)
})

test('a passenger on the final walk retains the mode even if the line closes', () => {
  const sim = network(['rail'])
  assert.deepEqual(sim.transit.assign([request], choose), [])
  while (!sim.transit.state.walking.length && sim.time < 300) sim.step(0)
  assert.equal(sim.transit.state.walking.length, 1)
  sim.replace(corridor())
  advance(sim, 600)
  assert.equal(sim.districtTrips.totals(9, 15).inbound.rail, 1)
})

test('a sparse snapshot keeps the open minute without exposing it as a completed bucket', () => {
  const history = new DistrictTrips(0)
  history.record(request, 'service')
  history.sample(60)
  history.record(request, 'taxi')
  const resumed = DistrictTrips.restore(90, JSON.parse(JSON.stringify(history.save())))
  assert.equal(resumed.totals(8, 15).outbound.taxi, 0)
  resumed.sample(120)
  const { outbound } = resumed.totals(8, 15)
  assert.equal(outbound.taxi, 1)
  assert.equal(outbound.service, 1)
})

test('worker frames send new minutes only and recover missed updates after edits', () => {
  const game = new Game(corridor(), 0)
  const display = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  for (let minute = 1; minute <= 3; minute++) {
    game.sim.districtTrips.record(request, 'walk')
    advance(game.sim, minute * 60)
    const frame = structuredClone(writer.write(game))
    assert.equal(frame.districtTrips?.samples.length, 1)
    if (minute < 3) applyFrame(display, frame)
    assert.equal(writer.write(game).districtTrips, undefined)
  }
  assert.equal(display.sim.districtTrips.totals(9, 60).inbound.walk, 2)
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.equal(display.sim.districtTrips.totals(9, 60).inbound.walk, 3)
})

test('an older save only reports the time measured since loading', () => {
  const game = new Game(corridor(), 210)
  const state = JSON.parse(JSON.stringify(game.save()))
  delete state.simulation.districtTrips
  const restored = Game.load(state)
  advance(restored.sim, 240)
  assert.equal(restored.sim.districtTrips.totals(8, 60).since, 210)
})

test('live counts follow a passenger through parking, waiting, a transfer and the last walk', () => {
  const sim = network(['metro', 'rail'], true)
  const [car] = sim.transit.assign([request], choose)
  sim.request(car)
  for (let second = 10; second <= 900; second += 10) {
    advance(sim, second)
    const { inbound, outbound } = activeJourneys(sim, 8)
    const n = 1 - sim.transit.state.totals.completed
    assert.equal(sum(inbound), 0)
    assert.equal(sum(outbound), n)
    assert.equal(outbound.mixed, n)
    assert.equal(activeJourneys(sim, 9).inbound.mixed, n)
  }
  assert.equal(sim.transit.state.totals.completed, 1)
})

test('a paused inspection can switch endpoints without advancing a frame', () => {
  const city = corridor()
  city.walk = { enabled: true, paths: [] }
  const game = new Game(city, 0)
  const view = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  game.sim.walk.assign([request], choose)
  game.sim.request({ ...request, vehicle: 'truck' })
  advance(game.sim, 10)
  for (const district of [8, 9, undefined]) {
    applyFrame(view, structuredClone(writer.write(game, undefined, district)))
    assert.equal(view.activeJourneys?.id, district)
    if (district === undefined) continue
    const totals = district === 8 ? view.activeJourneys!.outbound : view.activeJourneys!.inbound
    assert.equal(totals.walk, 1)
    assert.equal(totals.truck, 1)
  }
})

test('district journeys include an ordinary road request waiting to enter, once', () => {
  const sim = new Simulation(corridor(), 0, 5)
  sim.request(request)
  assert.equal(activeJourneys(sim, 8).outbound.car, 1)
  advance(sim, 10)
  assert.equal(activeJourneys(sim, 8).outbound.car, 1)
})

test('two floating endpoints share one frame and keep inbound and outbound counts separate', () => {
  const game = new Game(corridor(), 0)
  const view = Game.load(structuredClone(game.save()))
  const writer = new FrameWriter(game)
  game.sim.request({ ...request, vehicle: 'truck' })
  applyFrame(view, structuredClone(writer.write(game, undefined, [8, 9, 8])))
  assert.equal(view.journeysByEndpoint?.size, 2)
  assert.equal(view.journeysByEndpoint?.get(8)?.outbound.truck, 1)
  assert.equal(view.journeysByEndpoint?.get(9)?.inbound.truck, 1)
  applyFrame(view, structuredClone(writer.write(game)))
  assert.equal(view.journeysByEndpoint, undefined)
})
