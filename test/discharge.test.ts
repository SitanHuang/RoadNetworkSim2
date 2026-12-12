import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'

test('opposing through movements on green may discharge together in parallel lanes', () => {
  const c = corridor()
  c.nodes[1].control = 'signal'
  for (const r of c.roads) r.lanes = 2
  const sim = new Simulation(c, 0, 10)
  for (const origin of [1, 3, 1, 3])
    sim.request({
      source: 8,
      destination: 9,
      origin,
      target: origin === 1 ? 3 : 1,
      start: 0,
      purpose: 'Work',
    })
  sim.step(0)
  assert.equal(sim.cars.size, 4)
  for (const car of sim.cars.values()) {
    car.x = 399
    car.speed = 6
  }
  sim.step(0)
  assert.equal(sim.traffic.get(5)!.exits, 2)
  assert.equal(sim.traffic.get(-6)!.exits, 2)
  assert.ok(sim.traffic.get(6)!.lanes.every((l) => l.length === 1))
})
