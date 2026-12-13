import type { Point, Use } from '../../core/model.ts'
import type { View } from '../view.ts'
import { individual } from '../scale.ts'

export const colors: Record<Use, string> = {
  housing: '#7ca693',
  office: '#809fc7',
  retail: '#d7a25c',
  industry: '#a59f95',
  school: '#b695bc',
  stadium: '#d77c60',
  airport: '#8096a3',
  leisure: '#9eaf67',
  hospital: '#cf8088',
}
export const ink = '#24282b',
  accent = '#007a86'
export const speeds = [
  ['#c24130', '<20%'],
  ['#df7b34', '20–45%'],
  ['#d0a82b', '45–70%'],
  ['#39877a', '≥70% of limit'],
] as const
export const flows = [
  ['#bac3c6', '<5'],
  ['#78959e', '5–<15'],
  ['#35667a', '15–<30'],
  ['#183846', '30+ veh/min'],
] as const

export function overlays(v: View, navigating = false) {
  const muted =
    v.hideOutputTraffic ||
    (v.tool === 'districts' && (v.layer === 'network' || v.layer === 'zones')) ||
    (!!v.comparison?.current && v.comparison.mode !== 'car') ||
    !!v.stationWalk ||
    !!v.catchment ||
    (v.tool === 'transit' && v.muteRoads && (v.layer === 'network' || v.layer === 'zones'))
  const aggregate = !muted && v.vehicles && !individual(v.zoom, v.detail) && v.layer === 'network'
  return {
    muted,
    navigating,
    thematic: !v.stationWalk && !v.catchment && (v.layer === 'speed' || v.layer === 'flow'),
    zoning:
      v.layer === 'growth' ||
      v.layer === 'mobility' ||
      v.layer === 'zones' ||
      v.tool === 'zone' ||
      v.tool === 'districts',
    aggregate,
    movement: aggregate && v.detail === 'auto',
    labels: v.labels && (v.tool !== 'transit' || v.zoom > 1.5),
  }
}

export type Overlays = ReturnType<typeof overlays>
export type Context = CanvasRenderingContext2D

export function path(ctx: Context, points: Point[]) {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
}

export function stroke(ctx: Context, points: Point[], width: number, color: string) {
  path(ctx, points)
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke()
}

export function dot(ctx: Context, p: Point, radius: number, color: string) {
  ctx.beginPath()
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2)
  ctx.fillStyle = color
  ctx.fill()
}
