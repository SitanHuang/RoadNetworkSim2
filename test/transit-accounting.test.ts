import test from 'node:test'
import assert from 'node:assert/strict'
import type { Trip } from '../src/core/demand.ts'
import { Game } from '../src/city/game.ts'
import { corridor } from './fixture.ts'
import { service } from '../src/transit/model.ts'
import { transitStats, journeySummary } from '../src/transit/stats.ts'

function town() {
  const city = corridor()
  const stops = [0, 400, 1200].map((x) => ({
    id: city.next++,
    x,
    y: 0,
    parking: 0,
    name: 'Stop ' + x,
  }))
  const line = service(
    city.next++,
    'B1',
    'bus',
    stops.map((s) => s.id),
  )
  line.headway = 60
  line.first = 0
  city.transit = { stops, lines: [line] }
  return new Game(city, 0)
}
const trip: Trip = {
  source: -1,
  destination: -4,
  origin: 1,
  target: 4,
  start: 0,
  purpose: 'Work',
  vehicle: 'car',
}
const choose = { state: 1, draw: () => 0 }

test('modal shares count people once and exclude freight and bus movements', () => {
  const game = town()
  const sim = game.sim.transit
  sim.assign([trip], choose)
  const taxi = { ...trip, vehicle: 'taxi' } as const
  sim.finish(taxi, 160, true)
  sim.finish({ ...trip, vehicle: 'truck', purpose: 'Delivery' }, 100, true)
  sim.finish({ ...trip, vehicle: 'service' }, 80, true)
  sim.finish({ ...trip, vehicle: 'bus', busRun: 65535 }, 80, true)
  sim.finish(trip, 60, false)
  game.sim.pending.push(trip, { ...trip, parkRide: 23 }, { ...trip, vehicle: 'bus', busRun: 56 })
  const summary = journeySummary(game)
  assert.equal(summary.started, 4)
  assert.equal(summary.active, 2)
  assert.equal(summary.completed, 1)
  assert.equal(summary.lost, 1)
  assert.equal(summary.transitShare, 25)
  assert.equal(summary.mean, 160)
  assert.match(transitStats(game), /25.0%/)
  game.sim.walk.totals.chosen = 4
  game.sim.walk.totals.completed = 3
  game.sim.walk.totals.elapsed = 900
  const combined = journeySummary(game)
  assert.equal(combined.started, 8)
  assert.equal(combined.active, 3)
  assert.equal(combined.completed, 4)
  assert.equal(combined.transitShare, 12.5)
  assert.equal(combined.mean, 265)
})

test('boarding surges extend terminal dwell and service metrics separate walking, waiting and riding', () => {
  const game = town()
  const sim = game.sim.transit
  sim.assign(Array(16).fill(trip), choose)
  const calls: Trip[] = []
  for (let i = 0; i < 10; i++) sim.step(i, calls)
  assert.ok(!calls.some((t) => t.origin === 1))
  for (let i = 10; i <= 40; i++) sim.step(i, calls)
  const loaded = calls.find((t) => t.origin === 1)!
  assert.equal(loaded.start, 21)
  sim.finish(loaded, 81, true)
  for (let i = 82; i <= 101; i++) sim.step(i, calls)
  const second = calls.find((t) => t.busRun === loaded.busRun && t.origin === 2)!
  sim.finish(second, 200, true)
  sim.step(200, calls)
  const f = sim.frame()
  assert.equal(f.totals.completed, 16)
  assert.equal(f.totals.elapsed, 16 * 200)
  assert.equal(f.totals.platformTime, 16 * 21)
  assert.equal(f.totals.walkingTime, 0)
})

test('holding at an intermediate stop limits short departure gaps after a delayed bus', () => {
  function headway(hold: boolean) {
    const game = town()
    game.edit((city) => {
      city.transit!.lines[0].hold = hold
    })
    const sim = game.sim.transit
    const pending: Trip[] = []
    for (let i = 0; i < 100; i++) sim.step(i, pending)
    const [a, b] = pending.filter((t) => t.origin === 1)
    sim.finish(a, 100, true)
    sim.finish(b, 110, true)
    for (let i = 111; i <= 200; i++) sim.step(i, pending)
    const times = pending.filter((t) => t.origin === 2).map((t) => t.start)
    const [stats] = Object.values(sim.state.counts)
    return { gap: times[1] - times[0], short: stats.short, held: stats.held }
  }
  assert.deepEqual(headway(false), { gap: 10, short: 1, held: 0 })
  assert.deepEqual(headway(true), { gap: 48, short: 0, held: 38 })
})

test('Statistics uses the selected interval for service totals and keeps cumulative figures separate', () => {
  const game = town()
  const sim = game.sim.transit
  const id = game.city.transit!.lines[0].id
  sim.step(0, [])
  sim.state.now = 1200
  sim.state.activity[id].samples = [
    [60, 0, 0, 0],
    [300, 18, 5, 360],
    [301, 20, 8, 420],
  ]
  Object.assign(sim.state.counts[id], {
    boarded: 24,
    denied: 10,
    wait: 900,
    peak: 42,
    departures: 38,
  })
  sim.display(structuredClone(sim.frame()))
  const recent = transitStats(game, 15)
  assert.match(recent, /Service reliability · 15m/)
  assert.match(recent, /<td>4<\/td><td>2<\/td><td>2.0 min<\/td>/)
  assert.match(recent, /Passenger journeys · all time/)
  assert.match(recent, /since opening/i)
  assert.match(recent, /42 \/ 70/)
  assert.match(recent, /<td>38<\/td>/)
  const full = transitStats(game, 60)
  assert.match(full, /Service reliability · 1h/)
  assert.match(full, /<td>24<\/td><td>10<\/td><td>0.6 min<\/td>/)
  assert.match(full, /20m/)
})

test('an older save has no service window until observations begin', () => {
  const game = town()
  const id = game.city.transit!.lines[0].id
  game.sim.transit.state.counts[id].boarded = 184
  const save = JSON.parse(JSON.stringify(game.save()))
  delete save.simulation.transit.activity
  delete save.simulation.transit.observations
  const loaded = Game.load(save)
  const old = transitStats(loaded, 60)
  assert.match(old, /<td>—<\/td><td>—<\/td><td>—<\/td>/)
  assert.doesNotMatch(old, /<td>184<\/td>/)
  loaded.sim.transit.step(10, [])
  loaded.sim.transit.step(40, [])
  assert.match(transitStats(loaded, 60), /<td>0<\/td><td>0<\/td><td>—<\/td>/)
})

test('late buses retain the dispatch timetable across edits to running estimates, saves and worker frames', async () => {
  const { FrameWriter, applyFrame } = await import('../src/runtime/frames.ts')
  const game = town()
  const display = Game.load(structuredClone(game.save()))
  const sim = game.sim.transit
  const id = game.city.transit!.lines[0].id
  const pending: Trip[] = []
  for (let i = 0; i < 100; i++) sim.step(i, pending)
  const [a, b] = pending.filter((t) => t.origin === 1)
  const offset = sim.network.patterns.get(id)!.offsets[1]
  sim.finish(a, 100, true)
  sim.finish(b, 110, true)
  sim.network.patterns.get(id)!.offsets[1] = 2000
  for (let i = 111; i <= 200; i++) sim.step(i, pending)
  const mean = Math.round((Math.abs(115 - offset) + Math.abs(125 - 60 - offset)) / 2)
  const markup = transitStats(game, 15)
  assert.match(markup, /Short gaps/)
  assert.ok(markup.includes('<td>' + mean + ' s</td>'))
  assert.match(markup, /100.0%/)
  const loaded = Game.load(structuredClone(game.save()))
  assert.equal(transitStats(loaded, 15), markup)
  applyFrame(display, structuredClone(new FrameWriter().write(game)))
  assert.equal(transitStats(display, 15), markup)
  sim.step(1200, pending)
  assert.ok(!transitStats(game, 15).includes('<td>' + mean + ' s</td>'))
  assert.ok(transitStats(game, 60).includes('<td>' + mean + ' s</td>'))
})

test('timing reports average absolute errors over timed departures and tolerate untimed older runs', async () => {
  const { observeTiming, periodTiming } = await import('../src/transit/survey.ts')
  const game = town()
  const state = game.sim.transit.state
  const line = game.city.transit!.lines[0].id
  state.now = 60
  observeTiming(state, line, 90)
  observeTiming(state, line, 30, false)
  state.now = 120
  observeTiming(state, line, 30, true)
  observeTiming(state, line, undefined, false)
  assert.deepEqual(periodTiming(state, 120, 15)[line], { calls: 3, error: 150, gaps: 3, short: 1 })
  assert.deepEqual(periodTiming(state, 960, 15)[line], { calls: 1, error: 90, gaps: 2, short: 1 })
  assert.equal(periodTiming(state, 1020, 15)[line], undefined)
})

test('a timetable is saved mid-run and excluded from display frames', () => {
  const game = town()
  game.sim.transit.step(0, [])
  const restored = Game.load(JSON.parse(JSON.stringify(game.save())))
  const { state, network } = restored.sim.transit
  for (const run of state.runs) {
    const pattern = network.patterns.get(run.line * run.direction)!
    assert.deepEqual(run.timetable, pattern.offsets)
  }
  assert.equal(state.runs.length, 2)
  for (const run of restored.sim.transit.frame().runs) assert.equal('timetable' in run, false)
})

test('office return diagnostics separate claims by outward mode from completed trips', () => {
  const game = new Game(corridor(), 0)
  const { counts } = game.sim.commutes
  counts.available = 45
  counts.matched.park = 16
  counts.matched.walk = 4
  counts.unmatched = 5
  const report = transitStats(game)
  assert.match(report, /Office returns/)
  assert.match(report, /80\.0%/)
  assert.match(report, /Park and ride<\/td><td[^>]*>16/)
  assert.match(report, /45 arrivals remain/)
})
