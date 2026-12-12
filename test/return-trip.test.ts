import assert from 'node:assert/strict'
import test from 'node:test'
import { Graph } from '../src/core/routes.ts'
import { Simulation } from '../src/core/simulation.ts'
import { Random, type Trip } from '../src/core/demand.ts'
import { service } from '../src/transit/model.ts'
import { TransitSystem } from '../src/transit/system.ts'
import { modeChoice } from '../src/transit/planner.ts'
import { corridor } from './fixture.ts'

function network() {
  const city = corridor()
  city.nodes.push({ ...city.nodes[3], id: 22, x: 4200 })
  city.zones[1].polygon.forEach((p) => (p.x += 3000))
  city.zones[1].parkingSeconds = 2100
  city.transit = {
    stops: [
      { id: 10, x: 1200, y: 0, parking: 2, name: 'West' },
      { id: 11, x: 4200, y: 0, parking: 0, name: 'Office' },
    ],
    lines: [
      { ...service(20, 'Metropolitan', 'metro', [10, 11]), first: 0, last: 80000, headway: 120 },
    ],
  }
  return city
}
const home: Trip = { source: 9, destination: 8, origin: 22, target: 1, purpose: 'Work', start: 0 }
const retriever: Trip = { ...home, commute: { mode: 'park', stop: 10, until: 30000 } }
const noChoice = { state: 0, draw: () => 0.999 }

test('an unmatched office trip allows for parking at work in both directions', () => {
  const city = corridor()
  city.zones[1].parkingSeconds = 2100
  city.transit = { stops: [{ id: 10, x: 0, y: 0, name: 'Home', parking: 0 }], lines: [] }
  const { network } = new TransitSystem(city, new Graph(city))
  const outbound = { ...home, origin: 1, target: 4, source: 8, destination: 9 }
  const inbound = { ...home, origin: 4 }
  const journey = { legs: [], cost: 700, egress: 0 }
  assert.equal(
    modeChoice(network, outbound, journey).driving,
    modeChoice(network, inbound, journey).driving,
  )
  assert.equal(modeChoice(network, { ...inbound, vehicle: 'taxi' }, journey).driving, 108 + 60)
})

test('returning to a parked car requires an existing space and a working return service', () => {
  const city = network(),
    system = new TransitSystem(city, new Graph(city))
  const [fallback] = system.assign([retriever], new Random(0))
  assert.equal(fallback.vehicle, 'taxi')
  assert.equal(fallback.parkRide, undefined)
  system.state.parked[10] = [30000]
  system.restore(system.state)
  const [missed] = system.assign([{ ...retriever, start: 31000 }], noChoice)
  assert.equal(missed.vehicle, 'taxi')
  assert.equal(system.state.totals.chosen, 0)
})

test('one returning commuter boards, walks to the lot, then drives the final leg before counting as mixed', () => {
  const city = network(),
    sim = new Simulation(city, 0, 77)
  sim.transit.state.parked[10] = [30000]
  sim.transit.restore(sim.transit.state)
  assert.deepEqual(sim.transit.assign([retriever], noChoice), [])
  assert.equal(sim.transit.frame().parking[10], 1)
  while (sim.time < 600 && !sim.cars.size) sim.step(0)
  assert.equal(sim.cars.size, 1)
  const car = [...sim.cars.values()][0]
  assert.equal(car.origin, 4)
  assert.equal(car.target, 1)
  assert.ok(car.parkRide)
  assert.equal(sim.transit.frame().parking[10] ?? 0, 0)
  assert.equal(sim.transit.state.totals.completed, 0)
  const loaded = new Simulation(city, 0, 77)
  loaded.restore(JSON.parse(JSON.stringify(sim.save())))
  for (const run of [sim, loaded]) {
    while (run.time < 900) run.step(0)
    const { totals, recent } = run.transit.state
    assert.equal(totals.completed, 1)
    assert.equal(totals.lost, 0)
    assert.ok(recent[0].drive > 90)
    assert.equal(run.completed, 0)
    assert.equal(run.districtTrips.totals(8, 30).inbound.mixed, 1)
    assert.equal(run.districtTrips.totals(8, 30).inbound.car, 0)
  }
})

const outward: Trip = {
  source: 8,
  destination: 9,
  origin: 1,
  target: 22,
  purpose: 'Work',
  start: 0,
}

test('a lot closed during the drive cannot gain a parked car and releases occupied spaces', () => {
  const city = network(),
    system = new TransitSystem(city, new Graph(city))
  system.state.parked[10] = [12000]
  system.restore(system.state)
  const [drive] = system.assign([outward], new Random(7))
  assert.ok(drive.parkRide)
  city.transit!.stops[0].parking = 0
  system.replace(city, new Graph(city))
  system.finish(drive, 120, true)
  assert.equal(system.state.totals.lost, 1)
  assert.equal(system.frame().parking[10] ?? 0, 0)
  assert.equal(system.state.parked[10]?.length ?? 0, 0)
})

test('the return drive needs at least one legal edge and can end at a driveway without a junction', () => {
  const sim = new Simulation(network(), 0, 77)
  sim.transit.state.parked[10] = [30000]
  sim.transit.restore(sim.transit.state)
  const [empty] = sim.transit.assign([{ ...retriever, target: 4 }], noChoice)
  assert.equal(empty?.vehicle, 'taxi')
  const exit = { edge: -5, x: 200 }
  assert.deepEqual(sim.transit.assign([{ ...retriever, target: -1, exit }], noChoice), [])
  while (sim.time < 900) sim.step(0)
  assert.equal(sim.transit.state.totals.completed, 1)
  assert.deepEqual(sim.transit.state.recent[0].exit, exit)
  assert.deepEqual(sim.transit.state.recent[0].driven, [-7, -6, -5])
})

test('the same car is claimed once after an office arrival, a save and a return request', () => {
  const sim = new Simulation(network(), 0, 77)
  sim.demand.generate = (time) => (time === 0 ? [{ ...outward }] : [])
  while (sim.time < 900) sim.step(0)
  assert.equal(sim.commutes.counts.available, 1)
  assert.deepEqual(sim.transit.state.parked[10], [86400])
  const loaded = new Simulation(network(), 0, 77)
  loaded.restore(JSON.parse(JSON.stringify(sim.save())))
  loaded.demand.generate = (time) => (time === 900 ? [{ ...home, start: 900 }] : [])
  while (loaded.time < 1800) loaded.step(0)
  assert.equal(loaded.commutes.counts.available, 0)
  assert.equal(loaded.commutes.counts.matched.park, 1)
  assert.equal(loaded.transit.state.totals.completed, 2)
  assert.equal(loaded.transit.state.totals.drive, 2)
  assert.equal(loaded.transit.state.parked[10].length, 0)
  assert.equal(loaded.districtTrips.totals(8, 60).inbound.mixed, 1)
  assert.equal(loaded.districtTrips.totals(8, 60).outbound.mixed, 1)
})

test('a fixed rush hour leaves the matching pool unchanged', () => {
  const sim = new Simulation(corridor(), 0, 77)
  sim.commutes.arrive(outward, 'car', 0)
  sim.demand.generate = (time) =>
    time === 0
      ? [
          { ...home, origin: 4 },
          { ...outward, target: 4 },
        ]
      : []
  while (sim.time < 600) sim.step(0, false, 480)
  assert.equal(sim.completed, 2)
  assert.equal(sim.commutes.counts.available, 1)
  assert.equal(sim.commutes.counts.matched.car, 0)
})

test('a spectator takes the metro back to the same parked car after a save', () => {
  const city = network()
  city.zones[1].use = 'stadium'
  const fixture = { venue: 9, whistle: 18000 }
  const sim = new Simulation(city, 0, 77)
  sim.matches.open(fixture, 0)
  sim.demand.generate = (time) => (time === 0 ? [{ ...outward, purpose: 'Event', fixture }] : [])
  while (sim.time < 900) sim.step(0)
  assert.equal(sim.matches.summary(9)?.byMode.park, 1)
  assert.ok(sim.transit.state.parked[10][0] >= fixture.whistle + 6000)
  const loaded = new Simulation(city, 0, 77)
  loaded.restore(JSON.parse(JSON.stringify(sim.save())))
  const [{ plan }] = loaded.matches.release(fixture, 1, new Random(9))
  loaded.demand.generate = (time) =>
    time === fixture.whistle
      ? [{ ...home, start: time, purpose: 'Event', fixture, commute: plan }]
      : []
  while (loaded.time < fixture.whistle + 900) loaded.step(0)
  assert.equal(loaded.matches.summary(9)?.returned, 1)
  assert.equal(loaded.transit.state.parked[10].length, 0)
  assert.equal(loaded.districtTrips.totals(8, 60).inbound.mixed, 1)
})
