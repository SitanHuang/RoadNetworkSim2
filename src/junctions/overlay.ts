import type { Point } from '../core/model.ts'
import { at, length } from '../core/geometry.ts'
import type { Edge } from '../core/routes.ts'
import type { Design, Roundabout } from './roundabout.ts'

type Context = CanvasRenderingContext2D
const blue = '#155b94'

function line(ctx: Context, points: Point[], width: number, color: string) {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function arrow(ctx: Context, a: Point, b: Point, size: number, color: string) {
  ctx.save()
  ctx.translate(b.x, b.y)
  ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x))
  ctx.scale(size, size)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-1, 0.55)
  ctx.lineTo(-0.75, 0)
  ctx.lineTo(-1, -0.55)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

export function returnArrow(ctx: Context, z: number, from: Edge) {
  // Draw the two directions separately so the return path stays visible
  // when the road is narrower than the arrowheads.
  const d = Math.min(35, from.length * z * 0.8)
  if (d < 18) return
  const radius = Math.min(9, Math.max(5, 1.75 * z))
  ctx.save()
  ctx.translate(from.to.x, from.to.y)
  ctx.rotate(from.end)
  ctx.scale(1 / z, 1 / z)
  const tip = { x: -d, y: -radius }
  ctx.beginPath()
  ctx.moveTo(-d, radius)
  ctx.arc(-radius - 2, 0, radius, Math.PI / 2, -Math.PI / 2, true)
  ctx.lineTo(tip.x, tip.y)
  for (const [color, size] of [
    ['#f8fafbbe', 4],
    [blue, 2],
  ] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = size
    ctx.stroke()
  }
  arrow(ctx, { x: 0, y: tip.y }, tip, 10, 'white')
  arrow(ctx, { x: 0, y: tip.y }, tip, 8, blue)
  ctx.restore()
}

export function drawMovements(ctx: Context, z: number, from: Edge, exits: Edge[]) {
  const length = Math.min(58 / z, from.length)
  const p = (d: number) => at(from.road.points, from.id > 0 ? from.length - d : d)
  if (from.next.some((exit) => exit.road === from.road)) returnArrow(ctx, z, from)
  else if (length * z > 23) {
    const path = Array.from({ length: 10 }, (_, i) => p(length * (1 - i / 14)))
    line(ctx, path, 4 / z, '#f8fafbbe')
    line(ctx, path, 2 / z, blue)
    const b = path.at(-1)!
    arrow(ctx, path[8], b, 10 / z, 'white')
    arrow(ctx, path[8], b, 8 / z, blue)
  }
  for (const e of exits) {
    if (e.road === from.road || from.next.includes(e) || e.length * z < 22) continue
    const d = Math.min(27 / z, e.length * 0.7)
    const q = at(e.road.points, e.id > 0 ? d : e.length - d)
    ctx.beginPath()
    ctx.arc(q.x, q.y, 6 / z, 0, Math.PI * 2)
    ctx.fillStyle = '#b63824'
    ctx.fill()
    line(
      ctx,
      [
        { x: q.x - 3 / z, y: q.y },
        { x: q.x + 3 / z, y: q.y },
      ],
      2 / z,
      'white',
    )
  }
}

export function drawPlan(
  ctx: Context,
  z: number,
  center: Point,
  design: Design,
  plan?: Roundabout,
) {
  ctx.beginPath()
  ctx.arc(center.x, center.y, plan?.forks ?? design.diameter / 2, 0, Math.PI * 2)
  ctx.strokeStyle = plan ? '#7b8b96' : '#ad402b'
  ctx.fillStyle = plan ? '#f4f9fd' : '#b638241d'
  ctx.lineWidth = 1 / z
  ctx.setLineDash([5 / z, 4 / z])
  ctx.fill()
  ctx.stroke()
  ctx.setLineDash([])
  if (!plan) return
  for (const { points, lanes } of plan.roads) line(ctx, points, 3.5 * lanes + 1.2, blue)
  for (const { points, lanes } of plan.roads) line(ctx, points, 3.5 * lanes, '#dbeaf4')
  for (const { points, lanes, kind, b } of plan.roads) {
    const d = length(points)
    if (lanes === 2) {
      ctx.setLineDash([1, 0.7])
      line(ctx, points, 0.16, '#728998')
      ctx.setLineDash([])
    }
    arrow(ctx, at(points, d * 0.4), at(points, d * 0.6), Math.min(2.5, 12 / z), blue)
    if (kind === 'ramp' && plan.nodes.find((n) => n.id === b)!.control === 'priority') {
      const q = at(points, d - 3)
      const r = at(points, d - 4)
      ctx.save()
      ctx.translate(q.x, q.y)
      ctx.rotate(Math.atan2(q.y - r.y, q.x - r.x))
      ctx.beginPath()
      ctx.moveTo(-1, -1.1)
      ctx.lineTo(1, 0)
      ctx.lineTo(-1, 1.1)
      ctx.closePath()
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = '#b63824'
      ctx.lineWidth = 0.35
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
  }
}
