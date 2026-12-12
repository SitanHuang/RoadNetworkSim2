import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/city/game.ts'
import { defaults, day, fraction, type Wave } from '../src/events/calendar.ts'
import { peakRate, releaseMinutes } from '../src/events/profile.ts'
import { corridor } from './fixture.ts'

function stadium(start = 16 * 3600) {
  const city = corridor()
  city.zones[1].use = 'stadium'
  city.calendar = defaults()
  return new Game(city, start)
}

function release(game: Game, date = 0) {
  const { demand, time } = game.sim
  return demand
    .forecast(time)
    .timeline(day * date, day)
    .find((w) => w.title === 'Final whistle')!
}

function choose(game: Game, groups: 1 | 2 | 3) {
  game.edit((city) => {
    city.calendar!.releaseGroups = { 9: groups }
  })
}

function distribution(wave: Wave) {
  let total = 0,
    mean = 0,
    peak = 0,
    at = 0
  for (let s = 0; s < wave.duration; s++) {
    const portion = fraction(wave, wave.start + s, 1)
    total += portion
    mean += (s + 0.5) * portion
    if (portion > peak) {
      peak = portion
      at = s
    }
  }
  return { total, mean, peak: peak * wave.volume * 3600, at }
}

test('post-match activities spread the same trips and change only the automatic departure curve', () => {
  const game = stadium()
  const baseline = release(game)
  const arrivals = game.sim.demand.forecast(game.sim.time).timeline(0, day)[0]
  const first = distribution(baseline)
  let previous = Infinity
  for (const groups of [1, 2, 3] as const) {
    choose(game, groups)
    const wave = release(game)
    const measured = distribution(wave)
    const peak = peakRate(wave)
    assert.equal(wave.volume, baseline.volume)
    assert.equal(wave.start, baseline.start)
    assert.equal(wave.duration, releaseMinutes(groups) * 60)
    assert.equal(wave.duration, 3600 + (groups - 1) * 1200)
    assert.ok(Math.abs(measured.total - 1) < 1e-10)
    assert.ok(Math.abs(measured.mean - first.mean - (groups - 1) * 600) < 1e-5)
    assert.ok(peak.rate < previous)
    assert.ok(Math.abs(peak.rate - measured.peak) < 0.01)
    assert.ok(Math.abs(peak.time - wave.start - measured.at) <= 1)
    previous = peak.rate
    assert.deepEqual(game.sim.demand.forecast(game.sim.time).timeline(0, day)[0], arrivals)
    assert.equal(fraction(wave, wave.start + wave.duration, 119), 0)
    assert.ok(
      Math.abs(
        fraction(wave, wave.start, 1199) - fraction(baseline, baseline.start, 1199) / groups,
      ) < 1e-10,
    )
  }
})

test('the release plan stays editable until the first departure pass, then survives edits, reload and undo', () => {
  const time = release(stadium()).start
  const game = stadium(time - 2)
  game.step()
  choose(game, 3)
  const scheduled = release(game)
  assert.equal(scheduled.duration, 6000)
  for (let i = 0; i < 5; i++) game.step()
  choose(game, 1)
  assert.deepEqual(release(game), scheduled)
  assert.equal(release(game, 7).duration, 3600)
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(release(loaded), scheduled)
  game.undo()
  assert.equal(release(game, 7).duration, 6000)
  game.undo()
  assert.equal(release(game, 7).duration, 3600)
  assert.deepEqual(release(game), scheduled)
})

test('a standard departure cannot be restarted by scheduling activities during its tail', () => {
  const time = release(stadium()).start
  const game = stadium(time + 3000)
  game.step()
  choose(game, 3)
  assert.equal(release(game).duration, 3600)
  assert.equal(release(game, 7).duration, 6000)
})

test('booking start and duration at the stadium are independent of match settings', () => {
  const game = stadium()
  game.edit((c) =>
    c.calendar!.bookings.push({
      id: 10,
      name: 'Evening tour',
      site: 9,
      start: 78000,
      duration: 2400,
      stay: 0,
      volume: 200,
      direction: 'out',
      repeat: 'once',
    }),
  )
  const booking = () =>
    game.sim.demand
      .forecast(game.sim.time)
      .timeline(0, day)
      .find((w) => w.booking === 10)!
  const before = booking()
  choose(game, 3)
  assert.deepEqual(booking(), before)
  assert.equal(peakRate(before).rate, ((200 * 3600) / 2400) * 2.109375)
})

test('a paused save from before release settings cannot revive a finished match', () => {
  const start = release(stadium()).start
  const old = stadium(start + 70 * 60)
  old.step()
  const save = structuredClone(old.save())
  delete save.simulation.attendance.released
  const restored = Game.load(save)
  choose(restored, 3)
  const calendar = restored.sim.demand.forecast(restored.sim.time)
  assert.equal(calendar.timeline(restored.sim.time, 1800).length, 0)
  assert.ok(calendar.nextRelease(9, restored.sim.time, 1)!.start >= day)
})
