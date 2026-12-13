import { uTurnDepth } from '../core/alignment.ts'
import type { Car } from '../core/driving.ts'
import { lateralPosition } from '../core/driving.ts'
import type { Edge, Graph } from '../core/routes.ts'
import type { Point } from '../core/model.ts'
import { at, distance, mix } from '../core/geometry.ts'
import { nearestLane } from '../junctions/connections.ts'
import { rampLayout } from './roadways.ts'
import { width } from './scale.ts'

interface Pose extends Point {
  a: number
}
function anchor(p: Pose, length: number) {
  return { x: p.x + Math.cos(p.a) * length, y: p.y + Math.sin(p.a) * length }
}

function cross(from: Pose, to: Pose, t: number) {
  const handle = distance(from, to) * 0.38
  const a = anchor(from, handle),
    b = anchor(to, -handle)
  const mid = mix(a, b, t)
  const p = mix(mix(from, a, t), mid, t)
  const q = mix(mid, mix(b, to, t), t)
  return { ...mix(p, q, t), a: Math.atan2(q.y - p.y, q.x - p.x) }
}

export function lanePose(
  graph: Graph,
  edge: Edge,
  d: number,
  lane: number,
  z: number,
  emphasis: boolean,
): Pose {
  const road = edge.road
  const layout = rampLayout(graph, road)
  const points = layout?.points ?? road.points
  const along = (edge.id > 0 ? d : edge.length - d) * (layout ? layout.length / edge.length : 1)
  const p = points.length === 2 ? mix(points[0], points[1], along / edge.length) : at(points, along)
  let a = edge.start
  if (points.length > 2) {
    const dx = edge.id > 0 ? 0.75 : -0.75
    const prev = at(points, along - dx),
      next = at(points, along + dx)
    a = Math.atan2(next.y - prev.y, next.x - prev.x)
  }
  const spacing = width(road, z, emphasis) / (road.lanes * (road.oneWay ? 1 : 2)) / z
  const side = lane + 0.5 - (road.oneWay ? road.lanes / 2 : 0)
  const offset = spacing * side * (emphasis || z > 0.8 ? 1 : road.kind === 'street' ? 0.26 : 0.68)
  return { x: p.x - Math.sin(a) * offset, y: p.y + Math.cos(a) * offset, a }
}

// Before reservation, predict the nearest connected lane. Hold the current
// lateral position when the driver is still changing lanes on approach.
function predictedLane(from: Edge, to: Edge, lane: number) {
  const mask = from.connections.get(to.id)?.[Math.round(lane)]
  const aligned = Math.min(lane, to.road.lanes - 1)
  if (!mask || mask & (1 << Math.round(aligned))) return aligned
  return nearestLane(mask, Math.round(lane))
}

export function uTurnArc(graph: Graph, from: Edge, to: Edge, z: number, emphasis: boolean) {
  const depth = uTurnDepth(from)
  const start = lanePose(graph, from, from.length - depth, 0, z, emphasis)
  const end = lanePose(graph, to, depth, 0, z, emphasis)
  return { start, end, center: mix(start, end, 0.5), radius: distance(start, end) / 2 }
}

// Both halves of a turn use the same lane anchors and curve,
// so crossing the node changes the route index without moving the vehicle.
function transition(
  graph: Graph,
  from: Edge,
  to: Edge,
  lane: number,
  nextLane: number | undefined,
  offset: number,
  z: number,
  emphasis: boolean,
) {
  if (from.id === -to.id) {
    const depth = uTurnDepth(from)
    if (Math.abs(offset) >= depth) return
    const { start, center, radius } = uTurnArc(graph, from, to, z, emphasis)
    const a = start.a - (Math.PI * (offset + depth)) / (2 * depth)
    return { x: center.x - radius * Math.sin(a), y: center.y + radius * Math.cos(a), a }
  }
  const arriving = rampLayout(graph, from.road)
  const departing = rampLayout(graph, to.road)
  // A return ramp can join two tapers on opposite carriageways.
  const taper =
    arriving?.connections.some((c) => !c.head) || departing?.connections.some((c) => c.head)
      ? 15
      : 0
  const before = Math.min(from.length * 0.45, Math.max(taper, from.setback))
  const reverse = graph.edges.get(-to.id)
  const exitDepth = departing?.startDepth ? departing.startDepth + 4 : 0
  const after = Math.min(to.length * 0.45, Math.max(taper, exitDepth, reverse?.setback ?? before))
  if (offset <= -before || offset >= after) return
  const target = nextLane ?? predictedLane(from, to, lane)
  const start = lanePose(graph, from, from.length - before, lane, z, emphasis)
  const end = lanePose(graph, to, after, target, z, emphasis)
  return cross(start, end, (offset + before) / (before + after))
}

export function vehiclePose(
  graph: Graph,
  car: Car,
  time: number,
  fraction: number,
  z: number,
  emphasis: boolean,
) {
  const edge = graph.edges.get(car.path[0])!
  const road = edge.road
  const d = car.x + fraction * car.speed
  const lane = lateralPosition(car, time + fraction)
  let p: Pose | undefined
  if (car.path.length > 1 && d > edge.length - Math.max(edge.setback, 15)) {
    const next = graph.edges.get(car.path[1])!
    p = transition(graph, edge, next, lane, car.committed, d - edge.length, z, emphasis)
    if (!p && d >= edge.length) {
      const index = car.committed ?? predictedLane(edge, next, car.lane)
      p = lanePose(graph, next, Math.min(d - edge.length, next.length), index, z, emphasis)
    }
  }
  if (!p && car.approach !== undefined && d < edge.length * 0.45) {
    const previous = graph.edges.get(car.approach)
    if (previous?.to === edge.from)
      p = transition(graph, previous, edge, car.approachLane!, lane, d, z, emphasis)
  }
  p ??= lanePose(graph, edge, Math.min(d, edge.length), lane, z, emphasis)
  const w = width(road, z, emphasis)
  const spacing = w / (road.lanes * (road.oneWay ? 1 : 2))
  return { x: p.x, y: p.y, a: p.a, w, spacing, detailed: emphasis || z > 0.8 }
}
