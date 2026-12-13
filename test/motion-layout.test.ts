import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation, dt } from '../src/core/simulation.ts'
import { corridor } from './fixture.ts'

test('drivers crossing into an occupied lane move once per tick in either road order', () => {
  for (const reverse of [false, true]) {
    const city = corridor()
    if (reverse) city.roads.reverse()
    const sim = new Simulation(city, 0, 123)
    for (const origin of [1, 2])
      sim.request({ origin, target: 4, source: 8, destination: 9, start: 0, purpose: 'Work' })
    sim.step(0)
    const entering = sim.cars.get(1)!,
      ahead = sim.cars.get(2)!
    Object.assign(entering, { x: 399, speed: 8, committed: 0 })
    Object.assign(ahead, { x: 100, speed: 9 })
    const distance = entering.distance
    sim.step(0)
    assert.deepEqual(
      sim.traffic.get(6)!.lanes[0].map((c) => c.id),
      [2, 1],
    )
    assert.ok(entering.distance - distance > dt * 7 && entering.distance - distance < dt * 9)
    assert.ok(ahead.x > 100 + dt * 8 && ahead.x < 100 + dt * 10)
  }
})
test('restored drivers keep trip settings and matching motion through several crossings', () => {
  const original = new Simulation(corridor(), 0, 312)
  original.request({
    origin: 1,
    target: 4,
    source: 8,
    destination: 9,
    start: 0,
    purpose: 'Work',
    vehicle: 'service',
  })
  original.step(0)
  const restored = new Simulation(corridor())
  restored.restore(JSON.parse(JSON.stringify(original.save())))
  for (let i = 0; i < 235; i++) {
    original.step(0)
    restored.step(0)
  }
  assert.ok(restored.cars.get(1)!.approach)
  assert.deepEqual(restored.cars.get(1), original.cars.get(1))
})
