import test from 'node:test'
import assert from 'node:assert/strict'
import type { Trip } from '../src/core/demand.ts'
import { Random } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import { service } from '../src/transit/model.ts'
import { planJourney, transitShare } from '../src/transit/planner.ts'
import { TransitSystem } from '../src/transit/system.ts'
import { raster } from '../src/terrain/model.ts'
import { corridor } from './fixture.ts'

function parallel() {
  const city = corridor()
  const stops = [0, 1200].map((x) => ({ id: city.next++, x, y: 0, name: 'Stop ' + x, parking: 0 }))
  const ids = stops.map((s) => s.id)
  const bus = service(city.next++, 'Local', 'bus', ids)
  const metro = service(city.next++, 'Limited', 'metro', ids)
  bus.headway = 60
  metro.headway = 120
  city.transit = { stops, lines: [bus, metro] }
  return city
}
const trip: Trip = {
  source: -1,
  destination: -4,
  origin: 1,
  target: 4,
  purpose: 'Work',
  start: 7 * 3600,
}

test('different preferences yield different choices between competitive parallel services', () => {
  const city = parallel()
  const sim = new TransitSystem(city, new Graph(city))
  const rng = new Random(551)
  const modes = new Set()
  for (let i = 0; i < 80; i++) {
    const plan = planJourney(sim.network, sim.state, {}, trip, rng)!
    modes.add(sim.network.lines.get(plan.legs[0].line)!.mode)
  }
  assert.deepEqual(modes, new Set(['metro', 'bus']))
})

test('a disruption on the road makes transit more competitive for the same journey', () => {
  const city = parallel()
  const graph = new Graph(city)
  const sim = new TransitSystem(city, graph)
  const plan = planJourney(sim.network, sim.state, {}, trip)!
  const before = transitShare(sim.network, trip, plan)
  graph.edges.get(city.roads[1].id)!.disruption = 180
  assert.ok(transitShare(sim.network, trip, plan) > before)
})

test('parking at the destination affects drivers but leaves taxis and transfer times unchanged', () => {
  const city = parallel()
  const sim = new TransitSystem(city, new Graph(city))
  const [home, office] = city.zones
  const commute = { ...trip, source: home.id, destination: office.id }
  const plan = () => planJourney(sim.network, sim.state, {}, commute)!
  const initial = plan()
  const likelihood = (vehicle: 'car' | 'taxi') =>
    transitShare(sim.network, { ...commute, vehicle }, initial)
  const driver = likelihood('car')
  const taxi = likelihood('taxi')
  home.parkingSeconds = 1800
  assert.equal(likelihood('car'), driver)
  office.parkingSeconds = 0
  assert.ok(likelihood('car') < driver)
  office.parkingSeconds = 1800
  assert.ok(likelihood('car') > driver)
  assert.equal(likelihood('taxi'), taxi)
  assert.deepEqual(plan(), initial)
})

test('the mode comparison uses partial roads at each end of an external trip', () => {
  const city = parallel()
  const sim = new TransitSystem(city, new Graph(city))
  const plan = planJourney(sim.network, sim.state, {}, trip)!
  const both = transitShare(sim.network, trip, plan)
  const entry = { edge: city.roads[0].id, x: 200 }
  const exit = { edge: city.roads[2].id, x: 200 }
  const fromDoor = transitShare(sim.network, { ...trip, entry }, plan)
  const toDoor = transitShare(sim.network, { ...trip, exit }, plan)
  assert.ok(fromDoor < both)
  assert.ok(toDoor < both)
  assert.ok(transitShare(sim.network, { ...trip, entry, exit }, plan) < toDoor)
})

test('a water barrier cuts nearby access to a station', () => {
  const city = parallel()
  const [stop] = city.transit!.stops
  city.transit!.lines = city.transit!.lines.filter((l) => l.mode === 'metro')
  stop.y = 150
  const setup = () => new TransitSystem(city, new Graph(city))
  assert.ok(setup().network.approaches(-1).has(stop.id))
  const box = { x: -1000, y: -1000, cols: 150, rows: 100, cell: 20 }
  const water = new Uint8Array(box.cols * box.rows)
  water.fill(1, 52 * box.cols, 55 * box.cols)
  city.terrain = raster(box, new Float32Array(water.length), water)
  assert.ok(!setup().network.approaches(-1).has(stop.id))
})

test('driveway access determines the actual walk, including the visible approach to the platform', () => {
  const city = parallel()
  const stop = city.transit!.stops[0]
  const sim = new TransitSystem(city, new Graph(city))
  const source = city.zones[0].id
  const entry = { edge: city.roads[0].id, x: 90 }
  const route = sim.network.walkRoutes(source, entry).get(stop.id)!
  assert.equal(route.metres, 95)
  assert.equal(route.points[0].y, 5)
  assert.deepEqual(route.points.at(-1), stop)
  const rng = { state: 0, draw: () => 0 }
  assert.deepEqual(sim.assign([{ ...trip, source, entry }], rng), [])
  sim.step(trip.start + 20, [])
  const walkers = sim.frame().walkers
  assert.equal(walkers.length, 4)
  assert.ok(Math.abs(walkers[0] - (90 - 20 * 1.35)) < 0.5)
  for (let t = 21; t <= 70; t++) sim.step(trip.start + t, [])
  assert.equal(sim.frame().walkers.length, 4)
  sim.step(trip.start + 71, [])
  assert.equal(sim.frame().walkers.length, 0)
  assert.equal(sim.frame().queues[stop.id], 1)
})
