import type { City } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Edge } from '../core/routes.ts'

// Minimum travel time to the nearest destination of a given type.
// Work backwards from each entrance so that one search serves the whole town.
function travelTimes(sim: Simulation, targets: Set<number>) {
  const {graph} = sim
  const costs = new Map<Edge,number>()
  const times = new Map<number,number>()
  const queue: Edge[] = []
  function relax(edge: Edge, after: number) {
    const cost = edge.length/edge.limit + edge.delay + after
    if (cost >= (costs.get(edge) ?? Infinity)) return
    costs.set(edge,cost)
    times.set(edge.from.id,Math.min(times.get(edge.from.id) ?? Infinity,cost))
    queue.push(edge)
  }
  for (const id of targets) {
    times.set(id,0)
    for (const e of graph.incoming.get(id)!) relax(e,0)
  }
  for (let i=0;i<queue.length;i++) {
    const edge = queue[i]
    for (const approach of graph.incoming.get(edge.from.id)!) {
      const movement = approach.next.indexOf(edge)
      if (movement >= 0) relax(approach,costs.get(edge)! + approach.penalty[movement])
    }
  }
  return times
}

export function accessibility(city: City, sim: Simulation) {
  const access = new Map<number,number>()
  for (const housing of [true,false]) {
    const targets = new Set<number>()
    for (const z of city.zones) {
      if ((z.use === 'housing') !== housing && z.occupied > 0) {
        for (const id of sim.demand.gates.get(z.id)!) targets.add(id)
      }
    }
    const times = travelTimes(sim,targets)
    for (const z of city.zones) {
      if ((z.use === 'housing') !== housing) continue
      const gates = sim.demand.gates.get(z.id)!
      const cost = Math.min(...gates.map(id => times.get(id) ?? Infinity))
      access.set(z.id,Math.exp(-cost/1200))
    }
  }
  return access
}
