import type { ReachPlan } from '../../city/reach.ts'
import type { Point } from '../../core/model.ts'
import { accessSearchMetres, platformWalk } from '../../transit/network.ts'
import type { Game } from '../../city/game.ts'
import { colour } from '../../transit/colour.ts'
import { center } from '../../core/geometry.ts'
import type { Catchment } from '../catchment.ts'
import type { View } from '../view.ts'
import { visibleZone } from './zones.ts'
import { dot, path, stroke, type Context } from './drawing.ts'

const traces = new WeakMap<ReachPlan, Point[][]>()

// Reconstruct paths only for the selected origin. Each comparison has its
// own plans so edits and recalculations invalidate the trace with the report.
export function walkingLinks(game: Game, plan: ReachPlan, origin: number, target: number) {
  const cached = traces.get(plan)
  if (cached) return cached
  const network = game.sim.transit.network
  const link = (point: Point | undefined, zone: number, stop: number) =>
    platformWalk(
      network.foot,
      point ?? network.endpoint(zone)!,
      network.stops.get(stop)!,
      accessSearchMetres,
    )
  const paths: Point[][] = []
  const access = link(plan.accessPoint, origin, plan.legs[0].from)
  if (access) paths.push(access.points)
  for (let i = 1; i < plan.legs.length; i++) {
    const transfer = network.transfers.get(plan.legs[i - 1].to)?.get(plan.legs[i].from)
    if (transfer) paths.push(transfer)
  }
  const exit = link(plan.egressPoint, target, plan.legs.at(-1)!.to)
  if (exit) paths.push(exit.points.reverse())
  traces.set(plan, paths)
  return paths
}

function services(ctx: Context, game: Game, report: Catchment, z: number) {
  const { graph, transit } = game.sim
  const plan =
    report.origin === undefined ? undefined : report.trips.get(report.origin)?.transitPlan
  ctx.globalAlpha = plan ? 0.4 : 1
  const stops = new Set<number>()
  const buses = new Set<number>()
  for (const pattern of report.patterns) {
    const { line } = pattern
    if (line.mode !== 'bus' && pattern.direction < 0) continue
    const tint = colour(line) + 'a8'
    for (const id of pattern.stops) stops.add(id)
    for (const track of pattern.tracks) stroke(ctx, track, 1.7 / z, tint)
    for (const route of pattern.paths)
      for (const edge of route) {
        const id = Math.abs(edge)
        if (buses.has(id)) continue
        buses.add(id)
        stroke(ctx, graph.edges.get(edge)!.road.points, 1.3 / z, tint)
      }
  }
  for (const id of stops) {
    const stop = transit.network.stops.get(id)!
    dot(ctx, stop, 2 / z, '#374c56')
    dot(ctx, stop, 1.1 / z, '#fff')
  }
  ctx.globalAlpha = 1
  if (!plan) return
  for (const points of walkingLinks(game, plan, report.origin!, report.target)) {
    stroke(ctx, points, 5 / z, '#fff')
    ctx.setLineDash([5 / z, 3 / z])
    stroke(ctx, points, 3 / z, '#006457')
    ctx.setLineDash([])
  }
  for (const leg of plan.legs) {
    const pattern = report.patterns.find(
      (p) => p.line.id === leg.line && p.direction === leg.direction,
    )!
    const n = pattern.stops.length - 1
    const start = pattern.stops.indexOf(leg.from)
    const tint = colour(pattern.line)
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n
      if (pattern.line.mode === 'bus') {
        for (const id of pattern.paths[i])
          stroke(ctx, graph.edges.get(id)!.road.points, 3 / z, tint)
      } else stroke(ctx, pattern.tracks[i], 3 / z, tint)
      if (pattern.stops[i + 1] === leg.to) break
    }
    for (const id of [leg.from, leg.to]) {
      const stop = transit.network.stops.get(id)!
      dot(ctx, stop, 4 / z, tint)
      dot(ctx, stop, 2 / z, '#fff')
    }
  }
}

export function drawCatchment(ctx: Context, game: Game, v: View, report: Catchment) {
  const { city } = game
  ctx.save()
  const z = v.zoom
  for (const zone of city.zones) {
    if (!visibleZone(zone.polygon, v, 24 / z)) continue
    const colour = report.colour(zone.id)
    path(ctx, zone.polygon)
    ctx.closePath()
    ctx.fillStyle = colour + 'b8'
    ctx.fill()
    ctx.strokeStyle = colour
    ctx.lineWidth = 1 / z
    ctx.stroke()
  }
  if (report.mode === 'transit') services(ctx, game, report, z)
  for (const id of [report.origin, report.target]) {
    if (id === undefined) continue
    const zone = city.zones.find((z) => z.id === id)!
    const point = center(zone.polygon)
    const colour = id === report.target ? '#203747' : '#8d431f'
    path(ctx, zone.polygon)
    ctx.closePath()
    ctx.strokeStyle = colour
    ctx.lineWidth = 2 / z
    ctx.stroke()
    dot(ctx, point, 6 / z, '#fff')
    dot(ctx, point, 4 / z, colour)
    const label = (id === report.target ? 'To  ' : 'From  ') + zone.name
    ctx.font = '600 ' + 12 / z + 'px Arial'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const y = point.y + (id === report.target ? -20 : 20) / z
    ctx.lineWidth = 4 / z
    ctx.strokeStyle = '#fff'
    ctx.strokeText(label, point.x, y)
    ctx.fillStyle = colour
    ctx.fillText(label, point.x, y)
  }
  ctx.restore()
}
