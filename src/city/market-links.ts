import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { acceptsVisitors } from '../region/demand.ts'
import type { Market, MarketLink } from '../region/model.ts'
import { activeLinks } from '../region/options.ts'
import type { Pattern } from '../transit/network.ts'
import type { AccessOption } from './access.ts'
import { growthParking, type roadAccess } from './road-access.ts'
import { transitTo } from './transit-access.ts'

type Opportunity = { market: Market; link: MarketLink; penalty: number }
type Offers = Map<number, Opportunity>
type Context = {
  city: City
  sim: Simulation
  roads: ReturnType<typeof roadAccess>
  patterns: Pattern[]
}

export function regionalAccess(
  context: Context,
  sizePenalty: (size: number, reference: number) => number,
) {
  const gateways = new Set<number>()
  const residents: Offers = new Map(),
    jobs: Offers = new Map(),
    visitors: Offers = new Map()
  for (const market of context.city.markets ?? []) {
    for (const link of activeLinks(context.city, market)) {
      if (link.kind === 'road') gateways.add(link.ref)
      // Keep the terminals separate until the cheapest way into the market
      // has been found. A linked gateway loses its baseline even at zero flow.
      const key = link.kind === 'road' ? -link.ref : link.kind === 'air' ? link.ref : -link.id
      function add(offers: Offers, flow: number) {
        const size = link.kind === 'air' ? Math.min(flow, link.seats ?? 1200) : flow
        if (size > 0) offers.set(key, { market, link, penalty: sizePenalty(size, 2000) })
      }
      if (market.profile === 'commuter') {
        add(jobs, market.outbound)
        add(residents, market.inbound)
      } else add(visitors, market.inbound)
    }
  }
  const businesses = new Map<number, AccessOption>()
  const homes = new Map<number, AccessOption>()
  compare(context, 'Residents', residents, businesses)
  compare(context, 'Visitors', visitors, businesses)
  compare(context, 'Work', jobs, homes)
  return { gateways, businesses, homes }
}

function eligible(z: Zone, group: 'Residents' | 'Visitors' | 'Work') {
  if (group === 'Work') return z.use === 'housing'
  return acceptsVisitors(group === 'Visitors' ? 'intercity' : 'commuter', z.use)
}

// One road search and one timetable scan per activity cover all regions.
// For incoming travellers the estimated cost is that of the return trip.
function compare(
  { city, sim, roads, patterns }: Context,
  group: 'Residents' | 'Visitors' | 'Work',
  offers: Offers,
  results: Map<number, AccessOption>,
) {
  if (!offers.size) return
  const { network } = sim.transit
  const drivers = new Map<number, number>()
  const gates = new Map<number, number>()
  const destinations = []
  for (const [id, { link, penalty }] of offers) {
    const cost = link.minutes * 60 + penalty
    if (link.kind === 'road' || link.kind === 'air') gates.set(id, cost)
    if (link.kind === 'air') {
      destinations.push({ id, penalty: cost, walks: network.walkRoutes(id) })
    } else if (link.kind !== 'road') {
      const walks = new Map([[link.stop!, { metres: 0 }]])
      destinations.push({ id, penalty: cost, walks, finalLine: link.ref })
    }
  }
  const car = gates.size ? roads.to(gates, growthParking, drivers) : undefined
  const transit =
    destinations.length && patterns.length
      ? transitTo(sim, patterns, destinations, true)
      : undefined
  for (const zone of city.zones) {
    if (!eligible(zone, group)) continue
    const id = zone.id
    const drive = car?.(id) ?? Infinity
    const ride = transit?.(network.walkRoutes(id)).best
    const cost = Math.min(ride?.cost ?? Infinity, drive)
    const previous = results.get(id)
    if (previous && previous.cost <= cost) continue
    // A service gap can leave a market with no feasible trip. Retain the
    // category so that the missed opportunity contributes zero to access.
    if (!Number.isFinite(cost)) {
      results.set(id, { group, cost })
      continue
    }
    const terminal = cost < drive ? ride!.destination : drivers.get(id)!
    const { market, link, penalty } = offers.get(terminal)!
    results.set(id, {
      cost,
      group,
      mode: cost < drive ? 'Transit' : 'Car',
      destination: -market.id,
      link: link.id,
      penalty,
    })
  }
}
