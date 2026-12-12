import { addRoad } from '../src/core/network.ts'
import { calendarPanel } from '../src/events/ui.ts'
import { expectedStarts } from '../src/events/profile.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { MatchVisits } from '../src/events/visits.ts'
import { Random } from '../src/core/demand.ts'
import { Game } from '../src/city/game.ts'
import { FrameWriter, applyFrame } from '../src/runtime/frames.ts'
import { corridor } from './fixture.ts'

const fixture = { venue: 9, whistle: 75000 }
const arrival = { source: 8, destination: 9, purpose: 'Event', fixture }
const parking = { stop: 21, until: 90000 }

test('the same home, parking and mode are drawn once each and only for the same match', () => {
  const crowd = new MatchVisits()
  crowd.open(fixture, 0)
  crowd.open({ ...fixture, venue: 10 }, 0)
  crowd.arrive(arrival, 'mixed', parking)
  crowd.arrive({ ...arrival, source: 100 }, 'car')
  crowd.arrive({ ...arrival, source: 101 }, 'walk')
  crowd.arrive({ ...arrival, source: 102 }, 'metro')
  crowd.arrive({ ...arrival, source: 103 }, 'taxi')
  crowd.arrive({ ...arrival, destination: 10, fixture: { ...fixture, venue: 10 } }, 'rail')
  const rng = new Random(15)
  const draws = crowd.release(fixture, 1, rng).sort((a, b) => a.home - b.home)
  assert.deepEqual(draws, [
    { home: 8, plan: { mode: 'park', ...parking } },
    { home: 100, plan: { mode: 'car' } },
    { home: 101, plan: { mode: 'walk' } },
    { home: 102, plan: { mode: 'transit' } },
    { home: 103, plan: { mode: 'taxi' } },
  ])
  assert.equal(crowd.release(fixture, 1, rng).length, 0)
  assert.equal(crowd.release({ ...fixture, venue: 10 }, 1, rng).length, 1)
  crowd.arrive({ ...arrival, source: 9, destination: 8 }, 'mixed')
  assert.equal(crowd.summary(9)?.returned, 1)
  assert.equal(crowd.summary(9)?.requested, 5)
  crowd.open({ ...fixture, whistle: fixture.whistle + 86400 }, 0)
  crowd.arrive(arrival, 'car')
  assert.equal(crowd.summary(9)?.arrived, 0)
})

test('stochastic thinning follows the remaining share and survives a save between draws', () => {
  const crowd = new MatchVisits()
  crowd.open(fixture, 0.25)
  const rng = new Random(71)
  for (let i = 0; i < 10000; i++) crowd.arrive({ ...arrival, source: i + 100 }, 'car')
  const first = crowd.release(fixture, 0.25, rng)
  assert.ok(first.length > 2300 && first.length < 2700)
  const next = MatchVisits.restore(JSON.parse(JSON.stringify(crowd.save())))
  const copy = new Random(rng.state)
  const second = crowd.release(fixture, 1 / 3, rng)
  assert.ok(second.length > 2300 && second.length < 2700)
  assert.deepEqual(next.release(fixture, 1 / 3, copy), second)
  const all = [...first, ...second, ...next.release(fixture, 1, copy)]
  assert.equal(new Set(all.map((t) => t.home)).size, 10000)
  assert.equal(next.summary(9)?.missing, 0.25)
})

function stadium() {
  const city = corridor()
  city.zones[1].use = 'stadium'
  city.zones[1].occupied = 0
  return city
}

test('an observed empty stadium produces no phantom drivers, but a late start has estimated returns', () => {
  const game = new Game(stadium(), 0)
  const [a, b] = game.sim.demand.forecast(0).timeline(0, 86400)
  const matches = game.sim.matches
  const draw = (time: number, dt: number) =>
    game.sim.demand
      .generate(time, dt, 1, new Random(199), undefined, matches)
      .filter((t) => t.purpose === 'Event')
  const inward = draw(a.start, a.duration)
  assert.ok(inward.length > 50)
  assert.deepEqual(inward[0].fixture, { venue: 9, whistle: b.start })
  assert.equal(draw(b.start, b.duration).length, 0)
  const old = new Game(stadium(), b.start)
  const estimated = old.sim.demand
    .generate(b.start, b.duration, 1, new Random(199), undefined, old.sim.matches)
    .filter((t) => t.purpose === 'Event')
  assert.ok(estimated.length > 50)
  assert.equal(old.sim.matches.summary(9)?.estimated, estimated.length)
})

test('the display receives only visit counts and the worker retains visitors across layout edits', () => {
  const game = new Game(stadium(), 74000)
  game.sim.matches.open(fixture, 0)
  game.sim.matches.arrive(arrival, 'car')
  game.sim.matches.arrive(arrival, 'mixed', parking)
  game.edit((city) => (city.roads[0].lanes = 2))
  const frame = new FrameWriter().write(game)
  assert.doesNotMatch(JSON.stringify(frame.matchCounts), /home|until/)
  const display = new Game(stadium())
  applyFrame(display, structuredClone(frame))
  assert.equal(display.sim.matches.summary(9)?.arrived, 2)
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  assert.deepEqual(
    restored.sim.matches.release(fixture, 1, new Random(2)),
    game.sim.matches.release(fixture, 1, new Random(2)),
  )
})

test('a partial start estimates only the missed part of the inward wave', () => {
  const { sim } = new Game(stadium())
  const [wave, release] = sim.demand.forecast(0).timeline(0, 86400)
  const mid = wave.start + 3600
  const rng = new Random(42)
  for (const trip of sim.demand.generate(mid, 3600, 1, rng, undefined, sim.matches))
    if (trip.fixture) sim.matches.arrive(trip, 'car')
  const record = sim.matches.summary(9)!
  assert.equal(record.missing, 0.3125)
  const trips = sim.demand
    .generate(release.start, 3600, 1, rng, undefined, sim.matches)
    .filter((t) => t.purpose === 'Event')
  assert.ok(record.estimated > 0)
  assert.equal(record.requested, record.arrived)
  assert.equal(trips.length, record.arrived + record.estimated)
})

test('late arrivals leave once even after a pause, housing replacement or programme cancellation', () => {
  const [, wave] = new Game(stadium()).sim.demand.forecast(0).timeline(0, 86400)
  const fixture = wave.fixture!
  for (const disabled of [false, true]) {
    const city = stadium()
    city.zones[0].id = 12
    if (disabled) city.calendar = { intensity: 1, disabled: [9], bookings: [] }
    const { sim } = new Game(city)
    sim.matches.open(fixture, 0)
    const draw = (t: number, scale = 1) =>
      sim.demand
        .generate(t, 2, scale, new Random(71), undefined, sim.matches)
        .filter((t) => t.fixture)
    const end = fixture.whistle + 3600
    draw(end - 2)
    sim.matches.arrive({ ...arrival, fixture }, 'car')
    assert.deepEqual(draw(end, 0), [])
    const [trip] = draw(end + 2)
    assert.equal(trip.destination, 12)
    assert.equal(trip.commute?.mode, 'car')
    assert.deepEqual(draw(end + 4), [])
  }
})

test('the last 15 minutes use the remaining crowd and exclude empty venues', () => {
  const { sim } = new Game(stadium())
  const [, wave] = sim.demand.forecast(0).timeline(0, 86400)
  const record = sim.matches.open(wave.fixture!, 0)
  const time = wave.start + wave.duration - 900
  assert.equal(expectedStarts(wave, time, 900, record), 0)
  sim.matches.arrive({ ...arrival, fixture: wave.fixture }, 'walk')
  assert.equal(expectedStarts(wave, time, 900, record), 1)
  sim.matches.release(wave.fixture!, 1, new Random(9))
  assert.equal(expectedStarts(wave, time, 900, record), 0)
})

test('suppressed trips during an observed arrival wave are not estimated later', () => {
  const { sim } = new Game(stadium())
  const [wave, out] = sim.demand.forecast(0).timeline(0, 86400)
  const draw = (time: number, dt: number, scale: number) =>
    sim.demand.generate(time, dt, scale, new Random(7), undefined, sim.matches)
  draw(wave.start, wave.duration, 0)
  assert.equal(draw(out.start, out.duration, 1).filter((t) => t.purpose === 'Event').length, 0)
})

test('a walking spectator counts only on arrival at each end of the trip', () => {
  const city = stadium()
  city.walk = { enabled: true, share: 2, paths: [] }
  const { sim } = new Game(city, 0)
  sim.matches.open(fixture, 0)
  sim.demand.generate = (time) =>
    time === 0 ? [{ ...arrival, start: 0, origin: 1, target: 4 }] : []
  sim.step(0)
  assert.equal(sim.walk.active, 1)
  const record = sim.matches.summary(9)!
  assert.equal(record.arrived, 0)
  while (sim.time < 1800) sim.step(0)
  assert.equal(record.byMode.walk, 1)
  const [{ plan }] = sim.matches.release(fixture, 1, new Random(4))
  sim.demand.generate = (time) =>
    time === 1800
      ? [
          {
            ...arrival,
            source: 9,
            destination: 8,
            start: 1800,
            origin: 4,
            target: 1,
            commute: plan,
          },
        ]
      : []
  while (sim.time < 3600) sim.step(0)
  assert.equal(record.returned, 1)
  assert.equal(sim.walk.totals.completed, 2)
})

test('switching the programme on after a cancelled match does not create a crowd', () => {
  const [wave, out] = new Game(stadium()).sim.demand.forecast(0).timeline(0, 86400)
  const city = stadium()
  city.calendar = { intensity: 0, disabled: [], bookings: [] }
  const first = new Game(city, wave.start)
  first.sim.demand.generate(wave.start, 2, 1, new Random(71), undefined, first.sim.matches)
  const game = Game.load(JSON.parse(JSON.stringify(first.save())))
  game.edit((c) => (c.calendar!.intensity = 1))
  const { sim } = game
  assert.equal(
    sim.demand.generate(out.start, out.duration, 1, new Random(71), undefined, sim.matches).length,
    0,
  )
})

test('the match report distinguishes active and lost returns after programme cancellation', () => {
  const game = new Game(stadium(), fixture.whistle)
  const { sim } = game
  sim.matches.open(fixture, 0)
  for (let i = 0; i < 3; i++) sim.matches.arrive(arrival, 'car')
  sim.matches.release(fixture, 1, new Random(2))
  game.edit((city) => (city.calendar = { intensity: 1, bookings: [], disabled: [9] }))
  const home = {
    source: 9,
    destination: 8,
    origin: 4,
    target: 1,
    start: fixture.whistle,
    purpose: 'Event',
    fixture,
  }
  sim.matches.arrive(home, 'car')
  sim.pending.push(home)
  const frame = new FrameWriter().write(game)
  const display = new Game(game.city, fixture.whistle)
  applyFrame(display, structuredClone(frame))
  const panel = calendarPanel(display, 9)
  assert.match(panel, /Recorded visits/)
  assert.match(panel, /1 travelling/)
  assert.match(panel, /1 failed/)
  assert.doesNotMatch(panel, /cal\/groups/)
})

test('a parked spectator leaves from the same side after a save and road split', () => {
  const city = stadium()
  const game = new Game(city)
  const { sim } = game
  const [, wave] = sim.demand.forecast(0).timeline(0, 86400)
  sim.matches.open(wave.fixture!, 0)
  const exit = { edge: -7, x: 40 }
  sim.matches.arrive({ ...arrival, fixture: wave.fixture, exit, target: 3 }, 'car')
  const before = game.save()
  game.edit((c) =>
    addRoad(
      c,
      [
        { x: 1000, y: 0 },
        { x: 1000, y: -200 },
      ],
      'street',
    ),
  )
  const loaded = Game.load(JSON.parse(JSON.stringify(game.save())))
  for (const run of [loaded, Game.load(JSON.parse(JSON.stringify(before)))]) {
    const { sim } = run
    const trips = sim.demand.generate(
      wave.start,
      wave.duration,
      1,
      new Random(91),
      undefined,
      sim.matches,
    )
    const ride = trips.find((trip) => trip.fixture)!
    assert.ok(ride.entry)
    assert.ok(ride.entry.edge < 0)
    assert.equal(ride.origin, -1)
    assert.equal(ride.entry.x, 40)
    assert.equal(sim.graph.edges.get(ride.entry.edge)?.from.id, 4)
    if (run === loaded) assert.notEqual(ride.entry.edge, -7)
    else assert.equal(ride.entry.edge, -7)
  }
})

test('a removed parking entrance is counted as missing access instead of a new starting point', () => {
  const game = new Game(stadium())
  const { sim } = game
  const [, wave] = sim.demand.forecast(0).timeline(0, 86400)
  sim.matches.open(wave.fixture!, 0)
  sim.matches.arrive(
    { ...arrival, fixture: wave.fixture, exit: { edge: -7, x: 60 }, target: 3 },
    'car',
  )
  game.edit((c) => {
    c.roads.pop()
  })
  const [ride] = sim.demand.generate(
    wave.start,
    wave.duration,
    1,
    new Random(91),
    undefined,
    sim.matches,
  )
  assert.equal(ride.entry, undefined)
  assert.equal(ride.origin, -1)
  sim.pending.push(ride)
  sim.step(0)
  assert.equal(sim.cars.size, 0)
  assert.equal(sim.failed, 1)
})

test('a return from a gate retains the arrival node, while a taxi has no parked vehicle', () => {
  const visits = new MatchVisits()
  visits.open(fixture, 0)
  visits.arrive({ ...arrival, target: 4 }, 'car')
  visits.arrive({ ...arrival, target: 4, exit: { edge: 7, x: 40 } }, 'taxi')
  const out = visits.release(fixture, 1, new Random(1))
  assert.deepEqual(out.find((t) => t.plan.mode === 'car')?.parked, { origin: 4 })
  assert.equal(out.find((t) => t.plan.mode === 'taxi')?.parked, undefined)
})

test('a car at a known driveway may use another home entrance but cannot change its starting point', () => {
  const { sim } = new Game(stadium(), 0)
  const entry = { edge: -7, x: 140 }
  sim.request({
    origin: -1,
    target: 1,
    entry,
    exit: { edge: 5, x: 10 },
    source: 9,
    destination: 8,
    fixture,
    purpose: 'Event',
    start: 0,
    vehicle: 'car',
    commute: { mode: 'car' },
  })
  sim.step(0)
  const [car] = sim.cars.values()
  assert.deepEqual(car.entry, entry)
  assert.equal(car.exit, undefined)
  assert.deepEqual(car.path, [-7, -6, -5])
})

function parkedAtDriveway() {
  const city = stadium()
  city.zones[1].polygon = city.zones[1].polygon.map((p) => ({ x: p.x - 100, y: -p.y }))
  const game = new Game(city)
  const { sim } = game
  const [, wave] = sim.demand.forecast(0).timeline(0, 86400)
  const exit = sim.demand.driveways.get(9)![0]
  sim.matches.open(wave.fixture!, 0)
  sim.matches.arrive({ ...arrival, fixture: wave.fixture, exit, target: 3 }, 'car')
  const release = () =>
    sim.demand
      .generate(wave.start, wave.duration, 1, new Random(71), undefined, sim.matches)
      .find((t) => t.fixture)!
  return { game, exit, release }
}

test('temporary closure and undo preserve the parked address, even while waiting for a gap', () => {
  for (const pending of [true, false]) {
    const { game, exit, release } = parkedAtDriveway()
    const { sim } = game
    if (pending) sim.request(release())
    game.edit((city) => (city.roads[2].closed = true))
    game.undo()
    const trip = pending ? sim.pending[0] : release()
    assert.deepEqual(trip.entry, exit)
  }
})

test('a former driveway cannot admit a parked car onto a highway or bridge', () => {
  for (const pending of [true, false]) {
    for (const change of [
      { kind: 'highway' },
      { bridge: true },
      { oneWay: true },
      { closed: true },
    ]) {
      const { game, release } = parkedAtDriveway()
      const { sim } = game
      if (pending) sim.request(release())
      game.edit((city) => Object.assign(city.roads[2], change))
      if (!pending) sim.request(release())
      sim.step(0)
      assert.equal(sim.cars.size, 0)
      assert.equal(sim.failed, 1)
    }
  }
})

test('the display groups parked cars by exit direction and gate, separately from station parking', () => {
  const { game, exit } = parkedAtDriveway()
  const { sim } = game
  const current = sim.matches.summary(9)!
  const incoming = { ...arrival, fixture: { venue: 9, whistle: current.whistle } }
  sim.matches.arrive({ ...incoming, exit }, 'car')
  sim.matches.arrive({ ...incoming, exit: { edge: 7, x: 100 } }, 'car')
  sim.matches.arrive({ ...incoming, target: 4 }, 'car')
  sim.matches.arrive(incoming, 'mixed', parking)
  const display = new Game(game.city)
  const writer = new FrameWriter()
  applyFrame(display, structuredClone(writer.write(game)))
  const html = calendarPanel(display, 9)
  assert.match(html, /Parked at venue · 4/)
  assert.match(html, /focus\/7/)
  assert.match(html, /W → 3/)
  assert.match(html, /E → 4/)
  assert.match(html, /node-id\/4/)
  sim.matches.release(incoming.fixture, 1, new Random(5))
  assert.doesNotMatch(calendarPanel(game, 9), /Parked at venue/)
})
