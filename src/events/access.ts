import type { City, Junction, Point, Zone } from '../core/model.ts'
import { distance, inside, project } from '../core/geometry.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import type { Graph } from '../core/routes.ts'
import type { Driveway } from '../core/frontage.ts'
import { accessSearchMetres, nextDeparture, platformWalk } from '../transit/network.ts'
import { distanceFactor } from '../transit/walk-cost.ts'
import type { Line, Stop } from '../transit/model.ts'
import { WalkNetwork } from '../walk/network.ts'

function cover(zone: Zone, point: Point) {
  return inside(zone.polygon, point)
    ? 0
    : project([...zone.polygon, zone.polygon[0]], point).distance
}

type Approach = { lanes: number; lines: Map<Line, number> }

function stationIndex(city: City) {
  const stops = new SpatialIndex<Stop>(1000)
  const lines = new Map<number, Line[]>()
  const plan = city.transit!
  for (const line of plan.lines) {
    if (!line.enabled) continue
    for (const id of line.stops) {
      if (!lines.has(id)) lines.set(id, [])
      lines.get(id)!.push(line)
    }
  }
  for (const stop of plan.stops) if (lines.has(stop.id)) stops.insert(stop, bounds([stop]))
  return { stops, lines, foot: new WalkNetwork(city) }
}

// A rough screen line at each venue. This is used to estimate likely
// turnout and pressure, without reserving road space or train seats.
export class VenueAccess {
  private city: City
  private graph: Graph
  private index?: SpatialIndex<Junction>
  private near = new Map<number, Approach>()
  private transit?: ReturnType<typeof stationIndex>
  private driveways?: Map<number, Driveway[]>

  constructor(city: City, graph: Graph, driveways?: Map<number, Driveway[]>) {
    this.city = city
    this.graph = graph
    this.driveways = driveways
  }

  // Use the best walk to each line. Two platforms or several doors do
  // not increase the number of departures available to a venue.
  private transitAccess(site: Zone) {
    const nearest = new Map<Line, number>()
    if (!this.city.transit?.lines.length) return nearest
    const { foot, stops, lines } = (this.transit ??= stationIndex(this.city))
    const doors = this.driveways?.get(site.id)?.map((d) => foot.doorway(d)!)
    const area = bounds(doors?.length ? doors : site.polygon, accessSearchMetres)
    for (const stop of stops.within(area)) {
      const serving = lines.get(stop.id)!
      const origins = doors?.length ? doors : [foot.approachPoint(site, stop.entrance ?? stop)]
      let limit = accessSearchMetres
      for (const origin of origins) {
        const gap = distance(origin, stop)
        if (gap > limit || serving.every((line) => (nearest.get(line) ?? Infinity) <= gap)) continue
        const route = platformWalk(foot, origin, stop, limit)
        if (!route) continue
        limit = route.metres
        for (const line of serving)
          if (route.metres < (nearest.get(line) ?? Infinity)) nearest.set(line, route.metres)
      }
    }
    return nearest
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
    const result = { lanes, lines: this.transitAccess(site) }
    this.near.set(site.id, result)
    return result
  }

  supply(site: Zone, time: number) {
    const { lanes, lines } = this.near.get(site.id) ?? this.approaches(site)
    const road = lanes * 1900 * 0.45
    let transit = 0
    for (const [line, metres] of lines) {
      if (nextDeparture(line, time) - time > line.headway) continue
      transit += ((line.capacity * 3600) / line.headway) * 0.55 * distanceFactor(metres, line.mode)
    }
    return { road, transit }
  }
}
