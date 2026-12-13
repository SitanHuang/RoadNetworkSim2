import { congestion } from '../core/travel-time.ts'
import type { City, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Edge } from '../core/routes.ts'
import { OpenSet } from '../core/search.ts'
import { bits, restricted } from '../core/vehicles.ts'
import { center, distance } from '../core/geometry.ts'

function minimum(
  times: Map<number, number>,
  id: number,
  value: number,
  roots: Map<number, number> | undefined,
  root: number,
) {
  if (!(value < (times.get(id) ?? Infinity))) return
  times.set(id, value)
  roots?.set(id, root)
}

// One reverse search per activity class serves every origin. Incoming
// approaches stay distinct so that a prohibited turn cannot shorten a path.
function propagate(
  sim: Simulation,
  times: Map<number, number>,
  edges: Edge[],
  open: OpenSet,
  roots?: Map<number, number>,
) {
  const { graph } = sim
  open.reset()
  function relax(edge: Edge, after: number, root: number) {
    if (edge.forbidden & bits.car) return
    const cost = edge.seconds + congestion(edge) + edge.disruption + after
    if (!(cost < open.cost[edge.index])) return
    // A turn ban can change the best destination on one approach. Keep
    // its site index in the heap's parent slot until that approach settles.
    open.offer(edge.index, cost, 0, root)
  }
  for (const [id, cost] of times) {
    const root = roots?.get(id) ?? -1
    for (const e of graph.incoming.get(id)!) relax(e, cost, root)
  }
  while (open.size) {
    const index = open.pop()
    const edge = edges[index]
    const cost = open.cost[index]
    const root = open.parent[index]
    minimum(times, edge.from.id, cost, roots, root)
    for (const approach of graph.incoming.get(edge.from.id)!) {
      const movement = approach.next.indexOf(edge)
      if (movement >= 0) relax(approach, cost + approach.penalty[movement], root)
    }
  }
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

export function growthParking(zone: Zone) {
  const ordinary = 210
  return Math.max(0, (zone.parkingSeconds ?? ordinary) - ordinary)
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
  function to(
    sites: Map<number, number>,
    parking: (zone: Zone) => number,
    winners?: Map<number, number>,
  ) {
    const times = new Map<number, number>()
    const roots = winners && new Map<number, number>()
    const ids: number[] | undefined = winners && []
    for (const [id, cost] of sites) {
      const root = ids ? ids.push(id) - 1 : -1
      if (id < 0) minimum(times, -id, cost, roots, root)
      else {
        const arrival = cost + parking(zones.get(id)!)
        for (const [gate, time] of connections.get(id)!)
          minimum(times, gate, arrival + time, roots, root)
      }
    }
    propagate(sim, times, edges, open, roots)
    return (origin: number) => {
      let best = Infinity
      for (const [gate, time] of connections.get(origin)!) {
        const cost = time + (times.get(gate) ?? Infinity)
        if (!(cost < best)) continue
        best = cost
        winners?.set(origin, ids![roots!.get(gate)!])
      }
      return best
    }
  }
  return { centres, to }
}
