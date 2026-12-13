import type { Point } from '../core/model.ts'
import type { View } from '../ui/view.ts'
import type { Dispatch } from './dispatch.ts'

const colours = ['#cb532c', '#e8a434', '#218581', '#ae4224']

function ship(ctx: CanvasRenderingContext2D, load: number) {
  ctx.beginPath()
  ctx.moveTo(-40, -9)
  ctx.lineTo(29, -9)
  ctx.quadraticCurveTo(39, -8, 44, 0)
  ctx.quadraticCurveTo(39, 8, 29, 9)
  ctx.lineTo(-40, 9)
  ctx.closePath()
  ctx.fillStyle = '#293f50'
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = '#f5eee1'
  ctx.fillRect(-37, -6, 10, 12)
  ctx.fillStyle = '#607784'
  ctx.fillRect(-31, -5, 2, 10)
  for (let i = 0; i < load; i++) {
    const column = Math.floor(i / 4)
    ctx.fillStyle = colours[(i + column) % colours.length]
    ctx.fillRect(-24 + column * 5.8, (i % 4) * 3.6 - 7, 5.2, 3.2)
  }
}

function wagon(
  ctx: CanvasRenderingContext2D,
  index: number,
  load: number,
  length: number,
  zoom: number,
) {
  const height = Math.max(3, 4 / zoom)
  const half = length / 2
  ctx.beginPath()
  ctx.roundRect(-half, -height / 2, length, height, index === 0 ? [0, 1.5, 1.5, 0] : 0.4)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 1 / zoom
  ctx.stroke()
  ctx.fillStyle = index === 0 ? '#843b1c' : '#475258'
  ctx.fill()
  if (index === 0) {
    ctx.fillStyle = '#f4c654'
    ctx.fillRect(-half + 1, -height * 0.4, length - 3, height * 0.8)
    ctx.fillStyle = '#293f50'
    ctx.fillRect(half - 6, -height * 0.4, 2.5, height * 0.8)
    return
  }
  for (let i = 0; i < 2; i++) {
    const container = (index - 1) * 2 + i
    if (container >= load) break
    ctx.fillStyle = colours[container % colours.length]
    ctx.fillRect(i ? -half + 1 : 0.5, -height * 0.42, half - 1.5, height * 0.84)
  }
}

function visibleLayer(view: View) {
  return (
    view.vehicles &&
    (view.layer === 'network' ||
      view.tool === 'transit' ||
      (view.layer === 'growth' && view.growthMetric === 'orders'))
  )
}

export function freightHit(dispatch: Dispatch, view: View, time: number, cursor: Point) {
  if (!visibleLayer(view)) return
  const zoom = view.zoom
  function hit(point: Point, angle: number, length: number, width: number) {
    const x = cursor.x - point.x,
      y = cursor.y - point.y
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    return (
      Math.abs(x * cos + y * sin) <= length / 2 + 2 / zoom &&
      Math.abs(y * cos - x * sin) <= width / 2 + 3 / zoom
    )
  }
  for (const { id, cars } of dispatch.trains(time)) {
    if (zoom < 0.1) {
      if (hit(cars[2].point, cars[2].angle, 13 / zoom, 4 / zoom)) return id
    } else if (cars.some((c) => hit(c.point, c.angle, c.length, Math.max(3, 4 / zoom)))) return id
  }
  const scale = Math.max(1, 0.22 / zoom)
  for (const { id, point, angle } of dispatch.ships())
    if (hit(point, angle, 84 * scale, 18 * scale)) return id
}

export function drawFreight(
  ctx: CanvasRenderingContext2D,
  dispatch: Dispatch,
  view: View,
  time: number,
) {
  if (!visibleLayer(view)) return
  const z = view.zoom
  const visible = (p: Point, margin: number) =>
    Math.abs(p.x - view.x) < view.width / (2 * z) + margin &&
    Math.abs(p.y - view.y) < view.height / (2 * z) + margin
  for (const { point, angle, load } of dispatch.ships()) {
    const scale = Math.max(1, 0.22 / z)
    if (!visible(point, 46 * scale)) continue
    ctx.save()
    ctx.translate(point.x, point.y)
    ctx.rotate(angle)
    ctx.scale(scale, scale)
    ship(ctx, load)
    ctx.restore()
  }
  for (const { cars, load } of dispatch.trains(time)) {
    if (!visible(cars[2].point, 85 + 8 / z)) continue
    if (z < 0.1) {
      const { point, angle } = cars[2]
      ctx.save()
      ctx.translate(point.x, point.y)
      ctx.rotate(angle)
      ctx.scale(1 / z, 1 / z)
      wagon(ctx, 0, load, 13, 1)
      ctx.restore()
      continue
    }
    for (const [i, { point, angle, length }] of cars.entries()) {
      ctx.save()
      ctx.translate(point.x, point.y)
      ctx.rotate(angle)
      wagon(ctx, i, load, length, z)
      ctx.restore()
    }
  }
}
