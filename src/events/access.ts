import type { City, Junction, Point, Zone } from '../core/model.ts'
import { inside, project } from '../core/geometry.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import type { Graph } from '../core/routes.ts'
import { nextDeparture, radius } from '../transit/network.ts'
import type { Line } from '../transit/model.ts'

function cover(zone: Zone, point: Point) {
  return inside(zone.polygon, point)
    ? 0
    : project([...zone.polygon, zone.polygon[0]], point).distance
}

type Approach = { lanes: number; lines: Line[] }

// A rough screen line at each venue. This is used to estimate likely
// turnout and pressure, without reserving road space or train seats.
export class VenueAccess {
  private city: City
  private graph: Graph
  private index?: SpatialIndex<Junction>
  private near = new Map<number, Approach>()

  constructor(city: City, graph: Graph) {
    this.city = city
    this.graph = graph
  }

  private approaches(site: Zone) {
    if (!this.index) {
      this.index = new SpatialIndex()
      for (const node of this.graph.nodes.values()) this.index.insert(node, bounds([node]))
    }
    const links = new Set<number>()
    let lanes = 0
    for (const node of this.index.within(bounds(site.polygon, 320))) {
      if (cover(site, node) > 320) continue
      for (const edge of this.graph.incoming.get(node.id)!) {
        const { road } = edge
        if (links.has(road.id) || road.kind === 'highway' || road.kind === 'ramp') continue
        if (site.frontage && road.id !== site.frontage) continue
        links.add(road.id)
        const green =
          edge.control === 'signal' ? (edge.primary ? node.split : 1 - node.split) : 0.65
        lanes += road.lanes * green
      }
    }
    const lines: Line[] = []
    const plan = this.city.transit
    if (plan) {
      const gaps = new Map(plan.stops.map((s) => [s.id, cover(site, s.entrance ?? s)]))
      for (const line of plan.lines)
        if (line.enabled && line.stops.some((id) => gaps.get(id)! <= radius(line.mode)))
          lines.push(line)
    }
    const result = { lanes, lines }
    this.near.set(site.id, result)
    return result
  }

  supply(site: Zone, time: number) {
    const { lanes, lines } = this.near.get(site.id) ?? this.approaches(site)
    const road = lanes * 1900 * 0.45
    let transit = 0
    for (const line of lines) {
      if (nextDeparture(line, time) - time > line.headway) continue
      transit += ((line.capacity * 3600) / line.headway) * 0.55
    }
    return { road, transit }
  }
}
