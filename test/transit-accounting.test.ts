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
