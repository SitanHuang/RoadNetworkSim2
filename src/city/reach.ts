import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { districtParking } from '../transit/planner.ts'
import { roadAccess } from './road-access.ts'
import { transitTimes } from './transit-access.ts'
import { walkAccess } from './walk-access.ts'

export type Reach = { car?: number; walk?: number; transit?: number }

// Generalised seconds from every other district to one destination.
// Keep modes separate even when one route is much faster than the others.
export function reach(city: City, sim: Simulation, target: Zone): Map<number, Reach> {
  const origins = city.zones.filter((z) => z.id !== target.id)
  const sites = new Map([[target.id, 0]])
  const roads = roadAccess(city, sim)
  const drive = roads.to(sites, districtParking)
  const transit = transitTimes(sim, sites, origins, sim.transit.network.inspectionPatterns())
  const walk = walkAccess(city.walk, sim.transit.network.foot, roads.centres, sites)
  const result = new Map<number, Reach>()
  for (const { id } of origins) {
    const costs: Reach = {}
    const car = drive(id)
    const foot = walk?.(id, Infinity) ?? Infinity
    const ride = transit.get(id)
    if (Number.isFinite(car)) costs.car = car
    if (Number.isFinite(foot)) costs.walk = foot
    if (ride !== undefined) costs.transit = ride
    result.set(id, costs)
  }
  return result
}
