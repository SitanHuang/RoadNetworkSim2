import type { Point, Road } from '../core/model.ts'
import type { Edge, Graph } from '../core/routes.ts'
import { at, distance, length, mix } from '../core/geometry.ts'
import { mergeLane } from '../core/ramps.ts'
import { width } from './scale.ts'

type Connection = { highway: Edge; head: boolean; span: number; side: number }
type Layout = { points: Point[]; length: number; connections: Connection[] }
const layouts = new WeakMap<Graph, Map<Road, Layout>>()

export function trimLine(points: Point[], start: number, end: number) {
  if (!start && !end) return points
  const result: Point[] = []
  const last = end ? length(points) - end : Infinity
  if (last <= start) return result
  let d = 0
  for (let i = 1; i < points.length && d < last; i++) {
    const p = points[i - 1],
      q = points[i],
      step = distance(p, q)
    if (step && d + step > start) {
      if (!result.length) result.push(mix(p, q, (start - d) / step))
      result.push(d + step >= last ? mix(p, q, (last - d) / step) : q)
    }
    d += step
  }
  return result
}

export function parallel(points: Point[], offset: number) {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(i + 1, points.length - 1)]
    const k = offset / (distance(a, b) || 1)
    return { x: p.x - (b.y - a.y) * k, y: p.y + (b.x - a.x) * k }
  })
}

function vector(p: Point, a: number, d: number) {
  return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d }
}

// A one-way ramp diverges from, or joins, a lane away from the mainline
// centre. Blend that lane into the surveyed ramp outside the taper.
function connect(ramp: Edge, main: Edge, head: boolean, lane: number) {
  const direction = head ? main.end : main.start
  const theta = direction + (head ? 0 : Math.PI)
  const lanes = main.road.lanes
  const side = main.road.oneWay && lane === 0 && lanes > 1 ? -1 : 1
  const offset = main.road.oneWay
    ? (side * (lanes - ramp.road.lanes)) / 2
    : lanes - ramp.road.lanes / 2
  const tip = vector(head ? ramp.from : ramp.to, direction + Math.PI / 2, offset * 3.5)
  const sine = Math.sin(direction - (head ? ramp.start : ramp.end))
  const cut = Math.min(ramp.length * 0.44, 110, Math.max(45, 21 / Math.max(0.1, Math.abs(sine))))
  const atCut = (extra: number) =>
    at(ramp.road.points, head ? cut + extra : ramp.length - cut - extra)
  const end = atCut(0),
    next = atCut(1)
  const handle = distance(tip, end) * 0.36
  const startGuide = vector(tip, theta, handle)
  const endGuide = vector(end, Math.atan2(next.y - end.y, next.x - end.x), -handle)
  const path = [tip]
  for (let i = 1; i < 24; i++) {
    const t = i / 24,
      mid = mix(startGuide, endGuide, t)
    path.push(mix(mix(mix(tip, startGuide, t), mid, t), mix(mid, mix(endGuide, end, t), t), t))
  }
  const connection: Connection = { highway: main, head, span: length(path), side }
  return { path, cut, connection }
}

function shape(graph: Graph, ramp: Edge): Layout {
  const approach = graph.incoming
    .get(ramp.from.id)!
    .find((e) => e.road.kind === 'highway' && e.next.includes(ramp))
  const exit = ramp.next.find((e) => e.road.kind === 'highway')
  const head = approach && connect(ramp, approach, true, mergeLane(approach, ramp)!)
  const tail = exit && connect(ramp, exit, false, mergeLane(ramp, exit)!)
  const connections: Connection[] = []
  let points = trimLine(ramp.road.points, head?.cut ?? 0, tail?.cut ?? 0)
  if (head) {
    points = head.path.concat(points)
    connections.push(head.connection)
  }
  if (tail) {
    points = points.concat(tail.path.reverse())
    connections.push(tail.connection)
  }
  return { points, length: length(points), connections }
}

export function rampLayout(graph: Graph, road: Road) {
  if (road.kind !== 'ramp' || road.roundabout || !road.oneWay || road.closed) return
  let current = layouts.get(graph)
  if (!current) layouts.set(graph, (current = new Map()))
  let layout = current.get(road)
  if (!layout) {
    layout = shape(graph, graph.edges.get(road.id)!)
    current.set(road, layout)
  }
  return layout
}

export function pavement(graph: Graph, road: Road) {
  return rampLayout(graph, road)?.points ?? road.points
}

export function lineTrims(graph: Graph, road: Road) {
  const forward = graph.edges.get(road.id)
  const reverse = graph.edges.get(-road.id)
  function depth(edge?: Edge) {
    if (!edge) return 0
    if (road.kind === 'highway' && edge.control === 'priority' && edge.primary) return 0
    return Math.max(0, edge.setback - 2.5)
  }
  return { start: depth(reverse), end: depth(forward) }
}

// Stop a ramp's bridge casing before the receiving pavement. On a grade
// separation the two roads have no shared endpoint and the casing continues.
export function bridgeCasing(graph: Graph, road: Road, z: number) {
  const layout = rampLayout(graph, road)
  if (!layout) return road.points
  const ramp = graph.edges.get(road.id)!
  function trim(node: number, a: number) {
    let d = 0
    const edges = [...graph.incoming.get(node)!, ...graph.outgoing.get(node)!]
    for (const e of edges) {
      if (e.road === road) continue
      const angle = e.from.id === node ? e.start : e.end
      const cross = Math.max(0.18, Math.abs(Math.sin(a - angle)))
      const w = (width(e.road, z) + width(road, z) + 2) / (2 * z)
      d = Math.max(d, w / cross)
    }
    return Math.min(d, layout!.length * 0.4)
  }
  return trimLine(layout.points, trim(road.a, ramp.start), trim(road.b, ramp.end))
}
