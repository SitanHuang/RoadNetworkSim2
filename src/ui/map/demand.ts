import type { Game } from '../../city/game.ts'
import { at, length } from '../../core/geometry.ts'
import type { Point } from '../../core/model.ts'
import { demandFocus, endpoint } from '../roads/demand.ts'
import type { View } from '../view.ts'
import { stroke } from './drawing.ts'

export function drawDemand(ctx: CanvasRenderingContext2D, game: Game, v: View) {
  const focus = demandFocus(v)
  if (!focus) return
  const origin = endpoint(game, focus.from),
    destination = endpoint(game, focus.to)
  const edge = game.sim.graph.edges.get(focus.edge)
  if (!edge || !origin || !destination) return
  const points = edge.road.points
  const middle = at(points, length(points) / 2)
  const placed: { x: number; y: number; w: number }[] = []
  const z = v.zoom
  ctx.save()
  stroke(ctx, points, 7 / z, '#ffffffda')
  stroke(ctx, points, 4 / z, '#bd531e')
  ctx.translate(v.x - v.width / (2 * z), v.y - v.height / (2 * z))
  ctx.scale(1 / z, 1 / z)
  ctx.font = '600 12px "Segoe UI", Arial, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  function label(point: Point, text: string, tint: string) {
    const { x, y } = v.screen(point)
    if (x < 0 || x > v.width || y < 0 || y > v.height) return
    const w = Math.min(208, ctx.measureText(text).width + 14)
    const left = Math.min(v.width - w - 8, Math.max(25, x - w / 2))
    const positions = [y - 38, y + 18, y - 64, y + 44, y - 90, y + 70]
    const top = positions.find(
      (t) =>
        t > 20 &&
        t < v.height - 48 &&
        !placed.some((p) => Math.abs(p.y - t) < 24 && left < p.x + p.w + 4 && left + w + 4 > p.x),
    )
    if (top === undefined) return
    placed.push({ x: left, y: top, w })
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x, top + 10)
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.strokeStyle = tint
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, 4, 0, Math.PI * 2)
    ctx.fillStyle = tint
    ctx.fill()
    ctx.strokeStyle = 'white'
    ctx.stroke()
    ctx.fillRect(left, top, w, 20)
    ctx.fillStyle = 'white'
    ctx.fillText(text, left + 7, top + 10, w - 14)
  }
  label(origin.point, 'From · ' + origin.label, '#2f4757')
  label(destination.point, 'To · ' + destination.label, '#006976')
  label(middle, edge.road.name || 'Road ' + edge.road.id, '#9a421b')
  ctx.restore()
}
