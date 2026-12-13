import { roadTime as pathTime } from '../core/travel-time.ts'
import { distance } from '../core/geometry.ts'
import type { Driveway } from '../core/frontage.ts'
import type { WalkRoute } from '../walk/model.ts'
import { WalkNetwork, speed } from '../walk/network.ts'
import { alignment, railIssues, timing, type RailIssue } from './rail.ts'
export { motion, progress } from './rail.ts'
import type { City, Junction, Point, Zone } from '../core/model.ts'
import type { Graph } from '../core/routes.ts'
import { bounds, SpatialIndex } from '../core/space.ts'
import type { Direction, Line, Mode, Stop } from './model.ts'

const day = 86400
export const transferSeconds = 45
export const accessSearchMetres = 2500
export function nextDeparture(line: Line, time: number) {
  const start = Math.floor((time - line.first) / day) * day + line.first
  const end =
    start + (line.last > line.first ? line.last - line.first : line.last - line.first + day)
  const next = start + Math.ceil((time - start) / line.headway) * line.headway
  return next < end ? next : start + day
}

export function roadTime(graph: Graph, path: number[], cap = Infinity) {
  return pathTime(graph, path, { cap })
}

export function busRunningTime(graph: Graph, path: number[]) {
  return roadTime(graph, path, 50 / 3.6)
}

export type Pattern = {
  line: Line
  direction: Direction
  stops: number[]
  paths: number[][]
  tracks: Point[][]
  duration: number[]
  offsets: number[]
}

export function servedStops(patterns: Iterable<Pattern>) {
  const serves = new Map<number, Pattern[]>()
  for (const pattern of patterns) {
    for (const id of pattern.stops.slice(0, -1)) {
      if (!serves.has(id)) serves.set(id, [])
      serves.get(id)!.push(pattern)
    }
  }
  return serves
}

export function radius(mode: Mode) {
  return mode === 'bus' ? 400 : 800
}
export function walking(metres: number) {
  return metres / speed
}

// Round a circuit up to whole headways and distribute the recovery time
// among the stops so through passengers avoid a long wait at stop one.
export function circuit(p: Pick<Pattern, 'line' | 'duration'>) {
  const duration = p.duration.reduce((sum, run) => sum + run + p.line.dwell, 0)
  const fleet = Math.ceil(duration / p.line.headway)
  const period = fleet * p.line.headway
  return { fleet, period, recovery: period - duration }
}

function runningTimes(graph: Graph, p: Pattern) {
  const { line } = p
  const duration =
    line.mode === 'bus' ? p.paths.map((path) => busRunningTime(graph, path)) : p.duration
  const cycle = line.loop ? circuit({ line, duration }) : undefined
  const dwell = line.dwell + (cycle ? cycle.recovery / duration.length : 0)
  const offsets = [0]
  for (const run of duration) offsets.push(offsets[offsets.length - 1] + run + dwell)
  if (cycle) offsets[duration.length] = cycle.period
  return { duration, offsets }
}

export class TransitNetwork {
  readonly city: City
  graph: Graph
  foot: WalkNetwork
  lines = new Map<number, Line>()
  stops = new Map<number, Stop>()
  patterns = new Map<number, Pattern>()
  issues = new Map<number, string>()
  // Old saves may contain trains already carrying riders through tight bends.
  // Keep the service intact and list the sections to repair in the editor.
  railExceptions = new Map<number, RailIssue[]>()
  nodes = new Map<number, number>()
  private walks?: ReturnType<TransitNetwork['stationWalks']>

  private get stationLinks() {
    return (this.walks ??= this.stationWalks())
  }

  get connections() {
    return this.stationLinks.connections
  }
  get transfers() {
    return this.stationLinks.transfers
  }
  get parkingAccess() {
    return this.stationLinks.parkingAccess
  }
  get lots() {
    return this.stationLinks.lots
  }

  serves = new Map<number, Pattern[]>()
  private zones = new Map<number, Zone>()
  private stationIndex = new SpatialIndex<Stop>()
  private access = new Map<string, Map<number, WalkRoute>>()
  private refreshed = -Infinity

  constructor(city: City, graph: Graph, foot = new WalkNetwork(city)) {
    this.city = city
    this.foot = foot
    this.graph = graph
    const plan = city.transit
    for (const z of city.zones) this.zones.set(z.id, z)
    if (!plan?.stops.length) return
    const junctions = new SpatialIndex<Junction>()
    for (const node of graph.nodes.values()) {
      if (
        graph.outgoing
          .get(node.id)!
          .some((e) => e.road.kind === 'street' || e.road.kind === 'avenue')
      )
        junctions.insert(node, bounds([node]))
    }
    for (const stop of plan.stops) {
      this.stops.set(stop.id, stop)
      this.stationIndex.insert(stop, bounds([stop]))
      let best = 180
      const gate = stop.entrance ?? stop
      for (const node of junctions.within(bounds([gate], best))) {
        const gap = distance(gate, node)
        if (gap < best) {
          best = gap
          this.nodes.set(stop.id, node.id)
        }
      }
    }
    for (const line of plan.lines) {
      this.lines.set(line.id, line)
      const forward = this.pattern(line, 1, this.issues),
        backward = this.pattern(line, -1, this.issues)
      if (forward && line.mode !== 'bus') {
        const stops = line.stops.map((id) => this.stops.get(id)!)
        const exceptions = railIssues(line.mode, stops, forward.tracks)
        if (exceptions.length) this.railExceptions.set(line.id, exceptions)
      }
      if (!forward || !backward || !line.enabled) continue
      for (const pattern of [forward, backward]) {
        this.patterns.set(line.id * pattern.direction, pattern)
      }
    }
    this.serves = servedStops(this.patterns.values())
    this.refresh(0)
  }

  // The road editor needs stop positions and service patterns immediately.
  // Build the sidewalk graph only for a transfer or parking access query.
  private stationWalks() {
    const { foot } = this
    const lots: Stop[] = []
    const parkingAccess = new Map<number, WalkRoute>()
    const connections = new Map<number, Map<number, number>>()
    const transfers = new Map<number, Map<number, Point[]>>()
    for (const stop of this.stops.values()) {
      const gate = stop.entrance ?? stop
      if (stop.parking && this.nodes.has(stop.id)) {
        const node = this.graph.nodes.get(this.nodes.get(stop.id)!)!
        const link = foot.route(node, gate, 240)
        if (link) {
          lots.push(stop)
          parkingAccess.set(stop.id, foot.sidewalk(link))
        }
      }
    }
    for (const stop of this.stops.values()) {
      const nearby = new Map<number, number>()
      const paths = new Map<number, Point[]>()
      for (const other of this.stationIndex.within(bounds([stop], 280))) {
        if (stop === other) {
          nearby.set(stop.id, transferSeconds)
          continue
        }
        const a = stop.entrance ?? stop,
          b = other.entrance ?? other
        const path = foot.route(a, b, 220)
        if (!path) continue
        const link = foot.sidewalk(path)
        const metres = link.metres + distance(a, stop) + distance(b, other)
        nearby.set(other.id, transferSeconds + walking(metres))
        paths.set(other.id, [stop, ...link.points, other])
      }
      connections.set(stop.id, nearby)
      transfers.set(stop.id, paths)
    }
    return { lots, parkingAccess, connections, transfers }
  }

  private pattern(line: Line, direction: Direction, issues?: Map<number, string>) {
    const sequence = line.loop ? [...line.stops, line.stops[0]] : line.stops
    const stops = direction === 1 ? sequence : [...sequence].reverse()
    const pattern: Pattern = {
      line,
      direction,
      stops,
      paths: [],
      tracks: [],
      duration: [],
      offsets: [0],
    }
    if (line.mode !== 'bus') {
      const platforms = line.stops.map((id) => this.stops.get(id)!)
      pattern.tracks = alignment(platforms, line.mode, line.guides, line.loop, direction)
      pattern.duration = pattern.tracks.map((path) => timing(line.mode, path).seconds)
      return pattern
    }
    for (let i = 1; i < stops.length; i++) {
      const a = this.stops.get(stops[i - 1])!,
        b = this.stops.get(stops[i])!
      const origin = this.nodes.get(a.id),
        target = this.nodes.get(b.id)
      const path = origin && target && this.graph.route(origin, target, 0, 0, 0, 'bus')
      if (!path || !path.length) {
        const reason =
          !origin || !target
            ? 'No local junction within 180 m'
            : origin === target
              ? 'Same junction'
              : 'No bus route'
        issues?.set(line.id, `${reason} · ${a.name} → ${b.name}`)
        return
      }
      pattern.paths.push(path)
    }
    return pattern
  }

  refresh(time: number) {
    if (time - this.refreshed < 30) return
    this.refreshed = time
    for (const p of this.patterns.values()) Object.assign(p, runningTimes(this.graph, p))
  }

  // The display receives hourly road restrictions and delays from the worker.
  // Its bus routes may still refer to the hour when the city was loaded.
  inspectionPatterns() {
    const patterns: Pattern[] = []
    for (const line of this.lines.values()) {
      if (!line.enabled) continue
      if (line.mode !== 'bus') {
        for (const id of [line.id, -line.id]) {
          const p = this.patterns.get(id)
          if (p) patterns.push(p)
        }
        continue
      }
      const forward = this.pattern(line, 1)
      const reverse = this.pattern(line, -1)
      if (forward && reverse)
        for (const p of [forward, reverse]) patterns.push({ ...p, ...runningTimes(this.graph, p) })
    }
    return patterns
  }

  endpoint(id: number) {
    return id < 0 ? this.graph.nodes.get(-id) : this.zones.get(id)
  }

  approaches(id: number) {
    const distances = new Map<number, number>()
    for (const [stop, route] of this.walkRoutes(id)) distances.set(stop, route.metres)
    return distances
  }

  walkRoutes(id: number, door?: Driveway) {
    const key = door ? id + '/' + door.edge + '/' + door.x : String(id)
    let cached = this.access.get(key)
    if (cached) return cached
    cached = new Map()
    if (this.access.size >= 8192) this.access.delete(this.access.keys().next().value!)
    this.access.set(key, cached)
    const end = (door && this.foot.doorway(door)) ?? this.endpoint(id)
    if (!end) return cached
    const area = bounds('polygon' in end ? end.polygon : [end], accessSearchMetres)
    for (const stop of this.stationIndex.within(area)) {
      const route = platformWalk(this.foot, end, stop, accessSearchMetres)
      if (route) cached.set(stop.id, route)
    }
    return cached
  }
}

export function platformWalk(
  foot: WalkNetwork,
  end: Point | Zone,
  stop: Stop,
  limit: number,
): WalkRoute | undefined {
  const gate = stop.entrance ?? stop
  const internal = distance(gate, stop)
  const approach = foot.approach(end, gate, limit - internal)
  if (!approach) return
  const link = foot.sidewalk(approach)
  if (link.metres + internal > limit) return
  return {
    points: [...link.points, stop],
    metres: link.metres + internal,
    seconds: link.seconds + walking(internal),
  }
}
