import { congestion } from '../core/travel-time.ts'
import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Edge } from '../core/routes.ts'
import { OpenSet } from '../core/search.ts'
import { bits, restricted } from '../core/vehicles.ts'
import { center, distance } from '../core/geometry.ts'
import { transitTimes } from './transit-access.ts'
import { walkAccess } from './walk-access.ts'

const decaySeconds = 1200
const sizeExponent = 0.15
const ordinaryParking = 210

function minimum(times: Map<number, number>, id: number, value: number) {
  if (value < (times.get(id) ?? Infinity)) times.set(id, value)
}

// One reverse search per activity class serves every origin. Incoming
// approaches stay distinct so that a prohibited turn cannot shorten a path.
function travelTimes(sim: Simulation, targets: Map<number, number>, edges: Edge[], open: OpenSet) {
  const { graph } = sim
  const times = new Map<number, number>()
  open.reset()
  function relax(edge: Edge, after: number) {
    if (edge.forbidden & bits.car) return
    const cost = edge.seconds + congestion(edge) + edge.disruption + after
    if (cost >= open.cost[edge.index]) return
    minimum(times, edge.from.id, cost)
    open.offer(edge.index, cost, 0, -1)
  }
  for (const [id, cost] of targets) {
    minimum(times, id, cost)
    for (const e of graph.incoming.get(id)!) relax(e, cost)
  }
  while (open.size) {
    const index = open.pop(),
      edge = edges[index]
    for (const approach of graph.incoming.get(edge.from.id)!) {
      const movement = approach.next.indexOf(edge)
      if (movement >= 0) relax(approach, open.cost[index] + approach.penalty[movement])
    }
  }
  return times
}

function carGates(sim: Simulation, z: Zone) {
  if (z.policy?.exclude.includes('car') && restricted(z.policy, Math.floor(sim.time / 3600) % 24))
    return []
  if (z.frontage) {
    const edge = sim.graph.edges.get(z.frontage)
    if (!edge || edge.forbidden & bits.car) return []
  }
  return sim.demand.gates.get(z.id)!
}

// Converting the size weight to seconds allows a single reverse search to
// compare destinations of different sizes. See docs/growth.md.
function penalty(size: number, reference: number) {
  return decaySeconds * sizeExponent * Math.max(0, Math.log(reference / size))
}

export function accessibility(city: City, sim: Simulation) {
  const scores = new Map<number, number>()
  if (!city.zones.length) return scores
  const edges = [...sim.graph.edges.values()]
  const open = new OpenSet(edges.length)
  const homes = city.zones.filter((z) => z.use === 'housing')
  const other = city.zones.filter((z) => z.use !== 'housing')
  const groups = [homes, [], [], []] as Zone[][]
  for (const z of other) {
    const k = z.use === 'office' || z.use === 'industry' ? 1 : z.use === 'retail' ? 2 : 3
    groups[k].push(z)
  }
  const centres = new Map(city.zones.map((z) => [z.id, center(z.polygon)]))
  const connections = new Map<number, Map<number, number>>()
  for (const z of city.zones) {
    const gates = new Map<number, number>()
    for (const gate of carGates(sim, z)) {
      const metres = distance(centres.get(z.id)!, sim.graph.nodes.get(gate)!)
      gates.set(gate, Math.min(45, metres / 4))
    }
    connections.set(z.id, gates)
  }

  let weight = 0
  for (const [i, group] of groups.entries()) {
    const origins = i ? homes : other
    if (!origins.length) continue
    const targets = new Map<number, number>(),
      sites = new Map<number, number>()
    const reference = Math.min(
      2000,
      group.reduce((n, z) => Math.max(n, z.occupied), 0),
    )
    for (const z of group) {
      if (z.occupied <= 0) continue
      const cost = penalty(z.occupied, reference)
      sites.set(z.id, cost)
      const parking = Math.max(0, (z.parkingSeconds ?? ordinaryParking) - ordinaryParking)
      for (const [gate, time] of connections.get(z.id)!)
        minimum(targets, gate, cost + time + parking)
    }
    if (i <= 1)
      for (const n of city.nodes) {
        if (!n.gateway) continue
        const flow = i ? n.gateway.outbound : n.gateway.inbound
        if (flow <= 0) continue
        const cost = penalty(flow, 900)
        sites.set(-n.id, cost)
        minimum(targets, n.id, cost)
      }
    if (!sites.size) continue
    const road = travelTimes(sim, targets, edges, open)
    const transit = transitTimes(sim, sites, origins)
    const walk =
      city.walk?.enabled && (city.walk.share ?? 1) > 0
        ? walkAccess(sim.transit.network.foot, centres, sites)
        : undefined
    // Relative frequencies of work, retail and other daily activities.
    const share = [1, 0.52, 0.27, 0.4][i]
    if (i) weight += share
    for (const z of origins) {
      let cost = transit.get(z.id) ?? Infinity
      for (const [gate, time] of connections.get(z.id)!)
        cost = Math.min(cost, time + (road.get(gate) ?? Infinity))
      if (walk) cost = walk(z.id, cost)
      scores.set(z.id, (scores.get(z.id) ?? 0) + share * Math.exp(-cost / decaySeconds))
    }
  }
  for (const z of homes) scores.set(z.id, (scores.get(z.id) ?? 0) / (weight || 1))
  for (const z of other) if (!scores.has(z.id)) scores.set(z.id, 0)
  return scores
}
