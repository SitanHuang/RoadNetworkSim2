import test from 'node:test'
import { Game } from '../src/city/game.ts'
import assert from 'node:assert/strict'
import { Random, Demand } from '../src/core/demand.ts'
import { Graph } from '../src/core/routes.ts'
import type { Use } from '../src/core/model.ts'
import { EventCalendar, defaults, fraction, day, weekday } from '../src/events/calendar.ts'
import { service } from '../src/transit/model.ts'
import { corridor } from './fixture.ts'

function town(use: Use) {
  const city = corridor()
  city.zones[1].use = use
  city.calendar = defaults()
  return city
}

function fixture(use: Use, flow: number, now = 0) {
  const city = town(use)
  const site = city.zones[1]
  const calendar = new EventCalendar(city, new Graph(city))
  calendar.begin(now)
  const regular = calendar.regular(site, flow)
  return { city, calendar, regular, site }
}

test('arrivals and departures integrate to the requested volume across uneven steps', () => {
  for (const outbound of [false, true]) {
    const wave = { outbound, start: 157, duration: 7200 }
    let integral = 0
    for (let time = 0; time < 8000; time += 17) integral += fraction(wave, time, 17)
    assert.ok(Math.abs(integral - 1) < 1e-10)
    assert.equal(fraction(wave, 0, 1), 0)
    assert.equal(fraction(wave, 8000, 1), 0)
  }
  const last = fraction({ outbound: false, start: 0, duration: 7200 }, 3600, 3600)
  assert.ok(last > 0.62 && last < 0.82)
})

test('flight banks and normal airport demand share one daily budget in each direction', () => {
  const { regular, calendar } = fixture('airport', 2000)
  const waves = calendar.timeline(0, day)
  assert.equal(waves.length, 6)
  assert.ok(regular > 0 && regular < 2000)
  for (const direction of [true, false]) {
    const sum = waves.filter((w) => w.outbound === direction).reduce((n, w) => n + w.volume, 0)
    assert.ok(Math.abs(regular + sum - 2000) < 0.001)
  }
})

test('school waves occur on weekdays and the weekend has less routine school traffic', () => {
  const friday = fixture('school', 1200)
  const saturday = fixture('school', 1200, day)
  assert.equal(weekday(0), 'Fri')
  assert.equal(weekday(day), 'Sat')
  assert.equal(friday.calendar.timeline(0, day).length, 2)
  assert.equal(saturday.calendar.timeline(day, day).length, 0)
  assert.ok(saturday.regular < friday.regular)
})

test('an empty stadium hosts a fixture and turnout responds to access and local population', () => {
  const city = town('stadium')
  const site = city.zones[1]
  site.occupied = 0
  site.capacity = 40000
  const volume = () => {
    const calendar = new EventCalendar(city, new Graph(city))
    calendar.begin(0)
    calendar.regular(site, 0)
    const [a, b] = calendar.timeline(0, day)
    assert.equal(a.volume, b.volume)
    assert.ok(a.volume <= site.capacity)
    return a.volume
  }
  const small = volume()
  city.zones[0].occupied = 60000
  const large = volume()
  assert.ok(large > small && small > 0)
  city.transit = {
    stops: [
      { id: 12, x: 0, y: 0, name: 'Home', parking: 0 },
      { id: 13, x: 1200, y: 0, name: 'Gate', parking: 0 },
    ],
    lines: [service(14, 'Express', 'metro', [12, 13])],
  }
  assert.ok(volume() > large)
})

test('a weekly visitor departure from a fixed district crosses midnight without extra trips', () => {
  const city = town('office')
  const [home, site] = city.zones
  city.calendar!.bookings.push({
    id: 10,
    name: 'Night shift',
    home: home.id,
    site: site.id,
    start: day - 1800,
    volume: 600,
    duration: 1200,
    stay: 3600,
    repeat: 'weekly',
    direction: 'both',
  })
  const calendar = new EventCalendar(city, new Graph(city))
  calendar.begin(day)
  const crossing = calendar.timeline(day, day)
  assert.equal(crossing.length, 1)
  assert.equal(crossing[0].start, day + 3000)
  assert.equal(crossing[0].outbound, true)
  assert.equal(calendar.timeline(7 * day, day * 2).length, 2)
  let count = 0
  calendar.generate(day + 3000, 1200, 1, new Random(112), (a, b, outbound, purpose) => {
    assert.equal(a, home)
    assert.equal(b, site)
    assert.ok(outbound)
    assert.equal(purpose, 'Event')
    count++
  })
  assert.ok(count > 510 && count < 690)
})

test('disabled automatic calendars preserve normal demand and the random stream', () => {
  const city = town('airport')
  city.calendar!.intensity = 0
  const calendar = new EventCalendar(city, new Graph(city))
  const rng = new Random(321)
  calendar.begin(0)
  assert.equal(calendar.regular(city.zones[1], 450), 450)
  assert.deepEqual(calendar.timeline(0, 2 * day), [])
  calendar.generate(7 * 3600, day, 1, rng, () => assert.fail('Unexpected wave'))
  assert.equal(rng.state, 321)
})

test('automatic trips flow through Demand with endpoints and a reproducible seed', () => {
  const city = town('stadium')
  city.zones[1].occupied = 0
  function sample() {
    const demand = new Demand(city, new Graph(city))
    const [wave] = demand.forecast(0).timeline(0, day)
    return demand.generate(wave.start, wave.duration, 1, new Random(619))
  }
  const a = sample()
  assert.ok(a.length > 50)
  assert.ok(a.every((t) => t.source === city.zones[0].id && t.destination === city.zones[1].id))
  assert.deepEqual(a, sample())
})

test('road edits during a match affect access and future crowds but do not sell more tickets for the current game', () => {
  const city = town('stadium')
  const site = city.zones[1]
  site.occupied = 0
  site.capacity = 40000
  city.zones[0].occupied = 60000
  const game = new Game(city, 18 * 3600)
  const match = (g: Game, offset = 0) =>
    g.sim.demand
      .forecast(g.sim.time)
      .timeline(g.sim.time + offset, 6 * 3600)
      .find((w) => w.title === 'Final whistle')!
  const original = match(game)
  game.step()
  game.edit((c) => {
    c.roads.at(-1)!.lanes = 3
  })
  const saved = Game.load(structuredClone(game.save()))
  const revised = match(saved)
  assert.ok(revised.road > original.road)
  assert.equal(revised.volume, original.volume)
  assert.ok(match(saved, day * 7).volume > original.volume)
  game.undo(false)
  assert.equal(match(game).volume, original.volume)
})
