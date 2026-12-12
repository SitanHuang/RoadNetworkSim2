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

test('gateway scopes partition each mode by its endpoints, including same-district journeys', () => {
  const trips = new DistrictTrips(0)
  for (const mode of districtModes) {
    trips.record({ source: 2, destination: 2 }, mode)
    for (let i = 0; i < 2; i++) trips.record({ source: -5, destination: 2 }, mode)
    for (let i = 0; i < 3; i++) trips.record({ source: 2, destination: -8 }, mode)
    for (let i = 0; i < 4; i++) trips.record({ source: -5, destination: -8 }, mode)
    trips.record({ source: -5, destination: -8, purpose: 'Regional' }, mode)
  }
  trips.sample(60)
  trips.sample(120)
  const expected = { all: 10, internal: 1, inbound: 2, outbound: 3, through: 4 }
  for (const scope of Object.keys(expected) as (keyof typeof expected)[]) {
    const { totals, bins } = trips.citywide(15, 1, scope)
    for (const mode of districtModes)
      assert.equal(totals[mode], expected[scope], scope + ' ' + mode)
    assert.deepEqual(bins[0].counts, totals)
    assert.deepEqual(bins[1].counts, districtCounts())
  }
  assert.equal(trips.totals(-5, 15).outbound.mixed, 6)
  assert.equal(trips.totals(-8, 15).inbound.mixed, 7)
  assert.deepEqual(trips.totals(0, 15).outbound, districtCounts())
})

test('through counts survive a mid-minute save, incremental frames and day rollover', () => {
  const history = new DistrictTrips(0)
  const display = new DistrictTrips(0)
  history.record({ source: -1, destination: -2 }, 'mixed')
  history.sample(60)
  display.display(structuredClone(history.frame(0)), true)
  history.record({ source: -1, destination: -2 }, 'truck')
  const loaded = DistrictTrips.restore(90, JSON.parse(JSON.stringify(history.save())))
  assert.equal(loaded.citywide(15, 1, 'through').totals.truck, 0)
  loaded.record({ source: -1, destination: 3 }, 'truck')
  loaded.sample(120)
  display.display(structuredClone(loaded.frame(60)), false)
  assert.deepEqual(display.citywide(15, 1, 'through').totals, {
    ...districtCounts(),
    mixed: 1,
    truck: 1,
  })
  assert.equal(display.citywide(15, 1, 'inbound').totals.truck, 1)
  loaded.sample(86460)
  display.display(loaded.frame(120), false)
  assert.deepEqual(display.citywide(1440, 60, 'through').totals, { ...districtCounts(), truck: 1 })
})

test('older endpoint totals are retained without treating unknown through journeys as zero', () => {
  // Either one through trip and one internal trip, or one in each direction.
  const ambiguous = [-64, 1, -31, 1, 96, 1, 97, 1]
  const trips = DistrictTrips.restore(90, {
    since: 0,
    until: 60,
    samples: [{ time: 60, entries: ambiguous }],
    pending: [
      [-64, 1],
      [-31, 1],
      [96, 1],
      [97, 1],
    ],
  })
  assert.equal(trips.citywide(60, 1).totals.car, 2)
  assert.equal(trips.citywide(60, 1, 'through').bins.length, 0)
  trips.sample(120)
  const resumed = DistrictTrips.restore(120, structuredClone(trips.save()))
  resumed.record({ source: -1, destination: -2 }, 'car')
  resumed.sample(180)
  const view = new DistrictTrips(0)
  view.display(resumed.frame(0), true)
  assert.equal(view.citywide(60, 1).totals.car, 5)
  for (const scope of ['internal', 'inbound', 'outbound', 'through'] as const) {
    assert.equal(view.citywide(60, 1, scope).since, 120)
    assert.equal(view.citywide(60, 1, scope).bins.length, 1)
    assert.equal(view.citywide(60, 1, scope).totals.car, scope === 'through' ? 1 : 0)
  }
})

test('older local history is still classified after the last gateway minute', () => {
  const local = { time: 120, entries: [64, 3, 97, 3] }
  const snapshot = { since: 0, until: 120, pending: [], samples: [local] }
  const trips = DistrictTrips.restore(120, snapshot)
  assert.equal(trips.citywide(15, 1, 'internal').since, 0)
  assert.equal(trips.citywide(15, 1, 'internal').totals.car, 3)
  const mixed = DistrictTrips.restore(120, {
    ...snapshot,
    samples: [{ time: 60, entries: [-64, 1, -31, 1, 96, 1, 97, 1] }, local],
  })
  assert.equal(mixed.citywide(15, 1, 'internal').since, 60)
  assert.equal(mixed.citywide(15, 1, 'internal').totals.car, 3)
})

test('a minute needs just one extra count per mode with through traffic', () => {
  const trips = new DistrictTrips(0)
  for (let n = 0; n < 1000; n++) trips.record({ source: -1, destination: -2 }, 'car')
  trips.record({ source: 1, destination: 2 }, 'walk')
  trips.sample(60)
  assert.equal(trips.save().samples[0].entries.length, 2 * (2 + 2 + 1))
  assert.equal(trips.citywide(1, 1, 'through').totals.car, 1000)
  assert.equal(trips.citywide(1, 1).totals.car, 1000)
})
