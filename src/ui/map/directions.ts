import { at, distance } from '../../core/geometry.ts'
import type { Point } from '../../core/model.ts'
import { parallel } from '../roadways.ts'
import type { View } from '../view.ts'
import { stroke, type Context } from './drawing.ts'

export function separateDirections(v: View) {
  return (
    v.byDirection &&
    v.zoom >= 0.5 &&
    v.timeline === undefined &&
    (v.layer === 'speed' || v.layer === 'flow')
  )
}

// Screen y increases downwards, so the positive offset is to the
// driver's right on the road as drawn from its first to its last point.
export function paintDirections(
  ctx: Context,
  points: Point[],
  length: number,
  pixels: number,
  zoom: number,
  forward: string,
  reverse: string,
) {
  const offset = pixels / (4 * zoom)
  stroke(ctx, parallel(points, offset), offset * 2, forward)
  stroke(ctx, parallel(points, -offset), offset * 2, reverse)
  stroke(ctx, points, 0.85 / zoom, '#ffffffc0')
  if (length * zoom < 60 || pixels < 7) return
  const middle = length / 2
  const a = at(points, middle - 3 / zoom),
    b = at(points, middle + 3 / zoom)
  const span = distance(a, b)
  if (!span) return
  const p = at(points, middle)
  const dx = (b.x - a.x) / span,
    dy = (b.y - a.y) / span
  const radius = Math.min(2.8, pixels * 0.17) / zoom
  for (const side of [1, -1]) {
    const point = (along: number, across: number) => ({
      x: p.x + side * (along * dx - (offset + across) * dy),
      y: p.y + side * (along * dy + (offset + across) * dx),
    })
    const mark = [point(-radius, -radius), point(radius, 0), point(-radius, radius)]
    stroke(ctx, mark, 2.2 / zoom, '#13232d88')
    stroke(ctx, mark, 1.1 / zoom, '#ffffff')
  }
}
