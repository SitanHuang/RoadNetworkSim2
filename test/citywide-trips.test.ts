import assert from 'node:assert/strict'
import test from 'node:test'
import { DistrictTrips, districtCounts, districtModes } from '../src/core/district-trips.ts'

test('a citywide total counts arrivals once, including through journeys and local round trips', () => {
  const trips = new DistrictTrips(0)
  for (const mode of districtModes) {
    trips.record({ source: -5, destination: -8 }, mode)
    trips.record({ source: 2, destination: -5 }, mode)
    trips.record({ source: -5, destination: 2 }, mode)
    trips.record({ source: 2, destination: 2 }, mode)
    trips.record({ source: -5, destination: -8, purpose: 'Regional' }, mode)
  }
  trips.sample(60)
  trips.record({ source: 2, destination: 1 }, 'mixed')
  const { bins, totals } = trips.citywide(15, 1)
  assert.equal(bins.length, 1)
  for (const mode of districtModes) assert.equal(totals[mode], 4, mode)
  assert.deepEqual(bins[0].counts, totals)
})

test('rolling bins include their end minute, preserve quiet spans and cut off missing history', () => {
  const trips = new DistrictTrips(210)
  assert.equal(trips.citywide(60, 5).bins.length, 0)
  const trip = { source: 4, destination: 2 }
  trips.record(trip, 'walk')
  trips.sample(300)
  trips.record(trip, 'rail')
  trips.sample(360)
  trips.record(trip, 'rail')
  trips.sample(600)
  trips.sample(900)
  const { bins, totals, since, until } = trips.citywide(60, 5)
  assert.equal(since, 210)
  assert.equal(until, 900)
  assert.deepEqual(bins, [
    { since: 210, until: 300, counts: { ...districtCounts(), walk: 1 } },
    { since: 300, until: 600, counts: { ...districtCounts(), rail: 2 } },
    { since: 600, until: 900, counts: districtCounts() },
  ])
  assert.deepEqual(totals, { ...districtCounts(), walk: 1, rail: 2 })
  assert.equal(trips.citywide(10, 5).totals.walk, 0)
})

test('one day of citywide history survives reloads, incremental frames and resets', () => {
  const history = new DistrictTrips(0)
  const display = new DistrictTrips(0)
  const trip = { source: 1, destination: -2 }
  history.record(trip, 'car')
  history.sample(60)
  display.display(history.frame(0), true)
  assert.equal(display.citywide(1440, 60).totals.car, 1)
  history.record(trip, 'mixed')
  history.sample(120)
  history.sample(86460)
  display.display(history.frame(60), false)
  const view = display.citywide(1440, 60)
  assert.equal(view.bins.length, 24)
  assert.deepEqual(view.totals, { ...districtCounts(), mixed: 1 })
  const restored = DistrictTrips.restore(86460, structuredClone(history.save()))
  assert.deepEqual(view, restored.citywide(1440, 60))
  display.display(new DistrictTrips(86460).frame(0), true)
  assert.deepEqual(display.citywide(1440, 60).totals, districtCounts())
})
