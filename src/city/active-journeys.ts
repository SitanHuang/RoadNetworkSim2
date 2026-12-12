import type { Trip } from '../core/demand.ts'
import { districtCounts, type DistrictMode } from '../core/district-trips.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Rider } from '../transit/model.ts'
import { riderMode } from '../transit/system.ts'

// Only the worker has the full passenger lists. Read the selected endpoint
// there and send the two rows of counts with the corresponding map frame.
export function activeJourneys(sim: Simulation, id: number) {
  const inbound = districtCounts(),
    outbound = districtCounts()
  function visit(source: number, destination: number, mode: DistrictMode) {
    if (source === id) outbound[mode]++
    if (destination === id) inbound[mode]++
  }
  function roadTrip(car: Trip) {
    if (
      car.busRun !== undefined ||
      car.parkRide !== undefined ||
      car.trial ||
      car.purpose === 'Regional'
    )
      return
    visit(car.source, car.destination, car.vehicle ?? 'car')
  }
  for (const pending of sim.pending) roadTrip(pending)
  for (const car of sim.cars.values()) roadTrip(car)
  for (const w of sim.walk.walkers) visit(w.source, w.destination, 'walk')
  const { network, state } = sim.transit
  function passengers(riders: Rider[]) {
    for (const rider of riders) {
      if (rider.source === id || rider.destination === id)
        visit(rider.source, rider.destination, riderMode(rider, network))
    }
  }
  passengers(Object.values(state.driving))
  for (const queue of Object.values(state.queues)) passengers(queue)
  for (const run of state.runs) passengers(run.riders)
  passengers(state.walking)
  return { id, inbound, outbound }
}
