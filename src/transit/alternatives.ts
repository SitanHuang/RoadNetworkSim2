import { colour } from './colour.ts'
import type { Trip } from '../core/demand.ts'
import type { Point } from '../core/model.ts'
import type { Graph } from '../core/routes.ts'
import type { Simulation } from '../core/simulation.ts'
import { roadTime } from '../core/travel-time.ts'
import type { Leg, Mode, TransitFrame } from './model.ts'
import { servedStops, transferSeconds, type Pattern, type TransitNetwork } from './network.ts'
import { inspectJourney, preferences } from './planner.ts'
import { parkingSeconds } from './walking.ts'

export interface Step {
  label: string
  seconds: number
  points: Point[]
  mode: Mode | 'car' | 'walk' | 'park' | 'wait'
  path?: number[]
  line?: number
  color?: string
  from?: number
  to?: number
}

export interface Option {
  seconds: number
  cost: number
  reliability?: number
  steps: Step[]
  path?: number[]
}

export interface Alternatives {
  time: number
  car?: Option
  walk?: Option
  transit?: Option
  park?: Option
}

// Keep the inspection geometry independent of mutable road and platform data.
function polyline(points: Point[]) {
  const result: Point[] = []
  for (const { x, y } of points) {
    const prior = result.at(-1)
    if (prior?.x !== x || prior.y !== y) result.push({ x, y })
  }
  return result
}

function streets(graph: Graph, path: number[]) {
  return path.flatMap((id) => {
    const points = graph.edges.get(id)!.road.points
    return id > 0 ? points : [...points].reverse()
  })
}

function drive(graph: Graph, path: number[], label: string): Step {
  return {
    label,
    mode: 'car',
    path,
    seconds: roadTime(graph, path),
    points: polyline(streets(graph, path)),
  }
}

// A passenger may stay on board across the first stop on a loop.
// Offsets include dwell at intermediate stops, but the final run ends on arrival.
function ride(network: TransitNetwork, p: Pattern, leg: Leg): Step {
  const origin = network.stops.get(leg.from)!
  const target = network.stops.get(leg.to)!
  const n = p.duration.length
  const path: number[] = []
  const points: Point[] = [origin]
  let seconds = 0
  const start = p.stops.indexOf(leg.from)
  for (let offset = 0; offset < n; offset++) {
    const i = (start + offset) % n
    const last = p.stops[i + 1] === leg.to
    seconds += last ? p.duration[i] : p.offsets[i + 1] - p.offsets[i]
    if (p.line.mode === 'bus') path.push(...p.paths[i])
    else points.push(...p.tracks[i])
    if (last) break
  }
  if (path.length) points.push(...streets(network.graph, path))
  points.push(target)
  return {
    label: p.line.name + ' · ' + origin.name + ' → ' + target.name,
    mode: p.line.mode,
    from: leg.from,
    to: leg.to,
    line: leg.line,
    color: colour(p.line),
    seconds,
    points: polyline(points),
    ...(path.length ? { path } : {}),
  }
}

function itinerary(
  sim: Simulation,
  trip: Trip,
  frame: TransitFrame,
  patterns: Map<number, Pattern>,
  serves: Map<number, Pattern[]>,
  access: 'walk' | 'park',
): Option | undefined {
  const { network, state } = sim.transit
  const journey = inspectJourney(network, state, trip, { access, serves, frame })
  if (!journey) return
  const steps: Step[] = []
  const { legs, parkingNode, cost } = journey
  let path: number[] | undefined
  for (const [index, leg] of legs.entries()) {
    const stop = network.stops.get(leg.from)!
    const p = patterns.get(leg.line * leg.direction)!
    let link: Point[]
    let seconds = leg.walk
    if (index) {
      const previous = network.stops.get(legs[index - 1].to)!
      steps.push({
        mode: 'wait',
        label: 'Change platforms at ' + previous.name,
        seconds: transferSeconds,
        points: polyline([previous]),
      })
      link = network.transfers.get(previous.id)!.get(stop.id) ?? [stop]
      seconds -= transferSeconds
    } else if (parkingNode !== undefined) {
      path = sim.graph.route(trip.origin, parkingNode)!.slice()
      steps.push(drive(sim.graph, path, 'Drive to ' + stop.name))
      const parking = network.parkingAccess.get(stop.id)!
      steps.push({
        mode: 'park',
        label: 'Park at ' + stop.name,
        seconds: parkingSeconds,
        points: polyline([parking.points[0]]),
      })
      link = [...parking.points, stop]
      seconds -= parkingSeconds
    } else link = network.walkRoutes(trip.source).get(stop.id)!.points
    if (seconds > 0)
      steps.push({ mode: 'walk', label: 'Walk to ' + stop.name, seconds, points: polyline(link) })
    if (leg.wait)
      steps.push({
        mode: 'wait',
        label: 'Wait for ' + p.line.name,
        seconds: leg.wait,
        points: polyline([stop]),
      })
    steps.push(ride(network, p, leg))
  }
  if (journey.egress) {
    const link = network.walkRoutes(trip.destination).get(legs.at(-1)!.to)!
    steps.push({
      mode: 'walk',
      label: 'Walk to destination',
      seconds: journey.egress,
      points: polyline(link.points).reverse(),
    })
  }
  return {
    cost,
    reliability: journey.reliability,
    steps,
    seconds: steps.reduce((sum, step) => sum + step.seconds, 0),
    path,
  }
}

export function alternatives(sim: Simulation, from: number, to: number): Alternatives {
  const { graph, transit, time } = sim
  const result: Alternatives = { time }
  const a = graph.nodes.get(from),
    b = graph.nodes.get(to)
  if (!a || !b || from === to) return result
  const path = graph.route(from, to)?.slice()
  if (path) {
    const step = drive(graph, path, 'Drive to destination')
    result.car = { steps: [step], path, cost: step.seconds, seconds: step.seconds }
  }
  const walk = transit.network.foot.route(a, b, 4000)
  if (walk) {
    const { seconds, points } = walk
    result.walk = {
      steps: [{ mode: 'walk', label: 'Walk to destination', seconds, points: polyline(points) }],
      cost: seconds * preferences().walk,
      seconds,
    }
  }
  const services = transit.network.inspectionPatterns()
  if (!services.length) return result
  const frame = transit.frame()
  const patterns = new Map(services.map((p) => [p.line.id * p.direction, p]))
  const serves = servedStops(services)
  const trip: Trip = {
    source: -from,
    destination: -to,
    origin: from,
    target: to,
    start: time,
    purpose: 'Through',
  }
  result.transit = itinerary(sim, trip, frame, patterns, serves, 'walk')
  if (transit.network.lots.length)
    result.park = itinerary(sim, trip, frame, patterns, serves, 'park')
  return result
}
