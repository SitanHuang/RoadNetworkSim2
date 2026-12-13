import { center, distance } from '../core/geometry.ts'
import type { City, Point, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import { accessSearchMetres, walking, type TransitNetwork } from '../transit/network.ts'
import { availability, feeSeconds } from '../mobility/model.ts'
import { districtParking } from '../transit/planner.ts'
import { roadAccess } from './road-access.ts'
import { transitTo, type ReachPlan, type TransitGap } from './transit-access.ts'

export type { ReachPlan }
type Entrance = { point: Point; platforms: Map<number, { metres: number }> }
type Costs = { walk?: number; transit?: number }
export type Reach = Costs & {
  car?: number
  carShare?: number
  transitPlan?: ReachPlan
  transitGap?: TransitGap
  entrances?: Costs[]
}

const cache = new WeakMap<TransitNetwork, Map<number, Entrance[]>>()
// When entrances fail for different reasons, show the one closest to a ride.
const gapOrder: TransitGap[] = ['shorter', 'unavailable', 'to', 'from']

// Each search starts at a station entrance and covers every driveway within
// walking distance. A network edit replaces the cache key along with the paths.
function entrances(sim: Simulation, zones: Zone[]) {
  const network = sim.transit.network
  const previous = cache.get(network)
  if (previous) return previous
  const { foot } = network
  const points = new SpatialIndex<Entrance>()
  const districts = new Map<number, Entrance[]>()
  for (const zone of zones) {
    const doors = sim.demand.driveways.get(zone.id)!
    const entries: Entrance[] = []
    for (const door of doors) {
      const point = foot.doorway(door)!
      const entry = { point, platforms: new Map<number, { metres: number }>() }
      entries.push(entry)
      points.insert(entry, bounds([point]))
    }
    if (!entries.length)
      entries.push({ point: center(zone.polygon), platforms: network.walkRoutes(zone.id) })
    districts.set(zone.id, entries)
  }
  for (const stop of network.stops.values()) {
    const gate = stop.entrance ?? stop
    const internal = distance(gate, stop)
    const limit = accessSearchMetres - internal
    if (limit < 0) continue
    const nearby = points.within(bounds([gate], limit))
    if (!nearby.size) continue
    const metresToGate = foot.distancesTo([gate], limit)
    for (const { point, platforms } of nearby) {
      if (distance(point, gate) > limit) continue
      const metres = metresToGate(point) + internal
      if (metres <= accessSearchMetres) platforms.set(stop.id, { metres })
    }
  }
  cache.set(network, districts)
  return districts
}

function median<T>(items: T[], cost: (item: T) => number) {
  items.sort((a, b) => cost(a) - cost(b))
  return items[Math.floor(items.length / 2)]
}

// The displayed journey is the median feasible entrance by cost. Population
// estimates retain all entrances, including those without a feasible route.
export function reach(
  city: City,
  sim: Simulation,
  target: Zone,
  patterns = sim.transit.network.inspectionPatterns(),
): Map<number, Reach> {
  const full =
    city.mobility &&
    target.use !== 'housing' &&
    sim.mobility.occupied(target.id) >= sim.mobility.spaces(city, target)
  const drive = full
    ? () => Infinity
    : roadAccess(city, sim).to(
        new Map([[target.id, 0]]),
        (zone) => districtParking(zone) + feeSeconds(city, zone),
      )
  const walk = city.walk?.enabled && (city.walk.share ?? 1) > 0
  const districts = walk || patterns.length ? entrances(sim, city.zones) : undefined
  const ends = districts?.get(target.id) ?? []
  const direct =
    districts &&
    sim.transit.network.foot.distancesTo(
      ends.map((e) => e.point),
      4000,
    )
  const destinations = ends.map((e) => ({
    id: target.id,
    penalty: 0,
    walks: e.platforms,
    point: sim.demand.driveways.get(target.id)!.length ? e.point : undefined,
  }))
  const transit = patterns.length ? transitTo(sim, patterns, destinations, true) : undefined
  const result = new Map<number, Reach>()
  for (const origin of city.zones) {
    const { id } = origin
    if (id === target.id) continue
    const costs: Reach = {}
    result.set(id, costs)
    const car = drive(id)
    if (city.mobility && origin.use === 'housing') costs.carShare = availability(city, origin) / 100
    if (Number.isFinite(car) && costs.carShare !== 0) costs.car = car
    if (!districts || !direct) continue
    const walks: number[] = []
    const plans: { cost: number; plan: ReachPlan }[] = []
    const samples: Costs[] = []
    const gaps = new Set<TransitGap>()
    for (const { point, platforms } of districts.get(id)!) {
      const metres = direct(point)
      const sample: Costs = {}
      samples.push(sample)
      if (walk && Number.isFinite(metres)) {
        sample.walk = 1.7 * walking(metres)
        walks.push(sample.walk)
      }
      if (!transit) continue
      const { best, gap } = transit(platforms, metres)
      if (best?.plan) {
        const plan = best.plan
        if (sim.demand.driveways.get(id)!.length) plan.accessPoint = point
        sample.transit =
          plan.walk + plan.wait + plan.ride + plan.transfers + (plan.reliability ?? 0)
        plans.push({ cost: sample.transit, plan })
      } else gaps.add(gap)
    }
    if (samples.length > 1) costs.entrances = samples
    if (walks.length) costs.walk = median(walks, (t) => t)
    if (plans.length) {
      const { cost, plan } = median(plans, (p) => p.cost)
      costs.transit = cost
      costs.transitPlan = plan
    } else if (gaps.size) costs.transitGap = gapOrder.find((reason) => gaps.has(reason))
  }
  return result
}
