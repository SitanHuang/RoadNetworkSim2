import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { districtParking } from '../transit/planner.ts'
import { roadAccess } from './road-access.ts'
import { transitTimes, type ReachPlan } from './transit-access.ts'
import { walkAccess } from './walk-access.ts'

export type { ReachPlan }
export type Reach = { car?: number; walk?: number; transit?: number; transitPlan?: ReachPlan }

// Generalised seconds from every other district to one destination.
// Keep modes separate even when one route is much faster than the others.
export function reach(
  city: City,
  sim: Simulation,
  target: Zone,
  patterns = sim.transit.network.inspectionPatterns(),
): Map<number, Reach> {
  const origins = city.zones.filter((z) => z.id !== target.id)
  const sites = new Map([[target.id, 0]])
  const roads = roadAccess(city, sim)
  const drive = roads.to(sites, districtParking)
  const plans = new Map<number, ReachPlan>()
  transitTimes(sim, sites, origins, patterns, plans)
  const walk = walkAccess(city.walk, sim.transit.network.foot, roads.centres, sites)
  const result = new Map<number, Reach>()
  for (const { id } of origins) {
    const costs: Reach = {}
    const car = drive(id)
    const foot = walk?.(id, Infinity) ?? Infinity
    const plan = plans.get(id)
    if (Number.isFinite(car)) costs.car = car
    if (Number.isFinite(foot)) costs.walk = foot
    if (plan) {
      costs.transit = plan.walk + plan.wait + plan.ride + plan.transfers
      costs.transitPlan = plan
    }
    result.set(id, costs)
  }
  return result
}
