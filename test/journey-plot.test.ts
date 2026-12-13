import assert from 'node:assert/strict'
import test from 'node:test'
import { DistrictTrips, districtModes } from '../src/core/district-trips.ts'
import { journeyPlot } from '../src/ui/journey-plot.ts'

const trip = { source: -2, destination: 1 }

test('mode charts distinguish missing history, a quiet interval and a partial period', () => {
  const trips = new DistrictTrips(0)
  assert.match(journeyPlot(trips, 60, 'all'), /next full minute/)
  trips.sample(60)
  assert.match(journeyPlot(trips, 60, 'all'), /1 of 60 min recorded/)
  trips.record(trip, 'walk')
  trips.sample(61 * 60)
  const chart = journeyPlot(trips, 180, 'share')
  assert.match(chart, /5 min bars/)
  assert.match(chart, /first interval/i)
  assert.match(chart, /100%/)
  assert.equal(chart.match(/data-counts=/g)?.length, 13)
})

test('mode selectors keep zero modes accessible and rescale the plot to one mode', () => {
  const trips = new DistrictTrips(0)
  trips.record(trip, 'walk')
  trips.record(trip, 'mixed')
  trips.sample(60)
  const stacked = journeyPlot(trips, 15, 'all')
  for (const mode of districtModes)
    assert.ok(stacked.includes('data-action="journey-mode/' + mode + '"'))
  assert.match(stacked, /50\.0%/)
  assert.equal(stacked.match(/class="journey-segment"/g)?.length, 2)
  const single = journeyPlot(trips, 15, 'mixed')
  assert.equal(single.match(/class="journey-segment"/g)?.length, 1)
  assert.match(single, /Mixed · 1 min bars/)
  assert.doesNotMatch(single, /NaN|Infinity/)
  const empty = journeyPlot(trips, 15, 'rail')
  assert.doesNotMatch(empty, /NaN|Infinity|class="journey-segment"/)
})

test('a full day uses 24 complete intervals even when no one arrives', () => {
  const trips = new DistrictTrips(0)
  trips.sample(86400)
  const chart = journeyPlot(trips, 1440, 'share')
  assert.match(chart, /60 min bars/)
  assert.equal(chart.match(/data-counts=/g)?.length, 24)
  assert.doesNotMatch(chart, /NaN|Infinity|first interval/i)
})

test('traffic filters also limit the legend and share denominator while preserving the chosen mode', () => {
  const trips = new DistrictTrips(0)
  trips.record(trip, 'mixed')
  trips.record(trip, 'walk')
  trips.record({ source: -1, destination: -2 }, 'car')
  trips.sample(60)
  const plot = journeyPlot(trips, 15, 'mixed', 'inbound')
  for (const scope of ['all', 'internal', 'inbound', 'outbound', 'through'])
    assert.ok(plot.includes('data-action="journey-scope/' + scope + '"'))
  assert.match(plot, /journey-scope\/inbound" class="on"/)
  assert.match(plot, /Mixed · 1 min bars/)
  assert.match(plot, /50\.0%/)
  assert.match(plot, /data-counts="0 0 0 0 0 1 0 0 0 1"/)
  assert.equal(plot.match(/class="journey-segment"/g)?.length, 1)
  assert.doesNotMatch(journeyPlot(trips, 15, 'share', 'outbound'), /NaN|Infinity|journey-segment/)
})

test('older histories explain a missing split and leave the All filter available', () => {
  const trips = DistrictTrips.restore(60, {
    since: 0,
    until: 60,
    samples: [{ time: 60, entries: [-64, 1, -31, 1, 96, 1, 97, 1] }],
    pending: [],
  })
  const old = journeyPlot(trips, 15, 'all', 'through')
  assert.match(old, /journey-scope\/all/)
  assert.match(old, /earlier|older/i)
  assert.doesNotMatch(old, /data-counts/)
  trips.sample(120)
  const split = journeyPlot(trips, 15, 'all', 'through')
  assert.match(split, /1 of 15 min recorded/)
  assert.match(split, /earlier|older/i)
  assert.match(journeyPlot(trips, 15, 'all'), /2 of 15 min recorded/)
})

test('journey bars identify their mode, count and share and reuse the legend swatches', () => {
  const trips = new DistrictTrips(0)
  for (const mode of districtModes) trips.record(trip, mode)
  trips.sample(60)
  for (const selection of ['all', 'share'] as const) {
    const chart = journeyPlot(trips, 60, selection)
    for (const mode of districtModes) {
      assert.equal(chart.split('data-journey="' + mode + '"').length - 1, 2)
    }
    assert.match(chart, /Private car · 1 · 10.0%/)
    assert.match(chart, /url\(#journey-mixed\)/)
  }
})
