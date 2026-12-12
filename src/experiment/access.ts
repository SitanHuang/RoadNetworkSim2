import type { Trip } from '../core/demand.ts'
import type { Driveway } from '../core/frontage.ts'
import { at, distance } from '../core/geometry.ts'
import type { Simulation } from '../core/simulation.ts'

function entrance(sim: Simulation, where: Driveway) {
  const edge = sim.graph.edges.get(where.edge)!
  return at(edge.road.points, edge.id > 0 ? where.x : edge.length - where.x)
}

// A split or a roundabout can change the road under a driveway. Match by
// position within the same district before falling back to junction access.
export function matchAccess(before: Simulation, after: Simulation) {
  const driveways = new Map<Driveway, Driveway | undefined>()
  function driveway(zone: number, old?: Driveway) {
    if (!old) return
    if (!driveways.has(old)) {
      const point = entrance(before, old)
      let best: Driveway | undefined,
        nearest = Infinity
      for (const option of after.demand.driveways.get(zone) ?? []) {
        const gap = distance(point, entrance(after, option))
        if (gap < nearest || (gap === nearest && option.edge === old.edge)) {
          best = option
          nearest = gap
        }
      }
      driveways.set(old, best)
    }
    return driveways.get(old)
  }

  function gate(zone: number, id: number, regional: boolean, exclude?: number) {
    if (zone < 0) return regional || after.graph.nodes.get(id)?.gateway ? id : -1
    const gates = after.demand.gates.get(zone)
    if (!gates) return -1
    if (id !== exclude && gates.includes(id)) return id
    const old = before.graph.nodes.get(id)
    const links = exclude === undefined ? after.graph.outgoing : after.graph.incoming
    let best = -1,
      nearest = Infinity
    for (const option of gates) {
      if (option === exclude || !links.get(option)!.length) continue
      const gap = old ? distance(old, after.graph.nodes.get(option)!) : 0
      if (gap < nearest) {
        best = option
        nearest = gap
      }
    }
    return best
  }

  return (trip: Trip): Trip => {
    const regional = trip.purpose === 'Regional'
    const origin = gate(trip.source, trip.origin, regional)
    const target = gate(trip.destination, trip.target, regional, origin)
    return {
      ...trip,
      origin,
      target,
      entry: driveway(trip.source, trip.entry),
      exit: driveway(trip.destination, trip.exit),
    }
  }
}
