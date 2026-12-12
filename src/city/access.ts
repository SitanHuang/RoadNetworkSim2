import { congestion } from '../core/travel-time.ts'
import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Edge } from '../core/routes.ts'
import { OpenSet } from '../core/search.ts'
import { bits, restricted } from '../core/vehicles.ts'
import { nextDeparture, radius, walking } from '../transit/network.ts'

function minimum(times: Map<number, number>, id: number, value: number) {
  if (value < (times.get(id) ?? Infinity)) times.set(id, value)
}

// One reverse search per activity class serves every origin. Incoming
// approaches stay distinct so that a prohibited turn cannot shorten a path.
function travelTimes(sim: Simulation, targets: Set<number>, edges: Edge[], open: OpenSet) {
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
  for (const id of targets) {
    times.set(id, 0)
    for (const e of graph.incoming.get(id)!) relax(e, 0)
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

// Scan transit patterns backwards, first for direct trips and then for
// connections with one or two transfers. Use expected waits for growth.
function transitTimes(sim: Simulation, targets: number[], origins: Zone[]) {
  const network = sim.transit.network
  const result = new Map<number, number>()
  if (!network.patterns.size) return result
  network.refresh(sim.time)
  const exits = new Map<number, number>()
  for (const id of targets) for (const [stop, m] of network.approaches(id)) minimum(exits, stop, m)
  let transfers = new Map<number, number>()
  const access = new Map<number, number>(),
    bus = new Map<number, number>()
  for (let round = 0; round < 3; round++) {
    const next = new Map<number, number>()
    for (const { line, stops, duration, offsets } of network.patterns.values()) {
      if (nextDeparture(line, sim.time) - sim.time > line.headway) continue
      const limit = radius(line.mode)
      let onward = Infinity
      // On a loop the first pass finds the onward cost through stop one.
      // Record each origin on the second pass, after that cost is known.
      const sections = stops.length - 1
      for (let step = line.loop ? 2 * sections : sections; step > 0; step--) {
        const i = step > sections ? step - sections : step
        const exit = exits.get(stops[i]) ?? Infinity
        const last = round
          ? (transfers.get(stops[i]) ?? Infinity)
          : exit <= limit
            ? 1.7 * walking(exit)
            : Infinity
        const dwell = offsets[i] - offsets[i - 1] - duration[i - 1]
        onward = Math.min(last, onward + dwell) + duration[i - 1] * (line.mode === 'bus' ? 1.15 : 1)
        if (step > sections || !isFinite(onward)) continue
        const cost = onward + (1.8 * line.headway) / 2
        minimum(line.mode === 'bus' ? bus : access, stops[i - 1], cost)
        if (round < 2)
          for (const [stop, t] of network.connections.get(stops[i - 1])!)
            minimum(next, stop, cost + 120 + 1.7 * t)
      }
    }
    if (!next.size) break
    transfers = next
  }
  for (const z of origins)
    for (const [stop, m] of network.approaches(z.id)) {
      const rail = access.get(stop) ?? Infinity
      const ride = m <= radius('bus') ? Math.min(rail, bus.get(stop) ?? Infinity) : rail
      minimum(result, z.id, ride + 1.7 * walking(m))
    }
  return result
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
  let weight = 0
  for (const [i, group] of groups.entries()) {
    const origins = i ? homes : other
    if (!origins.length) continue
    const targets = new Set<number>(),
      sites: number[] = []
    for (const z of group)
      if (z.occupied > 0) {
        sites.push(z.id)
        for (const gate of carGates(sim, z)) targets.add(gate)
      }
    if (i <= 1)
      for (const n of city.nodes) {
        if (n.gateway && (i ? n.gateway.outbound : n.gateway.inbound) > 0) {
          sites.push(-n.id)
          targets.add(n.id)
        }
      }
    if (!sites.length) continue
    const road = travelTimes(sim, targets, edges, open)
    const transit = transitTimes(sim, sites, origins)
    // Relative frequencies of work, retail and other daily activities.
    const share = [1, 0.52, 0.27, 0.4][i]
    if (i) weight += share
    for (const z of origins) {
      let cost = transit.get(z.id) ?? Infinity
      for (const gate of carGates(sim, z)) cost = Math.min(cost, road.get(gate) ?? Infinity)
      scores.set(z.id, (scores.get(z.id) ?? 0) + share * Math.exp(-cost / 1200))
    }
  }
  for (const z of homes) scores.set(z.id, (scores.get(z.id) ?? 0) / (weight || 1))
  for (const z of other) if (!scores.has(z.id)) scores.set(z.id, 0)
  return scores
}
