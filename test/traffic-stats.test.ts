import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/city/game.ts'
import { analytics, chart } from '../src/ui/stats.ts'
import { corridor } from './fixture.ts'

function sampleCity() {
  const game = new Game(corridor(), 0)
  const h = game.sim.history
  for (let minute = 1; minute <= 20; minute++) {
    const time = minute * 60
    const trip = {
      start: time - 20,
      delay: 10,
      distance: 100,
      purpose: 'Work',
      source: 8,
      destination: 9,
    }
    if (minute === 4) h.finish({ ...trip, purpose: 'School' }, time)
    if (minute === 16) for (let i = 0; i < 10; i++) h.finish(trip, time)
    if (minute === 20) h.finish({ ...trip, start: time - 100, delay: 65 }, time)
    h.sample(time, 0, new Map())
  }
  return game
}

test('period statistics pool road arrivals, including minutes with unequal counts', () => {
  const game = sampleCity()
  const report = analytics(game, 15, 'p90')
  assert.ok(report.includes('<span>Delay</span><b>15</b>'))
  assert.ok(report.includes('<span>P90 trip</span><b>20</b>'))
  assert.ok(report.includes('Work') && !report.includes('School'))
  assert.ok(analytics(game, 60, 'delay').includes('School'))
})

test('minutes without arrivals leave gaps in delay and travel time plots', () => {
  const rows = sampleCity().sim.history.samples
  for (const metric of ['delay', 'p90'] as const) {
    const plot = chart(rows, metric, 318, 100)
    assert.equal(plot.match(/width="2.6"/g)?.length, 3)
    assert.ok(!plot.includes('NaN'))
  }
  assert.equal(chart(rows, 'arrivals', 318, 100).match(/width="2.6"/g)?.length, 20)
})

test('pinned delay and P90 compare the same periods after saving and loading', () => {
  const game = sampleCity()
  game.pinBaseline(60)
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  const h = restored.sim.history
  h.finish(
    { start: 1200, delay: 15, distance: 100, purpose: 'Work', source: 8, destination: 9 },
    1260,
  )
  h.sample(1260, 0, new Map())
  const report = analytics(restored, 15, 'p90')
  assert.match(report, /P90 trip<\/span><b>60<\/b><small>s<\/small><em class="bad">\+40\.0</)
  assert.equal(restored.baselineTrips?.[60].p90, 20)
})
