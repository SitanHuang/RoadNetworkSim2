import type { Trip } from '../core/demand.ts'
import { districtCounts, type DistrictMode, type Endpoints } from '../core/district-trips.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Rider } from '../transit/model.ts'
import { riderMode } from '../transit/system.ts'

// Count passengers once across every stage. A drive to a platform
// already has a rider record, even before the car enters the road.
function eachJourney(
  sim: Simulation,
  road: (car: Trip) => void,
  walking: (person: Endpoints) => void,
  transit: (rider: Rider) => void,
) {
  function roadTrip(car: Trip) {
    if (
      car.busRun !== undefined ||
      car.parkRide !== undefined ||
      car.trial ||
      car.purpose === 'Regional'
    )
      return
    road(car)
  }
  for (const pending of sim.pending) roadTrip(pending)
  for (const car of sim.displaced) roadTrip(car)
  for (const car of sim.cars.values()) roadTrip(car)
  for (const w of sim.walk.walkers) walking(w)
  const { state } = sim.transit
  for (const rider of Object.values(state.driving)) transit(rider)
  for (const queue of Object.values(state.queues)) for (const rider of queue) transit(rider)
  for (const run of state.runs) for (const rider of run.riders) transit(rider)
  for (const rider of state.walking) transit(rider)
}

export function activeJourneys(sim: Simulation, id: number) {
  return journeysByEndpoint(sim, [id]).get(id)!
}

function counts(id: number) {
  return { id, inbound: districtCounts(), outbound: districtCounts() }
}

// A single pass covers the sidebar and every floating report, even when
// both ends of a trip are visible or the same zone is open twice.
export function journeysByEndpoint(sim: Simulation, ids: number[]) {
  const rows = new Map<number, ReturnType<typeof counts>>()
  for (const id of ids) rows.set(id, counts(id))
  function visit({ source, destination }: Endpoints, mode: DistrictMode) {
    const from = rows.get(source)
    const to = rows.get(destination)
    if (from) from.outbound[mode]++
    if (to) to.inbound[mode]++
  }
  eachJourney(
    sim,
    (car) => visit(car, car.vehicle ?? 'car'),
    (w) => visit(w, 'walk'),
    (rider) => {
      if (rows.has(rider.source) || rows.has(rider.destination))
        visit(rider, riderMode(rider, sim.transit.network))
    },
  )
  return rows
}

export function matchActivity(sim: Simulation) {
  const rows = sim.matches.frame(sim.graph).map((counts) => ({ ...counts, active: 0 }))
  if (!rows.some((row) => row.requested > row.returned)) return rows
  const venues = new Map(rows.map((row) => [row.venue, row]))
  function visit({ source, fixture }: Endpoints) {
    if (!fixture || source !== fixture.venue) return
    const row = venues.get(source)
    if (row?.whistle === fixture.whistle) row.active++
  }
  eachJourney(sim, visit, visit, visit)
  return rows
}
