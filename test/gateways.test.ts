import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'
import { Random } from '../src/core/demand.ts'

test('external connections carry through traffic even with no local development', () => {
  const c = corridor()
  c.zones = []
  c.nodes[0].gateway = { name: 'West', inbound: 0, outbound: 0, through: 600 }
  c.nodes[3].gateway = { name: 'East', inbound: 0, outbound: 0, through: 0 }
  const sim = new Simulation(c, 8 * 3600, 123)
  const trips = sim.demand.generate(sim.time, 3600, 1, new Random(23))
  assert.ok(trips.length > 500 && trips.length < 700)
  assert.ok(trips.every((t) => t.purpose === 'Through' && t.origin === 1 && t.target === 4))
  for (let i = 0; i < 1500; i++) sim.step()
  assert.ok(sim.completed > 50)
  assert.ok(sim.history.pairs['-1/-4'] > 50)
})
test('the commuter direction reverses between morning and evening', () => {
  const c = corridor()
  c.nodes[0].gateway = { name: 'Suburbs', inbound: 900, outbound: 40, through: 0 }
  const sim = new Simulation(c)
  for (const [hour, purpose] of [
    [8, 'Inbound'],
    [17.5, 'Outbound'],
  ]) {
    const trips = sim.demand.generate(hour * 3600, 3600, 1, new Random(77))
    assert.ok(trips.filter((t) => t.purpose === purpose).length > 700)
    assert.equal(trips.filter((t) => t.purpose === 'Through').length, 0)
  }
})
