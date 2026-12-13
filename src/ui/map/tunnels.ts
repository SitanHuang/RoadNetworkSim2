import type { Point, Road } from '../../core/model.ts'
import type { View } from '../view.ts'
import { width } from '../scale.ts'
import { accent, stroke, type Context } from './drawing.ts'

function portal(ctx: Context, end: Point, next: Point, size: number, z: number) {
  const angle = Math.atan2(next.y - end.y, next.x - end.x)
  const x = Math.sin(angle) * size,
    y = Math.cos(angle) * size
  stroke(
    ctx,
    [
      { x: end.x - x, y: end.y + y },
      { x: end.x + x, y: end.y - y },
    ],
    1.5 / z,
    '#50677c',
  )
}

// Paint the other level first so the active pavement covers every crossing.
export function roadContext(ctx: Context, v: View, roads: Road[]) {
  if (!v.underground && !roads.some((r) => r.tunnel)) return roads
  const z = v.zoom
  const active: Road[] = []
  const selected = v.selection?.type === 'road' ? v.selection.id : undefined
  const route = new Set(v.path.map(Math.abs))
  ctx.save()
  ctx.lineCap = 'butt'
  if (!v.underground) ctx.setLineDash([6 / z, 4 / z])
  for (const road of roads) {
    if (v.onLevel(road)) {
      active.push(road)
      continue
    }
    const highlight = selected === road.id || route.has(road.id)
    const w = width(road, z, v.lanesVisible)
    if (v.underground) {
      stroke(ctx, road.points, w / z, highlight ? '#007a8680' : '#86949b38')
    } else if (z >= 0.12 || highlight || v.tool === 'road') {
      stroke(
        ctx,
        road.points,
        Math.max(1.5, Math.min(5, w * 0.55)) / z,
        highlight ? accent : '#596f8280',
      )
      if (z >= 0.3 || highlight || v.tool === 'road') {
        const points = road.points
        const size = Math.max(3, w * 0.55) / z
        ctx.setLineDash([])
        portal(ctx, points[0], points[1], size, z)
        portal(ctx, points.at(-1)!, points.at(-2)!, size, z)
        ctx.setLineDash([6 / z, 4 / z])
      }
    }
  }
  ctx.restore()
  return active
}
