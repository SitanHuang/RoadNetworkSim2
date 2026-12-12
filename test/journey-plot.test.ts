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
