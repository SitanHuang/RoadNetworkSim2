import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { roadAccess } from './road-access.ts'
import { transitTimes } from './transit-access.ts'
import { walkAccess } from './walk-access.ts'

const decaySeconds = 1200
const sizeExponent = 0.15
const ordinaryParking = 210

// Converting the size weight to seconds allows a single reverse search to
// compare destinations of different sizes. See docs/growth.md.
function penalty(size: number, reference: number) {
  return decaySeconds * sizeExponent * Math.max(0, Math.log(reference / size))
}

const categories = ['Residents', 'Work', 'Shopping', 'Services'] as const

export type Connection = {
  group: (typeof categories)[number]
  share: number
  cost: number
  penalty?: number
  destination?: number
  mode?: 'Car' | 'Walk' | 'Transit'
}

export function accessibility(city: City, sim: Simulation, details?: Map<number, Connection[]>) {
  details?.clear()
  const scores = new Map<number, number>()
  if (!city.zones.length) return scores
  const roads = roadAccess(city, sim)
  const homes = city.zones.filter((z) => z.use === 'housing')
  const other = city.zones.filter((z) => z.use !== 'housing')
  const groups = [homes, [], [], []] as Zone[][]
  for (const z of other) {
    const k = z.use === 'office' || z.use === 'industry' ? 1 : z.use === 'retail' ? 2 : 3
    groups[k].push(z)
  }
  sim.transit.network.refresh(sim.time)
  const patterns = [...sim.transit.network.patterns.values()]
  let weight = 0
  for (const [i, group] of groups.entries()) {
    const origins = i ? homes : other
    if (!origins.length) continue
    const sites = new Map<number, number>()
    const reference = Math.min(
      2000,
      group.reduce((n, z) => Math.max(n, z.occupied), 0),
    )
    for (const z of group) {
      if (z.occupied <= 0) continue
      sites.set(z.id, penalty(z.occupied, reference))
    }
    if (i <= 1)
      for (const n of city.nodes) {
        if (!n.gateway) continue
        const flow = i ? n.gateway.outbound : n.gateway.inbound
        if (flow <= 0) continue
        sites.set(-n.id, penalty(flow, 900))
      }
    if (!sites.size) continue
    const drivers = details && new Map<number, number>()
    const riders = details && new Map<number, number>()
    const walkers = details && new Map<number, number>()
    const road = roads.to(
      sites,
      (z) => Math.max(0, (z.parkingSeconds ?? ordinaryParking) - ordinaryParking),
      drivers,
    )
    const transit = transitTimes(sim, sites, origins, patterns, undefined, riders)
    const walk = walkAccess(city.walk, sim.transit.network.foot, roads.centres, sites, walkers)
    // Relative frequencies of work, retail and other daily activities.
    const share = [1, 0.52, 0.27, 0.4][i]
    if (i) weight += share
    for (const z of origins) {
      const drive = road(z.id)
      const ride = transit.get(z.id) ?? Infinity
      const best = Math.min(drive, ride)
      const cost = walk?.(z.id, best) ?? best
      if (details) {
        const entry: Connection = { group: categories[i], share, cost }
        if (Number.isFinite(cost)) {
          const onFoot = cost < best
          entry.mode = onFoot ? 'Walk' : ride < drive ? 'Transit' : 'Car'
          entry.destination = (onFoot ? walkers : ride < drive ? riders : drivers)!.get(z.id)!
          entry.penalty = sites.get(entry.destination)
        }
        const links = details.get(z.id) ?? []
        links.push(entry)
        details.set(z.id, links)
      }
      scores.set(z.id, (scores.get(z.id) ?? 0) + share * Math.exp(-cost / decaySeconds))
    }
  }
  for (const z of homes) scores.set(z.id, (scores.get(z.id) ?? 0) / (weight || 1))
  for (const z of other) if (!scores.has(z.id)) scores.set(z.id, 0)
  return scores
}
