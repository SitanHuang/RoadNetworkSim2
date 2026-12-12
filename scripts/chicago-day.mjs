// node --experimental-strip-types scripts/chicago-day.mjs [hours] [seed] [checkpoint directory]
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { scenario } from '../src/city/examples.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { prepare } from '../src/city/prepare.ts'
import { Random } from '../src/core/demand.ts'
import { dt } from '../src/core/simulation.ts'

const minutes = Math.round(60 * Number(process.argv[2] ?? 24))
const seed = Number(process.argv[3] ?? 7331)
const output = process.argv[4]
const checkpoints = new Map([
  ['12:00', 'noon'],
  ['18:30', 'rush'],
  ['20:45', 'match'],
])
assert.ok(Number.isSafeInteger(minutes) && minutes > 0, 'Pass a positive duration in hours.')
assert.ok(Number.isSafeInteger(seed), 'Pass an integer seed.')

const round = (n) => Math.round(n * 100) / 100
const mean = (total, n) => (n ? round(total / n) : null)
const sum = (rows, field) => rows.reduce((s, r) => s + r[field], 0)
const print = (row) => console.log(JSON.stringify(row))
const quantile = (values, p) =>
  values.length ? round(values.sort((a, b) => a - b)[Math.ceil(p * values.length) - 1]) : null
const clock = (time) =>
  [Math.floor(time / 3600), Math.floor(time / 60) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')

function results(seconds, totals) {
  const { elapsed, platformTime, ...journeys } = totals
  assert.equal(journeys.arrived, seconds.length)
  return {
    ...journeys,
    roadMeanMin: mean(
      seconds.reduce((sum, t) => sum + t, 0),
      60 * seconds.length,
    ),
    roadP90Min: quantile(
      seconds.map((t) => t / 60),
      0.9,
    ),
    transitMeanMin: mean(elapsed, 60 * journeys.transitArrived),
    waitMeanMin: mean(platformTime, 60 * journeys.transitArrived),
  }
}

const start = performance.now()
const plan = scenario('chicago')
// Drive the normal 30-minute preparation from the same step loop as the rest
// of the day, so that both random streams can be set before the first trip.
const game = prepare({ ...plan, minutes: 0 })
const { city, sim } = game
const initial = sim.save()
const incidents = new Random(seed ^ 0x1a5d328)
initial.seed = seed >>> 0
initial.incidents.exposure = -Math.log(1 - incidents.draw())
initial.hazards = incidents.state
sim.restore(initial)
const transit = sim.transit.state
const walk = sim.walk.state
const setup = performance.now()
print({
  type: 'city',
  node: process.version,
  seed,
  minutes,
  start: clock(sim.time),
  warmup: plan.minutes,
  scale: game.scale,
  roads: city.roads.length,
  zones: city.zones.length,
  stops: city.transit.stops.length,
  lines: city.transit.lines.length,
  setupMs: round(setup - start),
})

const durations = []
const tripTimes = []
const allTimes = []
const minuteStats = []
const links = [...sim.traffic.values()].map((t) => ({ t, exits: 0, stopped: 0 }))
const failures = new Map()
sim.observeTrip = (trip, arrival) => {
  if (trip.busRun || trip.parkRide) return
  if (arrival === undefined) {
    const edge = trip.path?.[0]
    const key = edge ? sim.traffic.get(edge).edge.road.name : 'Before entry'
    failures.set(key, (failures.get(key) ?? 0) + 1)
  } else {
    tripTimes.push(arrival - trip.start)
    allTimes.push(arrival - trip.start)
  }
}

function totals() {
  const { chosen, drive, completed, lost, transfers, elapsed, platformTime } = transit.totals
  const counts = Object.values(transit.counts)
  // The starter has no buses. A car en route to a station already counts as
  // one transit journey, so omit its road leg from the mode totals.
  const driving = Object.keys(transit.driving).length
  const roadInProgress = sim.cars.size + sim.pending.length - driving
  return {
    road: sim.completed + sim.failed + roadInProgress,
    arrived: sim.completed,
    failed: sim.failed,
    transit: chosen,
    parkRide: drive,
    transitArrived: completed,
    lost,
    transfers,
    elapsed,
    platformTime,
    boarded: sum(counts, 'boarded'),
    denied: sum(counts, 'denied'),
    walk: walk.totals.chosen,
    walkArrived: walk.totals.completed,
    crashes: sim.incidents.next - 1,
  }
}

function sample() {
  const s = sim.history.samples.at(-1)
  assert.equal(s.active, sim.cars.size)
  let waiting = 0,
    onFoot = transit.walking.length
  for (const queue of Object.values(transit.queues)) {
    for (const rider of queue) {
      if (rider.ready <= sim.time) waiting++
      else onFoot++
    }
  }
  const onboard = transit.runs.reduce((n, r) => n + r.riders.length, 0)
  const { chosen, completed, lost } = transit.totals
  const riders = chosen - completed - lost
  assert.equal(riders, waiting + onFoot + onboard + Object.keys(transit.driving).length)
  assert.equal(walk.totals.chosen, walk.totals.completed + walk.walkers.length)
  let tail = 0
  for (const car of sim.cars.values()) tail = Math.max(tail, sim.time - car.start)
  for (const link of links) {
    link.stopped += link.t.queue
    link.exits += link.t.flow
  }
  return {
    time: clock(sim.time),
    cars: s.active,
    stopped: s.stopped,
    pending: s.pending,
    speed: round(s.speed),
    oldestMin: round(tail / 60),
    trains: transit.runs.length,
    onboard,
    waiting,
    riders,
    walking: walk.walkers.length,
    heapMB: round(process.memoryUsage().heapUsed / 1e6),
  }
}

let previous = totals()
let windowStart = setup
let from = 0
for (let minute = 1; minute <= minutes; minute++) {
  const begin = performance.now()
  for (let i = 0; i < 60 / dt; i++) game.step()
  if (output) recordRoadStats(game)
  const ms = performance.now() - begin
  durations.push(ms)
  const current = sample()
  minuteStats.push(current)
  const id = checkpoints.get(current.time)
  if (output && id)
    writeFileSync(
      join(output, 'chicago-' + id + '.json.gz'),
      gzipSync(JSON.stringify(game.save()), { level: 9 }),
    )
  if (minute % 15 && minute !== minutes) continue

  const cumulative = totals()
  const delta = Object.fromEntries(
    Object.entries(cumulative).map(([key, n]) => [key, n - previous[key]]),
  )
  const wall = performance.now() - windowStart
  print({
    type: 'interval',
    minute,
    ...current,
    ...results(tripTimes, delta),
    wallSec: round(wall / 1000),
    realtime: round(((minute - from) * 60000) / wall),
    p95Ms: quantile(durations.slice(from), 0.95),
  })
  previous = cumulative
  tripTimes.length = 0
  from = minute
  windowStart = performance.now()
}

const wall = performance.now() - setup
const top = (rows, key, n = 6) => [...rows].sort((a, b) => b[key] - a[key]).slice(0, n)
const peak = {}
for (const key of Object.keys(minuteStats[0]).slice(1)) {
  const row = top(minuteStats, key, 1)[0]
  peak[key] = { time: row.time, value: row[key] }
}
const roadRank = (key) =>
  top(links, key).map(({ t, exits, stopped }) => ({
    name: t.edge.road.name,
    edge: t.edge.id,
    exits,
    stopped,
    at: t.edge.to.id,
    x: t.edge.to.x,
    y: t.edge.to.y,
    cross: [...new Set(sim.graph.outgoing.get(t.edge.to.id).map((e) => e.road.name))].filter(
      (name) => name !== t.edge.road.name,
    ),
  }))
print({
  type: 'day',
  ...results(allTimes, totals()),
  wallSec: round(wall / 1000),
  realtime: round((minutes * 60000) / wall),
  p95Ms: quantile(durations, 0.95),
  peak,
  losses: sim.losses.counts,
  failedRoads: Object.fromEntries([...failures].sort((a, b) => b[1] - a[1]).slice(0, 10)),
  mostExits: roadRank('exits'),
  mostStopped: roadRank('stopped'),
})
for (const line of city.transit.lines) {
  const { boarded, denied, wait, departures, peak } = transit.counts[line.id]
  print({
    type: 'line',
    name: line.name,
    boarded,
    denied,
    departures,
    peak,
    capacity: line.capacity,
    waitMin: mean(wait, 60 * boarded),
  })
}
