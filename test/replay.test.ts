import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Simulation } from '../src/core/simulation.ts'

test('controlled trials keep driver traits stable and report lost trips', () => {
  const sim = new Simulation(corridor(), 28800, 5)
  const arrivals = new Map<number, number | undefined>()
  sim.observeTrip = (trip, t) => arrivals.set(trip.trial!.id, t)
  const trip = {
    source: 8,
    destination: 9,
    origin: 1,
    target: 4,
    start: 28800,
    purpose: 'Work',
    vehicle: 'car' as const,
  }
  sim.request({ ...trip, trial: { id: 19, profile: 2, style: 0.3 } })
  sim.request({ ...trip, target: -1, trial: { id: 20, profile: 1, style: 0.8 } })
  sim.step(1, true)
  assert.equal(sim.cars.get(19)?.profile, 2)
  assert.ok(Math.abs(sim.cars.get(19)!.gap - 1.53) < 1e-6)
  for (let i = 0; i < 600; i++) sim.step(1, true)
  assert.ok(arrivals.get(19)! > 28800)
  assert.equal(arrivals.get(20), undefined)
  assert.equal(arrivals.size, 2)
  assert.equal(sim.completed, 1)
})

test('loading partway through a minute preserves its demand and subsequent random draws', () => {
  const city = corridor()
  const live = new Simulation(city, 7 * 3600, 7)
  for (let i = 0; i < 70; i++) live.step(5)
  const restored = new Simulation(city)
  restored.restore(JSON.parse(JSON.stringify(live.save())))
  for (let i = 0; i < 80; i++) {
    live.step(5)
    restored.step(5)
  }
  assert.equal(restored.rng.state, live.rng.state)
  assert.deepEqual(
    JSON.parse(JSON.stringify(restored.save())),
    JSON.parse(JSON.stringify(live.save())),
  )
})
