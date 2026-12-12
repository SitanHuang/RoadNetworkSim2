import type { Zone } from '../core/model.ts'
import type { Trip } from '../core/demand.ts'
import type { Driveway } from '../core/frontage.ts'
import { at, distance } from '../core/geometry.ts'
import type { Simulation } from '../core/simulation.ts'

function entrance(sim: Simulation, where: Driveway) {
  const edge = sim.graph.edges.get(where.edge)!
  return at(edge.road.points, edge.id > 0 ? where.x : edge.length - where.x)
}

// A split or a roundabout can change the road under a driveway. Match by
// position across the resulting pieces. Stop at the nearest ancestor
// that already existed in the reference plan.
export function matchAccess(before: Simulation, after: Simulation, zones: Zone[]) {
  const parents = new Map(zones.map((z) => [z.id, z.splitFrom]))
  const pieces = new Map<number, number[]>()
  for (const z of zones) {
    let id = z.id
    while (!before.demand.gates.has(id)) {
      const parent = parents.get(id)
      if (parent === undefined || parent >= id) break
      id = parent
    }
    if (id !== z.id) {
      if (!pieces.has(id)) pieces.set(id, [id])
      pieces.get(id)!.push(z.id)
    }
  }
  const driveways = new Map<Driveway, { zone: number; entry: Driveway } | undefined>()
  function driveway(zone: number, old?: Driveway) {
    if (!old) return
    if (!driveways.has(old)) {
      const point = entrance(before, old)
      let best: { zone: number; entry: Driveway } | undefined,
        nearest = Infinity
      for (const part of pieces.get(zone) ?? [zone])
        for (const option of after.demand.driveways.get(part) ?? []) {
          const gap = distance(point, entrance(after, option))
          if (gap < nearest || (gap === nearest && option.edge === old.edge)) {
            best = { zone: part, entry: option }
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
    const departure = driveway(trip.source, trip.entry)
    const arrival = driveway(trip.destination, trip.exit)
    const source = departure?.zone ?? trip.source
    const destination = arrival?.zone ?? trip.destination
    const origin = gate(source, trip.origin, regional)
    const target = gate(destination, trip.target, regional, origin)
    return {
      ...trip,
      origin,
      target,
      source,
      destination,
      entry: departure?.entry,
      exit: arrival?.entry,
    }
  }
}
