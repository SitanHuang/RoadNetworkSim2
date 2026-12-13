import test from 'node:test'
import assert from 'node:assert/strict'
import { reach } from '../src/city/reach.ts'
import { Simulation } from '../src/core/simulation.ts'
import { Catchment } from '../src/ui/catchment.ts'
import { corridor } from './fixture.ts'

test('a destination snapshot discounts car access, charges the fee and keeps non-drivers with walking access', () => {
  const city = corridor()
  city.mobility = { availability: 40, parkingFee: 5, valueOfTime: 20 }
  const [home, work] = city.zones
  const sim = new Simulation(city)
  const report = () => new Catchment(city.zones, work.id, sim.time, reach(city, sim, work))
  const before = report()
  assert.equal(before.trips.get(home.id)!.car, 108 + 15 + 210 + 900)
  assert.equal(before.coverage().best, 2000)
  before.minutes = 15
  assert.equal(before.coverage().car, 0)
  city.walk = { enabled: true, paths: [] }
  assert.equal(report().coverage().best, 5000)
  work.parkingSpaces = 0
  assert.equal(report().coverage().car, 0)
  assert.equal(report().coverage().best, 5000)
  assert.equal(before.trips.get(home.id)!.car, 1233)
})
