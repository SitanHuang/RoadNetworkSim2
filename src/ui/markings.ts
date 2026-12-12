import type { Point, Road } from '../core/model.ts'
import type { Edge, Graph } from '../core/routes.ts'
import { at, distance, length, project } from '../core/geometry.ts'
import { lineTrims, parallel, pavement, rampLayout, trimLine } from './roadways.ts'
import { lanePose } from './trajectory.ts'
import { width } from './scale.ts'

type Context = CanvasRenderingContext2D

function paint(ctx: Context, points: Point[], w: number, color: string) {
  if (points.length < 2) return
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
  ctx.lineWidth = w
  ctx.strokeStyle = color
  ctx.stroke()
}

function arrow(ctx: Context, p: Point, angle: number, scale: number) {
  ctx.save()
  ctx.translate(p.x, p.y)
  ctx.rotate(angle)
  ctx.scale(scale, scale)
  ctx.lineWidth = 0.3
  ctx.strokeStyle = '#e1e6e8'
  ctx.beginPath()
  ctx.moveTo(-2, 0)
  ctx.lineTo(2, 0)
  ctx.moveTo(0.5, -0.82)
  ctx.lineTo(2, 0)
  ctx.lineTo(0.5, 0.82)
  ctx.stroke()
  ctx.restore()
}

export function signalPosition(graph: Graph, e: Edge, z: number, emphasis: boolean) {
  const line = Math.max(7 / z, e.setback - 2.5)
  return lanePose(graph, e, Math.max(0, e.length - line), e.road.lanes - 0.5, z, emphasis)
}

function stopLine(ctx: Context, graph: Graph, edge: Edge, z: number, emphasis: boolean) {
  if (
    edge.setback <= 2.5 ||
    edge.control === 'free' ||
    (edge.control === 'priority' && edge.primary)
  )
    return
  const lane = (edge.road.lanes - 1) / 2
  const p = lanePose(graph, edge, edge.length - edge.setback + 2.5, lane, z, emphasis)
  const half = width(edge.road, z, emphasis) / (edge.road.oneWay ? 2 : 4) / z - 0.5
  const x = Math.sin(p.a) * half,
    y = Math.cos(p.a) * half
  if (edge.control === 'priority') ctx.setLineDash([0.6, 0.6])
  paint(
    ctx,
    [
      { x: p.x - x, y: p.y + y },
      { x: p.x + x, y: p.y - y },
    ],
    0.38,
    '#eceff1',
  )
  ctx.setLineDash([])
}

export function markings(
  ctx: Context,
  graph: Graph,
  road: Road,
  z: number,
  emphasis: boolean,
  thematic: boolean,
) {
  if (road.closed) return
  const w = width(road, z, emphasis)
  if (w <= 7 && z <= 1.4) return
  const trim = lineTrims(graph, road)
  const points = trimLine(pavement(graph, road), trim.start, trim.end)
  if (points.length < 2) return
  if (!road.oneWay && !thematic) paint(ctx, points, Math.min(0.22, 0.85 / z), '#c8cfd388')
  if (z <= 1.4) return
  const lanes = road.oneWay ? road.lanes : 2 * road.lanes
  const spacing = w / (z * lanes)
  ctx.setLineDash([3, 6])
  for (let i = 1; i < lanes; i++) {
    if (i * 2 === lanes && !road.oneWay) continue
    paint(ctx, parallel(points, (i - lanes / 2) * spacing), 0.18, '#abb6bd')
  }
  ctx.setLineDash([])
  const forward = graph.edges.get(road.id)!
  stopLine(ctx, graph, forward, z, emphasis)
  const reverse = graph.edges.get(-road.id)
  if (reverse) stopLine(ctx, graph, reverse, z, emphasis)
  if (thematic || (!road.oneWay && road.kind !== 'highway')) return
  const total = length(points)
  if (total * z < 38) return
  const times = Math.max(1, Math.round((total * z) / 850))
  for (let i = 0; i < times; i++) {
    const d = (total * (i + 0.5)) / times
    const p = at(points, d),
      q = at(points, d + 0.5)
    const a = Math.atan2(q.y - p.y, q.x - p.x)
    for (let lane = 0; lane < lanes; lane++) {
      if (road.kind === 'highway' && lane % road.lanes !== Math.floor(road.lanes / 2)) continue
      const offset = (lane + 0.5 - lanes / 2) * spacing
      const pos = { x: p.x - Math.sin(a) * offset, y: p.y + Math.cos(a) * offset }
      arrow(ctx, pos, a + (!road.oneWay && offset < 0 ? Math.PI : 0), Math.max(0.8, 2.3 / z))
    }
  }
}

export function joinRamp(
  ctx: Context,
  graph: Graph,
  road: Road,
  z: number,
  color: string,
  emphasis: boolean,
) {
  const layout = rampLayout(graph, road)
  if (!layout?.connections.length) return
  const w = width(road, z, emphasis) / z
  for (const { head, span, main, side } of layout.connections) {
    const path = trimLine(
      layout.points,
      head ? 0 : layout.length - span,
      head ? layout.length - span : 0,
    )
    // At a merge the two pavements touch even if only one is a bridge.
    if (main.road.bridge && !road.bridge) paint(ctx, path, w, color)
    if (z <= 1.4 || main.road.lanes < 2) continue
    const adjacent = head
      ? main.next.find((e) => e.road.kind === main.road.kind && Math.cos(e.start - main.end) > 0.75)
      : graph.incoming
          .get(road.b)!
          .find(
            (e) =>
              e.road.kind === main.road.kind &&
              Math.cos(main.start - e.end) > 0.75 &&
              e.next.includes(main),
          )
    if (!adjacent) continue
    const shoulder: Point[] = []
    for (let i = 0; i < path.length; i++) {
      const p = path[head ? i : path.length - 1 - i]
      const d = project(adjacent.road.points, p).along
      const q = lanePose(
        graph,
        adjacent,
        adjacent.id > 0 ? d : adjacent.length - d,
        side === 1 ? adjacent.road.lanes - 0.6 : -0.4,
        z,
        emphasis,
      )
      if (distance(p, q) > w / 2 && i > 1) break
      shoulder.push(q)
    }
    if (length(shoulder) > 4) {
      ctx.setLineDash([1.2, 1.2])
      paint(ctx, shoulder, 0.25, '#e1e6e8')
      ctx.setLineDash([])
    }
  }
}
