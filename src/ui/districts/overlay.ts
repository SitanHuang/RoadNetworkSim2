import { area, inside } from '../../core/geometry.ts'
import type { City, Point } from '../../core/model.ts'
import { centroid } from '../../districts/model.ts'
import { accent, dot, path, type Context } from '../map/drawing.ts'
import { visibleZone } from '../map/zones.ts'
import type { View } from '../view.ts'
import type { Boundary } from './editor.ts'

function anchor(ring: Point[]) {
  const centre = centroid(ring)
  if (inside(ring, centre)) return centre
  // A concave district may contain two or more spans at the centroid's height.
  const x: number[] = []
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length]
    if (a.y > centre.y !== b.y > centre.y)
      x.push(a.x + ((b.x - a.x) * (centre.y - a.y)) / (b.y - a.y))
  }
  x.sort((a, b) => a - b)
  let widest = 0
  for (let i = 1; i < x.length; i += 2) {
    const width = x[i] - x[i - 1]
    if (width > widest) {
      widest = width
      centre.x = x[i] - width / 2
    }
  }
  return centre
}

type Reserve = (point: Point, width: number, height: number) => boolean

export function drawDistricts(ctx: Context, city: City, v: View, reserve: Reserve) {
  if (!city.districts?.length) return
  const active = v.tool === 'districts'
  if (!active && (!v.labels || v.tool === 'transit' || v.stationWalk)) return
  const zoom = v.zoom
  ctx.save()
  for (const d of city.districts) {
    const selected = d.id === v.district
    if ((selected && v.boundary) || !visibleZone(d.polygon, v, 120 / zoom)) continue
    if (active) {
      path(ctx, d.polygon)
      ctx.closePath()
      ctx.fillStyle = accent + (selected ? '22' : '0b')
      ctx.fill()
      ctx.lineWidth = (selected ? 4 : 3) / zoom
      ctx.strokeStyle = '#ffffffcc'
      ctx.stroke()
      ctx.strokeStyle = selected ? accent : '#425a66'
      ctx.lineWidth = (selected ? 2 : 1.25) / zoom
      if (!selected) ctx.setLineDash([6 / zoom, 3 / zoom])
      ctx.stroke()
      ctx.setLineDash([])
      if (v.boundary) for (const point of d.polygon) dot(ctx, point, 3 / zoom, '#425a66')
    }
    const span = Math.sqrt(area(d.polygon)) * zoom
    if (!v.labels || (!active && (span < 48 || span > Math.min(v.width, v.height)))) continue
    const p = anchor(d.polygon)
    ctx.font = '600 ' + 13 / zoom + 'px "Segoe UI", Arial, sans-serif'
    const name = d.name.toUpperCase()
    const width = ctx.measureText(name).width * zoom
    if (
      (!selected && width > Math.max(60, span * 1.5)) ||
      !reserve(p, Math.min(250, width) + 8, 20)
    )
      continue
    ctx.strokeStyle = '#ffffffef'
    ctx.lineWidth = 3.5 / zoom
    ctx.strokeText(name, p.x, p.y, 250 / zoom)
    ctx.fillStyle = selected ? '#005665' : '#2e4855'
    ctx.fillText(name, p.x, p.y, 250 / zoom)
  }
  ctx.restore()
}

export function drawBoundary(ctx: Context, v: View, draft: Boundary) {
  const points = draft.points
  const z = v.zoom
  ctx.save()
  const next = !draft.editing && draft.moving === undefined ? v.snap : undefined
  if (points.length) {
    path(ctx, points)
    if (next) ctx.lineTo(next.x, next.y)
    ctx.closePath()
    ctx.fillStyle = accent + '20'
    ctx.fill()
    ctx.lineWidth = 4 / z
    ctx.strokeStyle = '#ffffffce'
    ctx.stroke()
    ctx.lineWidth = 2 / z
    ctx.strokeStyle = accent
    if (next) ctx.setLineDash([6 / z, 4 / z])
    ctx.stroke()
    if (next) {
      ctx.setLineDash([])
      path(ctx, points)
      ctx.stroke()
    }
    for (const [i, point] of points.entries()) {
      dot(ctx, point, 6 / z, 'white')
      dot(ctx, point, 5 / z, accent)
      if (i !== draft.selected) dot(ctx, point, 3 / z, 'white')
    }
  }
  if (v.snap && (next || v.snapName === 'Insert corner')) {
    dot(ctx, v.snap, 5 / z, accent)
    dot(ctx, v.snap, 3 / z, 'white')
  }
  ctx.restore()
}
