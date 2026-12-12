import { periodSurvey } from '../src/transit/survey.ts'
import { matchActivity } from '../src/city/active-journeys.ts'
import { admissionSeconds } from '../src/core/entry-queues.ts'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { defaults } from '../src/events/calendar.ts'
import { peakRate } from '../src/events/profile.ts'
import { checkpoint } from '../src/city/checkpoint.ts'
import { recordRoadStats } from '../src/city/road-history.ts'
import { service } from '../src/transit/model.ts'
import { dt } from '../src/core/simulation.ts'

const early = process.argv[2] === '--early'
const preset = early ? 'noon' : 'match'
const data = await readFile(`src/presets/chicago-${preset}.json.gz`, 'base64')

const parts = early ? ['noon'] : ['noon', 'rush', 'match']
const demand = await Promise.all(
  parts.map((name) => readFile(`src/presets/chicago-demand-${name}.json.gz`, 'base64')),
)

const departures = process.argv[2] === '--departures'
const minutes = departures ? 180 : 105
const save = departures || early ? undefined : process.argv[2]

function shuttle(game, city, venue) {
  const plan = city.transit
  const station = plan.stops.find((stop) => stop.name === 'Roosevelt/State')
  const gates = game.sim.demand.gates
    .get(venue.id)
    .map((id) => game.sim.graph.nodes.get(id))
    .sort((a, b) => a.y - b.y)
  const ids = gates.map(({ x, y }, i) => {
    const id = city.next++
    plan.stops.push({ x, y, id, name: 'Museum Campus ' + (i + 1), parking: 0 })
    return id
  })
  const line = service(city.next++, 'Stadium shuttle', 'bus', [station.id, ...ids])
  line.headway = 240
  plan.lines.push(line)
  return line.id
}

async function run(plan) {
  const game = await checkpoint(data, demand)
  const { sim } = game
  const site = game.city.zones.find((z) => z.name === 'Soldier Field')
  let bus
  if (plan !== 'original')
    game.edit((city) => {
      if (typeof plan === 'number') {
        const calendar = (city.calendar ??= defaults())
        calendar.releaseGroups = { [site.id]: plan }
      }
      if (plan === 'shuttle') bus = shuttle(game, city, site)
      if (plan === 'widen')
        for (const r of city.roads) if (r.name === 'Museum Campus Drive') r.lanes = 2
    })
  if (bus) assert.ok(sim.transit.network.patterns.has(bus))
  while (sim.time < 20.75 * 3600) game.step()
  const priorBoardings = sim.transit.state.counts[bus]?.boarded ?? 0
  const priorDenied = sim.transit.state.counts[bus]?.denied ?? 0
  const venue = sim.demand
    .forecast(sim.time)
    .timeline(sim.time, 7200, game.scale)
    .find((w) => w.site.id === site.id && w.outbound)
  const counts = {
    plan,
    forecast: Math.round(venue.volume),
    arrived: 0,
    failed: 0,
    beforeEntry: 0,
    pending: 0,
    peakPending: 0,
  }
  const start = sim.time,
    losses = sim.failed,
    completed = sim.completed
  const { totals } = sim.transit.state
  const transitStart = totals.chosen,
    transitLosses = totals.lost
  // Entry measurements include station parking legs and requests still
  // pending at 20:45. Keep the road trip comparison on its own cohort.
  let rejected = 0,
    peak = 0,
    vehicleSeconds = 0
  sim.observeTrip = (trip, arrival) => {
    if (trip.busRun !== undefined || trip.source !== site.id) return
    if (arrival === undefined && !trip.path) rejected++
    if (trip.parkRide !== undefined || trip.start < start) return
    if (arrival === undefined) {
      counts.failed++
      if (!trip.path) counts.beforeEntry++
    } else counts.arrived++
  }
  for (let i = 0; i < (minutes * 60) / dt; i++) {
    game.step()
    if (save && plan === 'original' && sim.tick % (60 / dt) === 0) recordRoadStats(game)
    if (i % (admissionSeconds / dt) === 0) {
      const waiting = sim.pending.filter(
        (t) => t.source === site.id && t.busRun === undefined && t.purpose !== 'Regional',
      )
      counts.pending = waiting.filter((t) => t.parkRide === undefined && t.start >= start).length
      vehicleSeconds += waiting.length * admissionSeconds
      peak = Math.max(peak, waiting.length)
      counts.peakPending = Math.max(counts.peakPending, counts.pending)
    }
  }
  const { totals: entry, groups } = sim.entryHistory.report(minutes, { origin: site.id })
  assert.equal(entry.peak, peak)
  assert.equal(entry.seconds, vehicleSeconds)
  assert.equal(entry.entry + entry.route + entry.access, rejected)
  const busiest = [...groups].sort((a, b) => b[1].seconds - a[1].seconds)[0]
  const riders = sim.transit.state.counts[bus]
  const choices = bus && periodSurvey(sim.transit.state, bus, sim.time - 1, minutes).lines[bus]
  if (save && plan === 'original') await writeFile(save, JSON.stringify({ state: game.save() }))
  const peakForecast = peakRate(venue)
  const match = matchActivity(sim).find((row) => row.venue === site.id)
  assert.equal(match.estimated, 0)
  assert.ok(match.arrived > 0)
  assert.equal(match.requested, match.arrived)
  assert.deepEqual(match.leaving, match.byMode)
  assert.ok(match.returned + match.active <= match.requested)
  return {
    ...counts,
    match,
    ...(departures && {
      groups: venue.groups,
      peakPerHour: Math.round(peakForecast.rate),
      peakSecond: peakForecast.time,
      extraStayMinutes: (venue.duration - 3600) / 120,
      lastStart: venue.start + venue.duration,
    }),
    admitted: entry.admitted,
    entryTimeouts: entry.entry,
    noRoute: entry.route,
    noAccess: entry.access,
    vehicleMinutes: Math.round(entry.seconds / 60),
    peakWithParking: peak,
    peakTime: entry.peakTime,
    busiestEdge: busiest[0],
    busiestTimeouts: busiest[1].entry,
    inTraffic: [...sim.cars.values()].filter(
      (t) => t.start >= start && t.source === site.id && !t.parkRide,
    ).length,
    ...(choices && {
      paired: choices.paired,
      entryDelayed: choices.entryDelayed ?? 0,
      entrySeconds: choices.entrySeconds ?? 0,
    }),
    priorBoardings,
    boardings: (riders?.boarded ?? 0) - priorBoardings,
    denied: (riders?.denied ?? 0) - priorDenied,
    cityTransit: totals.chosen - transitStart,
    cityTransitLost: totals.lost - transitLosses,
    cityArrived: sim.completed - completed,
    cityFailed: sim.failed - losses,
  }
}

let expected
for (const plan of early
  ? ['shuttle']
  : departures
    ? ['original', 2, 3]
    : ['original', 'widen', 'shuttle']) {
  const result = await run(plan)
  expected ??= result.forecast
  assert.equal(result.forecast, expected)
  console.log(JSON.stringify(result))
}
