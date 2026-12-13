import { center } from '../../core/geometry.ts'
import type { Zone } from '../../core/model.ts'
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

function roads(game: Game, id: number) {
  const path = game.land.readings.get(id)?.freightPath ?? []
  return path.flatMap((key) => game.sim.graph.edges.get(key)?.road ?? [])
}

function freightArea(game: Game, id: number) {
  const terminal = game.sim.hubs.find((h) => h.id === id)
  const sites = terminal
    ? game.city.zones.filter((z) => z.enterprise?.gateway === -id).map((z) => z.id)
    : [id]
  const track = game.sim.dispatch.track(id)
  return { terminal, sites, track }
}

export function exportExtent(game: Game, zone: Zone) {
  const { terminal, sites, track } = freightArea(game, zone.id)
  const points = sites.flatMap((id) =>
    roads(game, id).flatMap((r) => [r.points[0], r.points.at(-1)!]),
  )
  if (!terminal && !points.length) return []
  if (track) points.push(...track)
  if (terminal?.berth) points.push(terminal.berth)
  points.push(...zone.polygon)
  return points
}

export function drawExport(ctx: Context, game: Game, v: View) {
  if (!tradeMap(v)) return
  const u = 1 / v.zoom
  const selected = v.selection?.type === 'zone' ? v.selection.id : undefined
  if (v.growthMetric === 'orders')
    for (const hub of game.sim.hubs) {
      const track = game.sim.dispatch.track(hub.id)
      const port = track?.[0] ?? hub.berth
      if (!port) continue
      const color = hub.id === selected ? '#975d27' : '#708089'
      ctx.save()
      if (track) {
        stroke(ctx, track, 4 * u, '#fff')
        stroke(ctx, track, 2 * u, color)
        dot(ctx, track.at(-1)!, 4 * u, color)
      }
      ctx.setLineDash([4 * u, 4 * u])
      stroke(ctx, [port, hub.point], 2 * u, color)
      dot(ctx, port, 4 * u, color)
      ctx.restore()
    }
  if (!selected) return
  const { terminal, sites } = freightArea(game, selected)
  for (const id of sites) {
    const site = game.land.readings.get(id)
    if (!site?.gateway) continue
    const sections = roads(game, id)
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const road of sections) stroke(ctx, road.points, 6 * u, '#fff')
    for (const road of sections) stroke(ctx, road.points, 3 * u, accent)
    if (!terminal)
      for (const road of sections)
        if (road.id === site.bottleneck?.road) stroke(ctx, road.points, 4 * u, '#c24e20')
    const end = game.sim.graph.nodes.get(site.freightTarget ?? site.gateway)
    const hub = site.gateway < 0 ? game.sim.hubs.find((h) => h.id === -site.gateway!) : undefined
    if (end && hub) {
      ctx.setLineDash([4 * u, 4 * u])
      stroke(ctx, [end, hub.point], 2 * u, accent)
      dot(ctx, hub.point, 5 * u, accent)
    }
    if (end) {
      dot(ctx, end, 6 * u, '#fff')
      dot(ctx, end, 4 * u, accent)
    }
    if (terminal && site.freightOrigin) {
      const source = game.city.zones.find((z) => z.id === id)
      const gate = game.sim.graph.nodes.get(site.freightOrigin)
      if (source && gate) {
        const p = center(source.polygon)
        stroke(ctx, [p, gate], 2 * u, accent)
        dot(ctx, p, 4 * u, accent)
      }
    }
    ctx.restore()
  }
}
