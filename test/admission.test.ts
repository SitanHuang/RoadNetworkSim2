import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/core/simulation.ts'
import { corridor } from './fixture.ts'

function waiting() {
  const sim = new Simulation(corridor(), 0, 42)
  const trip = { source: 8, destination: 9, origin: 1, target: 4, purpose: 'Work', start: 0 }
  for (let i = 0; i < 12; i++) sim.request(trip)
  sim.step(0)
  assert.equal(sim.pending.length, 11)
  return sim
}

function searches(sim: Simulation) {
  const route = sim.graph.route.bind(sim.graph)
  let n = 0
  sim.graph.route = (...args) => {
    n++
    return route(...args)
  }
  return () => n
}

test('entry queues retain their routes through traffic samples and saved games', () => {
  const original = waiting()
  const restored = new Simulation(corridor())
  restored.restore(JSON.parse(JSON.stringify(original.save())))
  for (const sim of [original, restored]) {
    const count = searches(sim)
    for (let i = 0; i < 30; i++) sim.step(0)
    assert.ok(sim.pending.length > 0)
    assert.equal(count(), 0)
    assert.equal(sim.pending.length + sim.cars.size, 12)
  }
  assert.equal(JSON.stringify(original.save()), JSON.stringify(restored.save()))
})

test('a closure invalidates the waiting route before the next admission', () => {
  const sim = waiting()
  const city = corridor()
  city.roads[1].closed = true
  sim.replace(city)
  for (let i = 0; i < 5; i++) sim.step(0)
  assert.equal(sim.cars.size, 0)
  assert.equal(sim.pending.length, 0)
  assert.equal(sim.failed, 12)
})

test('waiting drivers reconsider affected paths when a lane is blocked', () => {
  const sim = waiting()
  const count = searches(sim)
  sim.block(6, 0, 80, 180, 'Works')
  for (let i = 0; i < 5; i++) sim.step(0)
  assert.equal(count(), 11)
})
