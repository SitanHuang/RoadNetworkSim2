import { drawJourney } from './journey.ts'
import { returnArrow } from '../../junctions/overlay.ts'
import { drawDraft } from '../roads/road-edit.ts'
import { drawDriveways } from './driveways.ts'
import type { Game } from '../../city/game.ts'
import type { View } from '../view.ts'
import { pavement } from '../roadways.ts'
import { width } from '../scale.ts'
import { accent, colors, dot, ink, path, stroke, type Context } from './drawing.ts'

export function drawSelection(ctx: Context, game: Game, v: View) {
  if (v.laneEdit) return
  if (v.timeline === undefined) drawDriveways(ctx, game, v)
  const sim = game.sim,
    selected = v.selection,
    z = v.zoom
  for (const hit of [selected, v.hover]) {
    if (!hit) continue
    const color = v.tool === 'erase' ? '#b03725' : accent
    if (hit.type === 'node') {
      const p = sim.graph.nodes.get(hit.id)
      if (p) {
        dot(ctx, p, 6 / z, color)
        dot(ctx, p, 3 / z, 'white')
      }
    } else if (hit.type === 'road' && hit !== selected) {
      const r = game.city.roads.find((r) => r.id === hit.id)
      if (r)
        stroke(ctx, pavement(sim.graph, r), (width(r, z, v.lanesVisible) + 3) / z, color + '66')
    } else if (hit.type === 'zone' && hit !== selected) {
      const zone = game.city.zones.find((s) => s.id === hit.id)
      if (zone) stroke(ctx, [...zone.polygon, zone.polygon[0]], 1.5 / z, color)
    }
  }
}

export function drawPreview(ctx: Context, game: Game, v: View) {
  const sim = game.sim,
    z = v.zoom
  if (v.roadEdit) return drawDraft(ctx, game, v, v.roadEdit)
  if (v.section) return v.section.draw(ctx, v)
  if (v.comparison) {
    drawJourney(ctx, v)
    const route = v.comparison.current?.path
    if (route) {
      for (let i = 1; i < route.length; i++) {
        if (route[i] !== -route[i - 1]) continue
        const edge = sim.graph.edges.get(route[i - 1])
        if (edge) returnArrow(ctx, z, edge)
      }
    }
  }
  if (v.routeStart) dot(ctx, sim.graph.nodes.get(v.routeStart)!, 6 / z, accent)
  if (v.routeEnd) dot(ctx, sim.graph.nodes.get(v.routeEnd)!, 6 / z, '#ba4d25')
  if (v.dragging && v.pointer) {
    for (const r of game.city.roads)
      if (r.a === v.dragging || r.b === v.dragging)
        stroke(
          ctx,
          [v.pointer, sim.graph.nodes.get(r.a === v.dragging ? r.b : r.a)!],
          2 / z,
          accent,
        )
  }
  if (v.tool === 'walk' && v.points.length) {
    if (v.snap) {
      ctx.setLineDash([5 / z, 4 / z])
      stroke(ctx, [v.points.at(-1)!, v.snap], 1.5 / z, accent)
      ctx.setLineDash([])
    }
    if (v.points.length > 1) stroke(ctx, v.points, 2.5 / z, accent)
    for (const point of v.points) dot(ctx, point, 4 / z, accent)
  } else if (v.points.length && v.snap) {
    const preview = v.preview()
    if (v.tool === 'zone') {
      path(ctx, preview)
      ctx.fillStyle = colors[v.use] + '70'
      ctx.fill()
    }
    if (v.shape === 'curve' && v.tool === 'road') {
      ctx.setLineDash([5 / z, 4 / z])
      stroke(ctx, [...v.points, v.snap], 1 / z, ink)
      ctx.setLineDash([])
    }
    stroke(ctx, preview, (v.tool === 'road' ? 4 : 2) / z, accent)
    for (const p of v.points) dot(ctx, p, 4 / z, accent)
  }
  if (v.snap && (v.tool === 'road' || v.points.length)) {
    dot(ctx, v.snap, 5 / z, accent)
    dot(ctx, v.snap, 3 / z, 'white')
  }
}
