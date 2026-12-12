import test from 'node:test'
import assert from 'node:assert/strict'
import { Graph } from '../src/core/routes.ts'
import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'
import { addRoad } from '../src/core/network.ts'
import { size } from '../src/core/vehicles.ts'

test('a truck ban redirects freight and leaves private traffic unaffected', () => {
  const c = corridor()
  addRoad(
    c,
    [
      { x: 400, y: 0 },
      { x: 400, y: 120 },
      { x: 800, y: 120 },
      { x: 800, y: 0 },
    ],
    'street',
  )
  c.roads[1].policy = { exclude: ['truck'], from: 7, to: 19 }
  const g = new Graph(c)
  g.setHour(8)
  assert.deepEqual(g.route(1, 4), [5, 6, 7])
  assert.ok(!g.route(1, 4, 0, 0, 0, 'truck').includes(6))
  g.setHour(21)
  assert.deepEqual(g.route(1, 4, 0, 0, 0, 'truck'), [5, 6, 7])
})
test('district restrictions span midnight and affect all intersected roads', () => {
  const c = corridor()
  c.zones.push({
    ...c.zones[0],
    id: 11,
    policy: { exclude: ['car', 'truck'], from: 22, to: 6 },
    polygon: [
      { x: 550, y: -30 },
      { x: 600, y: -30 },
      { x: 600, y: 30 },
      { x: 550, y: 30 },
    ],
  })
  const g = new Graph(c)
  for (const h of [23, 4]) {
    g.setHour(h)
    assert.equal(g.route(1, 4), undefined)
    assert.deepEqual(g.route(1, 4, 0, 0, 0, 'service'), [5, 6, 7])
  }
  g.setHour(6)
  assert.deepEqual(g.route(1, 4), [5, 6, 7])
})
test('heavy vehicles occupy more road and accelerate more slowly', () => {
  assert.ok(size('truck') > size('car'))
  const sim = new Simulation(corridor(), 0, 4)
  const trip = {
    source: 8,
    destination: 9,
    origin: 1,
    target: 4,
    start: 0,
    purpose: 'Delivery',
    vehicle: 'truck',
  }
  sim.request(trip)
  sim.step(0)
  const car = sim.cars.get(1)
  assert.equal(car.vehicle, 'truck')
  assert.ok(car.power <= 1.1)
})

function beforeTruckBan() {
  const city = corridor()
  addRoad(
    city,
    [
      { x: 400, y: 0 },
      { x: 400, y: 120 },
      { x: 800, y: 120 },
      { x: 800, y: 0 },
    ],
    'street',
  )
  city.roads[0].lanes = city.roads[1].lanes = 2
  city.roads[1].policy = { exclude: ['truck'], from: 7, to: 19 }
  const sim = new Simulation(city, 7 * 3600 - 2, 12)
  sim.request({
    source: 8,
    destination: 9,
    origin: 1,
    target: 4,
    start: sim.time,
    purpose: 'Delivery',
    vehicle: 'truck',
  })
  for (let i = 0; i < 5; i++) sim.step(0)
  assert.equal(sim.time, 7 * 3600)
  assert.deepEqual(sim.cars.get(1)!.path, [5, 6, 7])
  return { sim, city }
}

test('when a restriction changes the exit a committed lane on the old exit is discarded', () => {
  const { sim } = beforeTruckBan()
  const truck = sim.cars.get(1)!
  truck.x = 399
  truck.committed = 1
  sim.step(0)
  assert.ok(!truck.path.includes(6))
  assert.equal(sim.traffic.get(truck.path[1])!.lanes.length, 1)
  assert.notEqual(truck.committed, 1)
})

test('an hourly restriction takes effect on the first step after saving at the boundary', () => {
  const { sim, city } = beforeTruckBan()
  const restored = new Simulation(city)
  restored.restore(JSON.parse(JSON.stringify(sim.save())))
  sim.step(0)
  restored.step(0)
  assert.ok(!sim.cars.get(1)!.path.includes(6))
  assert.deepEqual(restored.cars.get(1)!.path, sim.cars.get(1)!.path)
})
