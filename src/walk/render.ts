import type { City } from '../core/model.ts'
import type { Walking } from './system.ts'

const ink = '#0e7466'

export function drawPaths(ctx: CanvasRenderingContext2D, city: City, zoom: number) {
  if (!city.walk?.paths.length) return
  ctx.save()
  const scale = 1 / zoom
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const { points, bridge } of city.walk.paths) {
    ctx.beginPath()
    ctx.moveTo(points[0].x, points[0].y)
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
    ctx.setLineDash([])
    if (bridge) {
      ctx.strokeStyle = '#688d89'
      ctx.lineWidth = 5.5 * scale
      ctx.stroke()
    }
    ctx.strokeStyle = '#ffffffd9'
    ctx.lineWidth = 3.5 * scale
    ctx.stroke()
    ctx.strokeStyle = ink
    ctx.setLineDash([3 * scale, 3 * scale])
    ctx.lineWidth = 1.4 * scale
    ctx.stroke()
  }
  ctx.restore()
}

export function drawWalkers(
  ctx: CanvasRenderingContext2D,
  walking: Walking,
  time: number,
  zoom: number,
) {
  if (zoom < 0.2 || !walking.active) return
  const positions = walking.positions(time)
  const radius = Math.min(2.5, 1.15 + zoom * 0.8) / zoom
  const { a, e, f } = ctx.getTransform()
  ctx.save()
  ctx.beginPath()
  for (let i = 0; i < positions.length; i += 2) {
    const x = positions[i],
      y = positions[i + 1]
    if (
      x * a + e < 0 ||
      x * a + e > ctx.canvas.width ||
      y * a + f < 0 ||
      y * a + f > ctx.canvas.height
    )
      continue
    ctx.moveTo(x + radius, y)
    ctx.arc(x, y, radius, 0, Math.PI * 2)
  }
  ctx.fillStyle = ink
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 0.8 / zoom
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

export function drawCrossings(
  ctx: CanvasRenderingContext2D,
  crossings: readonly { a: { x: number; y: number }; b: { x: number; y: number } }[],
  zoom: number,
) {
  ctx.save()
  ctx.lineCap = 'butt'
  ctx.strokeStyle = '#bcdcd9'
  ctx.lineWidth = 2.6
  ctx.setLineDash([0.5, 0.65])
  ctx.beginPath()
  for (const { a, b } of crossings) {
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
  }
  ctx.globalAlpha = Math.min(0.82, zoom * 0.4)
  ctx.stroke()
  ctx.restore()
}
