import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { develop } from '../src/city/growth.ts'
import { Graph } from '../src/core/routes.ts'
import { Demand } from '../src/core/demand.ts'

test('developed frontage creates street-side lots with access on the associated road', () => {
  const c = corridor()
  c.zones = []
  develop(c, c.roads)
  const d = new Demand(c, new Graph(c))
  for (const z of c.zones) {
    const lots = d.lots.get(z.id)
    assert.ok(lots.length >= 4)
    assert.ok(lots.every((l) => l.road === z.frontage))
    assert.ok(d.driveways.get(z.id).length)
  }
  assert.ok(d.lots.get(c.zones[0].id)[0].y * d.lots.get(c.zones[1].id)[0].y < 0)
})

import { Simulation, dt } from '../src/core/simulation.ts'

test('vehicles enter from driveways and stop at a downstream driveway on the same street', () => {
  const sim = new Simulation(corridor(), 0, 2)
  sim.request({
    source: 8,
    destination: 9,
    origin: 1,
    target: 2,
    start: 0,
    purpose: 'Work',
    entry: { edge: 5, x: 110 },
    exit: { edge: 5, x: 270 },
  })
  sim.step(0)
  assert.ok([...sim.cars.values()][0].x >= 110)
  for (let t = dt; t < 35; t += dt) sim.step(0)
  assert.equal(sim.completed, 1)
  assert.ok(Math.abs(sim.history.distance - 160) < 0.01)
})
test('a blocked driveway queues vehicles off street rather than inserting them on top of a leader', () => {
  const sim = new Simulation(corridor(), 0, 2)
  for (let i = 0; i < 3; i++)
    sim.request({
      source: 8,
      destination: 9,
      origin: 1,
      target: 4,
      start: 0,
      purpose: 'Work',
      entry: { edge: 5, x: 120 },
      exit: { edge: 7, x: 220 },
    })
  sim.step(0)
  assert.equal(sim.pending.length, 2)
  for (let t = dt; t < 180; t += dt) sim.step(0)
  assert.equal(sim.completed, 3)
})
