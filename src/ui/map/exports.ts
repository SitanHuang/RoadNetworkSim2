import { center } from '../../core/geometry.ts'
import type { Game } from '../../city/game.ts'
import type { View } from '../view.ts'
import { accent, dot, stroke, type Context } from './drawing.ts'

export function tradeMap(v: View) {
  return (
    v.layer === 'growth' &&
    (v.growthMetric === 'output' ||
      v.growthMetric === 'orders' ||
      v.growthMetric === 'productivity')
  )
}

export function exportRoads(game: Game, id: number) {
  const path = game.land.readings.get(id)?.freightPath ?? []
  return path.flatMap((key) => game.sim.graph.edges.get(key)?.road ?? [])
}

export function drawExport(ctx: Context, game: Game, v: View) {
  if (!tradeMap(v) || v.selection?.type !== 'zone') return
  const id = v.selection.id
  const site = game.land.readings.get(id)
  if (!site?.gateway) return
  const roads = exportRoads(game, id)
  const u = 1 / v.zoom
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const road of roads) stroke(ctx, road.points, 6 * u, '#fff')
  for (const road of roads) stroke(ctx, road.points, 3 * u, accent)
  for (const road of roads)
    if (road.id === site.bottleneck?.road) stroke(ctx, road.points, 4 * u, '#c24e20')
  const end = game.sim.graph.nodes.get(site.freightTarget ?? site.gateway)
  if (end && site.gateway < 0) {
    const hub = game.city.zones.find((z) => z.id === -site.gateway!)
    if (hub) {
      const point = center(hub.polygon)
      ctx.setLineDash([4 * u, 4 * u])
      stroke(ctx, [end, point], 2 * u, accent)
      dot(ctx, point, 5 * u, accent)
    }
  }
  if (end) {
    dot(ctx, end, 6 * u, '#fff')
    dot(ctx, end, 4 * u, accent)
  }
  ctx.restore()
}
