import test from 'node:test'
import assert from 'node:assert/strict'
import type { Trip } from '../src/core/demand.ts'
import { Simulation, dt } from '../src/core/simulation.ts'
import { service } from '../src/transit/model.ts'
import { compare } from '../src/experiment/compare.ts'
import { corridor } from './fixture.ts'

const start = 8 * 3600
const work = (): Trip => ({
  source: 8,
  destination: 9,
  purpose: 'Work',
  origin: 1,
  target: 4,
  start,
})

function town() {
  const city = corridor()
  city.mobility = { availability: 100, taxiAccess: 0 }
  return city
}

function rail() {
  const city = town()
  const stops = [0, 1200].map((x) => ({ id: city.next++, name: 'Station', x, y: 0, parking: 0 }))
  const line = service(
    city.next++,
    'Metro',
    'metro',
    stops.map((s) => s.id),
  )
  line.headway = 120
  city.transit = { stops, lines: [line] }
  return city
}

function assign(city: ReturnType<typeof town>, count = 1) {
  const sim = new Simulation(city, start, 493)
  sim.stepWithPassengers(Array.from({ length: count }, work))
  return sim
}

test('absence of both a car and an alternative leaves a request unserved without a road failure', () => {
  const city = town()
  city.zones[0].carAvailability = 0
  const sim = assign(city)
  assert.equal(sim.mobility.report().unserved, 1)
  assert.equal(sim.failed + sim.cars.size + sim.pending.length, 0)
  city.mobility!.taxiAccess = 100
  assert.equal(assign(city).mobility.report().taxi, 1)
  city.walk = { enabled: true, paths: [] }
  city.mobility!.taxiAccess = 0
  assert.equal(assign(city).walk.active, 1)
})

test('an en route reservation excludes a second driver and survives save until the end of the stay', () => {
  const city = town()
  city.zones[1].parkingSpaces = 1
  const sim = assign(city, 2)
  assert.equal(sim.mobility.occupied(9), 1)
  assert.equal(sim.mobility.report().parkingFull, 1)
  assert.equal(sim.mobility.report().unserved, 1)
  const restored = new Simulation(city)
  restored.restore(structuredClone(sim.save()))
  for (let i = 0; i < 300 / dt; i++) restored.stepWithPassengers([])
  assert.equal(restored.completed, 1)
  assert.equal(restored.mobility.occupied(9), 1)
  restored.mobility.step(start + 10 * 3600)
  assert.equal(restored.mobility.occupied(9), 0)
})

test('parking fees change the choice between driving and riding, while car access constrains both driving modes', () => {
  const city = rail()
  const free = assign(city, 800).mobility.report()
  city.zones[1].parkingFee = 12
  const paid = assign(city, 800).mobility.report()
  assert.ok(free.car > 100 && free.transit > 100)
  assert.ok(paid.transit > free.transit + 100)
  city.zones[0].carAvailability = 0
  city.transit!.stops[0].parking = 100
  const captive = assign(city, 30).mobility.report()
  assert.equal(captive.dependent, 30)
  assert.equal(captive.transit, 30)
})

test('a matched return retains the outward car and does not incur another choice', () => {
  const city = town()
  city.mobility!.availability = 0
  const sim = new Simulation(city, start, 42)
  sim.stepWithPassengers([
    { ...work(), source: 9, destination: 8, origin: 4, target: 1, commute: { mode: 'car' } },
  ])
  assert.equal(sim.cars.size, 1)
  assert.equal(sim.mobility.report().total, 0)
})

test('paired mode reports distinguish parking exclusion from missing endpoints', () => {
  const before = town(),
    after = town()
  after.zones[1].parkingSpaces = 0
  const result = compare({
    before,
    after,
    multimodal: true,
    start,
    minutes: 4,
    seed: 23,
    scale: 1,
    warmup: 0,
  })
  assert.ok(result.trips > 0)
  assert.ok(result.modes!.some((row) => row.from === 'car' && row.to === 'unserved'))
  assert.equal(
    result.after.failed,
    result.modes!.filter((m) => m.to === 'unserved').reduce((n, m) => n + m.trips, 0),
  )
})

test('lack of a car does not justify riding past the destination and then walking back', () => {
  const city = rail()
  city.transit!.stops[0].x = 400
  for (const p of city.zones[1].polygon) p.x -= 800
  city.mobility!.availability = 0
  const sim = new Simulation(city, start, 33)
  sim.stepWithPassengers([{ ...work(), target: 2 }])
  assert.equal(sim.mobility.report().unserved, 1)
})

test('a failed road trip releases its space without changing the original mode count', () => {
  const city = town()
  const sim = assign(city)
  assert.equal(sim.mobility.occupied(9), 1)
  sim.replace({ ...city, roads: [] })
  assert.equal(sim.mobility.occupied(9), 0)
  assert.equal(sim.mobility.report().car, 1)
  assert.equal(sim.failed, 1)
})

test('a district setting applies in both directions and a full lot still permits a taxi', () => {
  const city = town()
  city.zones[0].carAvailability = 0
  const sim = new Simulation(city, start, 87)
  sim.stepWithPassengers([{ ...work(), source: 9, destination: 8, origin: 4, target: 1 }])
  assert.equal(sim.mobility.report().carAvailable, 0)
  assert.equal(sim.mobility.report().unserved, 1)
  delete city.zones[0].carAvailability
  city.mobility!.taxiAccess = 100
  city.zones[1].parkingSpaces = 0
  const taxi = assign(city)
  assert.equal(taxi.mobility.report().taxi, 1)
  assert.equal(taxi.mobility.report().parkingFull, 1)
  assert.equal(taxi.mobility.occupied(9), 0)
})
