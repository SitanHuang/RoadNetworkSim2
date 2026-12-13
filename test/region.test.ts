import { compare } from '../src/experiment/compare.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'
import { Random, type Trip } from '../src/core/demand.ts'
import { service } from '../src/transit/model.ts'
import { options, suggest, activeLinks } from '../src/region/options.ts'
import type { Market, MarketLink } from '../src/region/model.ts'
import { Game } from '../src/city/game.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'

function town() {
  const city = corridor()
  city.nodes[0].gateway = { name: 'West', inbound: 800, outbound: 200, through: 0 }
  const stops = [0, 1200].map((x) => ({
    id: city.next++,
    name: 'Platform ' + x,
    x,
    y: 0,
    parking: 0,
  }))
  const line = service(
    city.next++,
    'Coast',
    'rail',
    stops.map((s) => s.id),
  )
  line.headway = 180
  city.transit = { stops, lines: [line] }
  const road: MarketLink = { id: city.next++, kind: 'road', ref: 1, minutes: 20 }
  const rail: MarketLink = {
    id: city.next++,
    kind: 'rail',
    ref: line.id,
    stop: stops[0].id,
    minutes: 18,
  }
  const market: Market = {
    id: city.next++,
    name: 'Westport',
    profile: 'commuter',
    inbound: 600,
    outbound: 100,
    links: [road, rail],
  }
  city.markets = [market]
  return { city, market, road, rail, line }
}
const morning = 8 * 3600

function request(market: Market, start = morning): Trip {
  return {
    source: -market.id,
    destination: 9,
    origin: -1,
    target: 4,
    purpose: 'Inbound',
    start,
    market: market.id,
  }
}

test('suggestions use stable city IDs and group nearby rail and road access', () => {
  const { city, line } = town()
  delete city.markets
  const start = city.next
  assert.equal(options(city).length, 3)
  const markets = suggest(city)
  const ids = markets.flatMap((m) => [m.id, ...m.links.map((l) => l.id)])
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(ids.every((id) => id >= start && id < city.next))
  const west = markets.find((m) => m.links.some((l) => l.kind === 'road'))!
  assert.ok(west.links.some((l) => l.stop === line.stops[0]))
  line.loop = true
  assert.deepEqual(
    activeLinks(city, west).map((l) => l.kind),
    ['road'],
  )
})

test('regional demand replaces linked gateway trips and leaves through traffic intact', () => {
  const { city, market } = town()
  city.nodes[0].gateway!.through = 150
  city.nodes[3].gateway = { name: 'East', inbound: 0, outbound: 0, through: 0 }
  const sample = () => new Simulation(city).demand.generate(morning, 3600, 1, new Random(42))
  const a = sample()
  assert.ok(a.some((t) => t.purpose === 'Through'))
  assert.equal(a.filter((t) => !t.market && t.source === -1 && t.purpose !== 'Through').length, 0)
  const potential = a.filter((t) => t.market)
  assert.ok(potential.length > 80)
  market.links.pop()
  assert.deepEqual(
    sample().filter((t) => t.market),
    potential,
  )
})

test('regional rail travellers occupy normal seats and their trips survive a save and worker frame', () => {
  const { city, market, rail } = town()
  market.links = [rail]
  delete city.nodes[0].gateway
  const game = new Game(city, morning)
  const sim = game.sim
  sim.stepWithPassengers([request(market)])
  for (let i = 0; i < 600 && !sim.transit.state.runs.some((run) => run.riders.length); i++)
    sim.step(0)
  assert.equal(sim.cars.size, 0)
  const rider = sim.transit.state.runs.flatMap((r) => r.riders)[0]
  assert.equal(rider.source, -market.id)
  assert.equal(rider.legs[0].from, rail.stop)
  const resumed = Game.load(JSON.parse(JSON.stringify(game.save())))
  for (let i = 0; i < 1500; i++) resumed.sim.step(0)
  const view = new Game(structuredClone(city))
  applyFrame(view, structuredClone(new FrameWriter().write(resumed)))
  const record = view.sim.transit.frame().markets![market.id]
  assert.equal(record.requests, 1)
  assert.equal(record.links[rail.id].completed, 1)
  assert.equal(record.links[rail.id].transit, 1)
})

test('one request chooses one link and a suspended train cannot create a car at a platform', () => {
  const { city, market, rail, road, line } = town()
  function sample() {
    const sim = new Simulation(city, morning, 94)
    sim.stepWithPassengers(Array.from({ length: 60 }, () => request(market)))
    return sim.transit.frame().markets![market.id]
  }
  const both = sample()
  assert.ok(both.links[rail.id].inbound > 0)
  assert.equal(both.links[road.id].inbound + both.links[rail.id].inbound, 60)
  line.enabled = false
  assert.equal(sample().links[road.id].inbound, 60)
  market.links = [rail]
  assert.equal(sample().unavailable, 60)
})

test('airport seats are shared by access modes and renewed each calendar day', () => {
  const { city, market } = town()
  city.zones[0].use = 'airport'
  delete city.nodes[0].gateway
  const air: MarketLink = { id: city.next++, kind: 'air', ref: 8, minutes: 65, seats: 2 }
  market.links = [air]
  const sim = new Simulation(city, morning, 45)
  const assign = (count: number, start: number) =>
    sim.transit.assign(
      Array.from({ length: count }, () => request(market, start)),
      sim.rng,
      [],
      sim.demand,
    )
  assign(5, morning)
  const first = sim.transit.frame().markets![market.id]
  assert.equal(first.links[air.id].inbound, 2)
  assert.equal(first.full, 3)
  sim.transit.step(morning + 86400, [])
  assign(1, morning + 86400)
  const second = sim.transit.frame().markets![market.id]
  assert.equal(second.links[air.id].inbound, 1)
  assert.equal(second.full, 0)
})

test('a car cannot drive from a gateway back to itself to claim a regional arrival', () => {
  const { city, market, road } = town()
  road.ref = 4
  city.nodes[3].gateway = city.nodes[0].gateway
  market.links = [road]
  const sim = new Simulation(city, morning, 19)
  sim.stepWithPassengers([request(market)])
  assert.equal(sim.transit.frame().markets![market.id].unavailable, 1)
  assert.equal(sim.failed, 0)
})

test('both experiment modes use the same outside travellers in each plan', () => {
  const { city, market, road } = town()
  city.zones.shift()
  market.links = [road]
  for (const multimodal of [true, false]) {
    const result = compare({
      before: city,
      after: structuredClone(city),
      minutes: 5,
      start: morning,
      warmup: 0,
      scale: 1,
      seed: 32,
      limit: 6,
      multimodal,
    })
    assert.ok(result.trips > 0)
    assert.equal(result.origins[0].name, market.name)
    assert.equal(result.matched, result.trips)
    assert.equal(result.pairedDelta, 0)
  }
})

test('a linked airport keeps manual bookings but releases no automatic flights', () => {
  const { city, market } = town()
  const airport = city.zones[1]
  airport.use = 'airport'
  const flights = () =>
    new Simulation(city, morning).demand.forecast(morning).timeline(morning, 86400, 1)
  assert.ok(flights().some((w) => w.purpose === 'Flight'))
  market.links = [{ id: city.next++, kind: 'air', ref: airport.id, minutes: 65, seats: 80 }]
  assert.equal(flights().length, 0)
  city.calendar = {
    intensity: 1,
    disabled: [],
    bookings: [
      {
        site: airport.id,
        id: city.next++,
        name: 'Charter',
        start: morning,
        volume: 60,
        duration: 1800,
        stay: 0,
        repeat: 'once',
        direction: 'out',
      },
    ],
  }
  assert.deepEqual(
    flights().map((w) => w.title),
    ['Charter'],
  )
  delete city.calendar
  airport.use = 'school'
  assert.ok(flights().length)
})

test('increasing outside time changes shares without adding requests', () => {
  const { city, market, road, rail } = town()
  function railCount(minutes: number) {
    road.minutes = minutes
    const sim = new Simulation(city, morning, 174)
    sim.stepWithPassengers(Array.from({ length: 120 }, () => request(market)))
    const report = sim.transit.frame().markets![market.id]
    assert.equal(report.requests, 120)
    assert.equal(report.unavailable, 0)
    return report.links[rail.id]?.inbound ?? 0
  }
  const near = railCount(6),
    equal = railCount(18),
    far = railCount(32)
  assert.ok(near < equal && equal < far)
})

test('a sold-out flight leaves a road alternative and opposite direction seats available', () => {
  const { city, market, road } = town()
  city.zones[0].use = 'airport'
  road.minutes = 1000
  const flight: MarketLink = { id: city.next++, kind: 'air', ref: 8, minutes: 65, seats: 1 }
  market.links = [road, flight]
  const sim = new Simulation(city, morning, 20)
  const outbound = {
    ...request(market),
    origin: 4,
    target: -1,
    source: 9,
    destination: -market.id,
    purpose: 'Outbound',
  }
  sim.stepWithPassengers([request(market), request(market), outbound])
  const report = sim.transit.frame().markets![market.id]
  assert.equal(report.links[flight.id].inbound, 1)
  assert.equal(report.links[flight.id].outbound, 1)
  assert.equal(report.links[road.id].inbound, 1)
  assert.equal(report.full, 0)
})
