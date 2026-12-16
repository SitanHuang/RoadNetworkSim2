import test from 'node:test'
import assert from 'node:assert/strict'
import { corridor } from './fixture.ts'
import { Graph } from '../src/core/routes.ts'
import { Random } from '../src/core/demand.ts'
import type { Trip } from '../src/core/demand.ts'
import type { City } from '../src/core/model.ts'
import { service } from '../src/transit/model.ts'
import type { Stop, Line } from '../src/transit/model.ts'
import { TransitSystem } from '../src/transit/system.ts'
import { nextDeparture, motion, progress, TransitNetwork } from '../src/transit/network.ts'
import { installTransit } from '../src/transit/scenario.ts'
import { metropolis } from '../src/city/scenarios.ts'

function stop(id: number, x: number, parking = 0): Stop {
  return { id, x, y: 0, name: String(id), parking }
}

function line(mode: Line['mode'] = 'metro', stops = [10, 11], id = 20): Line {
  return { ...service(id, 'Test', mode, stops), first: 0, headway: 120 }
}

function route(lines = [line()], stops = [stop(10, 0), stop(11, 1200)]): City {
  const city = corridor()
  city.transit = { stops, lines }
  return city
}

function system(city: City) {
  return new TransitSystem(city, new Graph(city))
}

const trip: Trip = { source: -1, destination: -4, origin: 1, target: 4, start: 0, purpose: 'Work' }
const choose = new Random(1)
choose.draw = () => 0

function advance(sim: TransitSystem, from: number, to: number, pending: Trip[] = []) {
  for (let t = from; t <= to; t++) sim.step(t, pending)
  return pending
}

test('empty plans do not change the car demand stream or random draws', () => {
  const sim = system(corridor()),
    rng = new Random(761)
  const trips = [trip]
  assert.equal(sim.assign(trips, rng), trips)
  assert.equal(rng.state, 761)
  assert.deepEqual(advance(sim, 0, 3600), [])
})

test('rail motion accelerates, cruises and decelerates even on short hops', () => {
  for (const d of [25, 2400]) {
    const duration = motion('metro', d)
    assert.equal(progress('metro', d, -1), 0)
    assert.equal(progress('metro', d, duration + 1), 1)
    assert.ok(Math.abs(progress('metro', d, duration * 0.5) - 0.5) < 1e-6)
    assert.ok(progress('metro', d, duration * 0.1) < 0.1)
    assert.ok(progress('metro', d, duration * 0.9) > 0.9)
    assert.ok(duration > d / (80 / 3.6))
  }
})

test('departure windows include midnight crossings and exclude the closing time', () => {
  const s = { ...line(), headway: 3600, first: 22 * 3600, last: 2 * 3600 }
  assert.equal(nextDeparture(s, 0), 0)
  assert.equal(nextDeparture(s, 1), 3600)
  assert.equal(nextDeparture(s, 2 * 3600), 22 * 3600)
  assert.equal(nextDeparture(s, 86400 + 3), 86400 + 3600)
})

test('travellers wait for the next train when the first departure is full', () => {
  const sim = system(route([{ ...line(), capacity: 1 }]))
  assert.deepEqual(sim.assign([trip, trip], choose), [])
  advance(sim, 0, 99)
  assert.equal(sim.state.totals.completed, 1)
  assert.equal(sim.state.counts[20].denied, 1)
  assert.deepEqual(sim.frame().history[0].byMode?.metro, { boarded: 1, denied: 1, waiting: 2 })
  assert.equal(sim.frame().queues[10], 1)
  advance(sim, 100, 220)
  assert.equal(sim.state.totals.completed, 2)
  assert.equal(sim.state.counts[20].wait, 120)
  assert.equal(sim.state.totals.lost, 0)
})

test('close stops allow a walking transfer with real waiting and egress', () => {
  const city = route(
    [line(), line('rail', [12, 13], 21)],
    [stop(10, 0), stop(11, 1200), stop(12, 1300), stop(13, 3600)],
  )
  city.nodes[3].x = 3600
  city.zones[1].polygon.forEach((p) => (p.x += 2400))
  const sim = system(city)
  const demand = { ...trip, destination: city.zones[1].id, purpose: 'Flight' }
  assert.deepEqual(sim.assign([demand], choose), [])
  advance(sim, 0, 170)
  assert.equal(sim.state.totals.completed, 0)
  assert.equal(sim.state.counts[21].boarded, 0)
  const resumed = system(city)
  resumed.restore(JSON.parse(JSON.stringify(sim.state)))
  advance(sim, 171, 600)
  advance(resumed, 171, 600)
  assert.deepEqual(resumed.state, sim.state)
  assert.equal(sim.state.totals.transfers, 1)
  for (const mode of ['metro', 'rail'] as const)
    assert.equal(
      sim.frame().history.reduce((n, sample) => n + sample.byMode![mode].boarded, 0),
      1,
    )
  assert.equal(sim.state.totals.completed, 1)
  assert.equal(sim.state.counts[20].boarded, 1)
  assert.equal(sim.state.counts[21].boarded, 1)
})

test('park and ride reserves the last space and waits for the actual car', () => {
  const city = route([line()], [stop(10, 1200, 1), stop(11, 4200)])
  city.nodes.push({ ...city.nodes[3], id: 5, x: 4200 })
  const demand = { ...trip, destination: -5, target: 5 }
  const sim = system(city)
  const road = sim.assign([demand, demand], choose)
  // The second passenger can walk 1.2 km to the station after the lot fills.
  assert.equal(road.length, 1)
  assert.equal(road[0].target, 4)
  assert.ok(road[0].parkRide)
  const walker = sim.state.queues[10][0]
  assert.equal(walker.parkingNode, undefined)
  assert.ok(walker.ready > 800)
  advance(sim, 0, 125)
  assert.equal(sim.state.counts[20].boarded, 0)
  sim.finish(road[0], 125, true)
  advance(sim, 126, 500)
  assert.equal(sim.state.counts[20].boarded, 1)
  assert.equal(sim.state.totals.drive, 1)
  assert.equal(sim.state.totals.completed, 1)
  assert.equal(sim.frame().parking[10], 1)
  advance(sim, 501, 1500)
  assert.equal(sim.state.totals.completed, 2)
  assert.equal(sim.state.totals.drive, 1)
  const failed = system(city)
  const [aborted] = failed.assign([demand], choose)
  failed.finish(aborted, 10, false)
  assert.equal(failed.state.totals.lost, 1)
  assert.equal(failed.frame().parking[10] ?? 0, 0)
})

test('buses enter the road network in both directions and dwell after each segment', () => {
  const sim = system(
    route([line('bus', [10, 12, 11])], [stop(10, 0), stop(11, 1200), stop(12, 400)]),
  )
  assert.deepEqual(sim.assign([trip], choose), [])
  const first = advance(sim, 0, 20)
  assert.equal(first.length, 2)
  const forward = first.find((t) => t.origin === 1)!
  assert.equal(forward.vehicle, 'bus')
  assert.equal(forward.target, 2)
  sim.finish(forward, 20, true)
  assert.equal(advance(sim, 21, 30).length, 0)
  const [next] = advance(sim, 31, 50)
  assert.equal(next.busRun, forward.busRun)
  assert.equal(next.origin, 2)
  assert.equal(next.target, 4)
  sim.finish(next, 80, true)
  advance(sim, 81, 100)
  assert.equal(sim.state.totals.completed, 1)
})

test('unroutable buses and closed stations do not divert trips', () => {
  const city = route([line('bus')])
  city.roads[0].oneWay = true
  assert.deepEqual(system(city).assign([trip], choose), [trip])
  const closed = route([{ ...line(), first: 7 * 3600 }])
  assert.deepEqual(system(closed).assign([trip], choose), [trip])
})

test('renaming a stop preserves journeys and deleting a line releases its passengers', () => {
  const city = route()
  const sim = system(city)
  sim.assign([trip], choose)
  advance(sim, 0, 10)
  const edit = structuredClone(city)
  edit.transit!.stops[0].name = 'New name'
  sim.replace(edit, new Graph(edit))
  assert.equal(sim.frame().runs.length, 2)
  sim.replace(corridor(), new Graph(corridor()))
  assert.equal(sim.state.totals.lost, 1)
  assert.equal(sim.frame().runs.length, 0)
})

test('Northmoor services use connected junctions and meet at a shared airport rail interchange', () => {
  const city = installTransit(metropolis())
  const network = new TransitNetwork(city, new Graph(city))
  assert.equal(network.lines.size, 3)
  assert.equal(network.issues.size, 0)
  const lines = city.transit!.lines
  const metro = lines.find((l) => l.mode === 'metro')!,
    rail = lines.find((l) => l.mode === 'rail')!
  assert.ok(metro.stops.some((id) => rail.stops.includes(id)))
  assert.ok(city.transit!.stops.some((s) => s.name === 'Skyport' && rail.stops.includes(s.id)))
})

test('rolling line counts include capacity denials and expire with each departure', () => {
  const sim = system(route([{ ...line(), capacity: 1 }]))
  sim.assign([trip, trip], choose)
  advance(sim, 0, 220)
  assert.deepEqual(sim.frame().activity[20][15], { seconds: 220, boarded: 2, denied: 1, wait: 120 })
  const resumed = system(route([{ ...line(), capacity: 1 }]))
  resumed.restore(JSON.parse(JSON.stringify(sim.state)))
  advance(resumed, 221, 900)
  assert.deepEqual(resumed.frame().activity[20][15], {
    seconds: 900,
    boarded: 1,
    denied: 0,
    wait: 120,
  })
  assert.equal(resumed.frame().activity[20][60].boarded, 2)
  advance(resumed, 901, 1020)
  assert.equal(resumed.frame().activity[20][15].boarded, 0)
  assert.equal(resumed.state.counts[20].boarded, 2)
})

test('line counters begin at the first observed step and survive a timetable change', () => {
  const sim = system(route())
  sim.step(43200, [])
  sim.step(43242, [])
  assert.equal(sim.frame().activity[20][60].seconds, 42)
  const next = route([{ ...line(), headway: 180 }])
  sim.replace(next, new Graph(next))
  sim.step(43300, [])
  assert.equal(sim.frame().activity[20][60].seconds, 100)
  const state = JSON.parse(JSON.stringify(sim.state))
  delete state.activity
  state.counts[20].boarded = 800
  sim.restore(state)
  assert.equal(sim.frame().activity[20][60].seconds, 0)
  sim.step(43301, [])
  sim.step(43331, [])
  assert.deepEqual(sim.frame().activity[20][60], { seconds: 30, boarded: 0, denied: 0, wait: 0 })
  assert.equal(sim.frame().counts[20].boarded, 800)
})

test('rolling line cutoffs use the same boundary for fractional ticks across midnight', async () => {
  const { activityFrame, expireActivity } = await import('../src/transit/activity.ts')
  const { state } = system(route())
  const departure = 79674 * 0.4
  state.counts[20].boarded = 4
  state.activity[20] = {
    since: departure,
    samples: [
      [departure, 0, 0, 0],
      [departure, 1, 0, 0],
      [departure + 1, 3, 0, 0],
    ],
  }
  state.now = 81924 * 0.4
  const totals = activityFrame(state)[20]
  assert.equal(totals[15].seconds, 900)
  assert.equal(totals[15].boarded, 1)
  assert.equal(totals[60].boarded, 4)
  state.now = departure + 86400
  expireActivity(state, state.now)
  assert.equal(state.activity[20].samples.length, 1)
  assert.equal(activityFrame(state)[20][1440].boarded, 1)
})
