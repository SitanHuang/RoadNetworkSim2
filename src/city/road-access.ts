import { congestion } from '../core/travel-time.ts'
import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Edge } from '../core/routes.ts'
import { OpenSet } from '../core/search.ts'
import { bits, restricted } from '../core/vehicles.ts'
import { center, distance } from '../core/geometry.ts'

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

export function roadAccess(city: City, sim: Simulation) {
  const edges = [...sim.graph.edges.values()]
  const open = new OpenSet(edges.length)
  const zones = new Map(city.zones.map((z) => [z.id, z]))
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

  // A negative id denotes the regional gateway at the corresponding junction.
  function to(sites: Map<number, number>, parking: (zone: Zone) => number) {
    const targets = new Map<number, number>()
    for (const [id, cost] of sites) {
      if (id < 0) minimum(targets, -id, cost)
      else {
        const arrival = cost + parking(zones.get(id)!)
        for (const [gate, time] of connections.get(id)!) minimum(targets, gate, arrival + time)
      }
    }
    const times = travelTimes(sim, targets, edges, open)
    return (origin: number) => {
      let best = Infinity
      for (const [gate, time] of connections.get(origin)!)
        best = Math.min(best, time + (times.get(gate) ?? Infinity))
      return best
    }
  }
  return { centres, to }
}
