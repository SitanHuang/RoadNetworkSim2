// Repeat the last Chicago checkpoint with one change at a time.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { checkpoint } from '../src/city/checkpoint.ts'
import { service } from '../src/transit/model.ts'
import { dt } from '../src/core/simulation.ts'

const data = await readFile('src/presets/chicago-match.json.gz', 'base64')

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
  const game = await checkpoint(data)
  const { sim } = game
  const site = game.city.zones.find((z) => z.name === 'Soldier Field')
  let bus
  if (plan !== 'original')
    game.edit((city) => {
      if (plan === 'shuttle') bus = shuttle(game, city, site)
      if (plan === 'widen')
        for (const r of city.roads) if (r.name === 'Museum Campus Drive') r.lanes = 2
    })
  if (bus) assert.ok(sim.transit.network.patterns.has(bus))
  const venue = sim.demand
    .forecast(sim.time)
    .timeline(sim.time, 7200, game.scale)
    .find((w) => w.site.id === site.id && w.outbound)
  const counts = {
    plan,
    forecast: Math.round(venue.volume),
    arrived: 0,
    failed: 0,
    pending: 0,
    peakPending: 0,
  }
  const start = sim.time,
    losses = sim.failed,
    completed = sim.completed
  const { totals } = sim.transit.state
  const transitStart = totals.chosen,
    transitLosses = totals.lost
  sim.observeTrip = (trip, arrival) => {
    if (trip.busRun || trip.parkRide || trip.start < start || trip.source !== site.id) return
    if (arrival === undefined) counts.failed++
    else counts.arrived++
  }
  for (let i = 0; i < (105 * 60) / dt; i++) {
    game.step()
    if (i % 5 === 4) {
      counts.pending = sim.pending.filter((t) => t.source === site.id && !t.parkRide).length
      counts.peakPending = Math.max(counts.peakPending, counts.pending)
    }
  }
  const riders = sim.transit.state.counts[bus]
  return {
    ...counts,
    inTraffic: [...sim.cars.values()].filter(
      (t) => t.start >= start && t.source === site.id && !t.parkRide,
    ).length,
    boardings: riders?.boarded ?? 0,
    denied: riders?.denied ?? 0,
    cityTransit: totals.chosen - transitStart,
    cityTransitLost: totals.lost - transitLosses,
    cityArrived: sim.completed - completed,
    cityFailed: sim.failed - losses,
  }
}

let expected
for (const plan of ['original', 'widen', 'shuttle']) {
  const result = await run(plan)
  expected ??= result.forecast
  assert.equal(result.forecast, expected)
  console.log(JSON.stringify(result))
}
