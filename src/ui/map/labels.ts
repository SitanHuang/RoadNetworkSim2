import type { Game } from '../../city/game.ts'
import { landSurvey, isLandMetric } from '../land/maps.ts'
import { zoneLabel } from '../density.ts'
import { uses, type City, type Road, type Point } from '../../core/model.ts'
import { at, area, center, length, project, inside } from '../../core/geometry.ts'
import { labels as landmarkInk } from '../landmarks.ts'
import { pavement } from '../roadways.ts'
import { width } from '../scale.ts'
import type { View } from '../view.ts'
import { stroke, dot, ink, type Context, type Overlays } from './drawing.ts'
import { visibleZone } from './zones.ts'
import { drawZoneAccess } from './network.ts'
import { drawDistricts } from '../districts/overlay.ts'
import { shipments } from '../../economy/enterprise.ts'
import { buildingProfile, projectLabel } from './buildings.ts'

type Reserve = (point: Point, w: number, h: number) => boolean
const candidates = [
  [0, 0],
  [0, -0.24],
  [0, 0.24],
  [-0.24, 0],
  [0.24, 0],
  [0.22, 0.22],
  [-0.22, -0.22],
  [0.22, -0.22],
  [-0.22, 0.22],
  [-0.34, -0.34],
  [0.34, -0.34],
  [0.34, 0.34],
  [-0.34, 0.34],
]

function zonePosition(
  city: City,
  v: View,
  p: Point,
  xy: Point[],
  tw: number,
  th: number,
  reserve: Reserve,
) {
  const z = v.zoom
  const spanX = Math.max(...xy.map((q) => q.x)) - Math.min(...xy.map((q) => q.x))
  const spanY = Math.max(...xy.map((q) => q.y)) - Math.min(...xy.map((q) => q.y))
  for (const [i, j] of candidates) {
    const q = { x: p.x + spanX * i, y: p.y + spanY * j }
    if (!inside(xy, q)) continue
    let clear = true
    for (const road of v.nearby(city, q, Math.max(30, tw / z)).roads) {
      if (road.tunnel) continue
      const snap = project(road.points, q)
      const w = width(road, z, v.lanesVisible)
      if (
        Math.abs(snap.point.x - q.x) * z < (tw + w) / 2 + 2 &&
        Math.abs(snap.point.y - q.y) * z < (th + w) / 2 + 1
      ) {
        clear = false
        break
      }
    }
    if (clear && reserve(q, tw, th)) return q
  }
}

function drawZoneLabels(
  ctx: Context,
  game: Game,
  v: View,
  { labels, zoning }: Overlays,
  reserve: Reserve,
) {
  const city = game.city,
    z = v.zoom,
    chosen = v.selection
  const readings =
    v.layer === 'growth' && isLandMetric(v.growthMetric)
      ? landSurvey(game, v.growthMetric).labels
      : undefined
  for (const zone of city.zones) {
    if (chosen?.type === 'zone' && chosen.id === zone.id)
      drawZoneAccess(ctx, game, zone, center(zone.polygon), z)
    if (!labels || !visibleZone(zone.polygon, v, (zone.name.length * 6 + 20) / z)) continue
    const p = center(zone.polygon)
    const size = Math.sqrt(area(zone.polygon)) * z
    if (size < 42 || (zone.automatic && size < 130)) continue
    const project =
      v.lots &&
      v.layer === 'network' &&
      !zoning &&
      v.tool !== 'transit' &&
      (zone.abandoned || zone.construction)
        ? projectLabel(buildingProfile(zone))
        : ''
    if (zone.name.startsWith('Block ') && !zoning && !project) continue
    const text = zone.name.toUpperCase()
    const cargo =
      zone.hub && size > 68 && v.layer === 'network'
        ? (zone.hub === 'rail' ? 'Rail yard' : 'Dock') +
          ' · ' +
          game.sim.dispatch.report(zone.id).queued +
          ' waiting'
        : ''
    const subtitle =
      zoning && size > 73
        ? v.layer === 'growth' || v.layer === 'mobility'
          ? (readings?.get(zone.id) ?? uses[zone.use])
          : zoneLabel(city, zone)
        : cargo ||
          project ||
          (size > 90 && v.layer === 'network' && shipments(zone) > 0
            ? Math.ceil(shipments(zone) * game.scale) + ' loads/day'
            : '')
    const tw = Math.max(
      subtitle.length * 5.3,
      text.length * (/[^\x00-\x7F]/.test(text) ? 11 : 6.65),
    )
    const th = subtitle ? 28 : 14
    let label = zonePosition(city, v, p, zone.polygon, tw, th, reserve)
    const statusOnly = !label && !!project
    if (statusOnly)
      label = zonePosition(city, v, p, zone.polygon, project.length * 5.4, 14, reserve)
    if (!label) continue
    ctx.font = `500 ${10.5 / z}px Arial`
    ctx.letterSpacing = `${0.55 / z}px`
    ctx.lineWidth = 2.25 / z
    ctx.strokeStyle = '#fbfbfaeb'
    const y = subtitle ? label.y - 6 / z : label.y
    if (!statusOnly) {
      ctx.strokeText(text, label.x, y)
      ctx.fillStyle = landmarkInk[zone.use] ?? '#3c454c'
      ctx.fillText(text, label.x, y)
    }
    ctx.letterSpacing = '0px'
    if (subtitle) {
      ctx.font = `${10 / z}px Arial`
      if (project) ctx.fillStyle = zone.abandoned ? '#8e4a32' : '#885724'
      const line = statusOnly ? label.y : y + 13 / z
      ctx.strokeText(subtitle, label.x, line)
      ctx.fillText(subtitle, label.x, line)
    }
  }
}

function clearOfRoads(game: Game, v: View, road: Road, label: Point, half: number, a: number) {
  const z = v.zoom
  for (const other of v.nearby(game.city, label, half + 24 + 8 / z).roads) {
    if (other === road || !v.onLevel(other)) continue
    const line = pavement(game.sim.graph, other)
    const clearance = width(other, z, v.lanesVisible) / 2 + 7
    for (let d = -half; d <= half; d += 7 / z) {
      const q = { x: label.x + Math.cos(a) * d, y: label.y + Math.sin(a) * d }
      if (project(line, q).distance * z < clearance) return false
    }
  }
  return true
}

function drawRoadLabels(
  ctx: Context,
  game: Game,
  v: View,
  roads: Road[],
  { labels, thematic }: Overlays,
  reserve: Reserve,
) {
  const z = v.zoom
  for (const road of roads) {
    const arrow =
      road.oneWay && !road.closed && (z > 0.45 || v.tool === 'road') && (z <= 1.4 || thematic)
    const name = labels && (z > 0.55 || road.kind !== 'street') ? road.name : ''
    if (!name && !arrow) continue
    const line = pavement(game.sim.graph, road)
    const len = length(line),
      w = width(road, z, v.lanesVisible)
    const markDirection = arrow && len * z > 32
    const markName = name && len * z > name.length * 6 + 28
    if (!markDirection && !markName) continue
    const p = at(line, len / 2),
      q = at(line, len / 2 + 1)
    const a = Math.atan2(q.y - p.y, q.x - p.x)
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(a)
    if (markDirection) {
      stroke(
        ctx,
        [
          { x: -3 / z, y: -2 / z },
          { x: 0, y: 0 },
          { x: -3 / z, y: 2 / z },
        ],
        1.3 / z,
        'white',
      )
    }
    if (markName) {
      if (Math.cos(a) < 0) ctx.rotate(Math.PI)
      const y = -(w / 2 + 9) / z
      const sign = Math.cos(a) < 0 ? -1 : 1
      const label = { x: p.x - Math.sin(a) * y * sign, y: p.y + Math.cos(a) * y * sign }
      const half = (name.length * 3) / z
      if (clearOfRoads(game, v, road, label, half, a) && reserve(label, name.length * 6 + 24, 32)) {
        ctx.font = `${11 / z}px Arial`
        ctx.lineWidth = 3 / z
        ctx.strokeStyle = '#f8f9f9'
        ctx.strokeText(name, 0, y)
        ctx.fillStyle = '#596064'
        ctx.fillText(name, 0, y)
      }
    }
    ctx.restore()
  }
}

function drawJunctionLabels(ctx: Context, game: Game, v: View, { labels }: Overlays) {
  const city = game.city,
    z = v.zoom
  for (const n of city.nodes)
    if (n.gateway) {
      const e = game.sim.graph.outgoing.get(n.id)?.[0]
      const angle = e ? e.start + Math.PI : 0
      ctx.save()
      ctx.translate(n.x, n.y)
      ctx.rotate(angle)
      ctx.scale(1 / z, 1 / z)
      stroke(
        ctx,
        [
          { x: 0, y: 0 },
          { x: 13, y: 0 },
        ],
        1.4,
        ink,
      )
      stroke(
        ctx,
        [
          { x: 8, y: -4 },
          { x: 13, y: 0 },
          { x: 8, y: 4 },
        ],
        1.4,
        ink,
      )
      ctx.restore()
      if (labels) {
        ctx.font = `${11 / z}px Arial`
        ctx.fillStyle = '#31383d'
        ctx.fillText(
          n.gateway.name,
          n.x + (Math.cos(angle) * 13) / z,
          n.y + (Math.sin(angle) * 13 - 12) / z,
        )
      }
    }
  if (v.nodes || v.tool === 'road' || (v.tool === 'route' && !v.comparison?.current))
    for (const n of city.nodes) {
      dot(ctx, n, 4.2 / z, ink)
      dot(ctx, n, 2.5 / z, 'white')
    }
}

// District labels take precedence over road names in the same screen space.
export function drawLabels(ctx: Context, game: Game, v: View, roads: Road[], layers: Overlays) {
  const z = v.zoom
  const tags: { x: number; y: number; w: number; h: number }[] = []
  function reserve(p: Point, w: number, h: number) {
    if (
      tags.some(
        (t) => Math.abs(t.x - p.x) * z < (t.w + w) / 2 && Math.abs(t.y - p.y) * z < (t.h + h) / 2,
      )
    )
      return false
    tags.push({ ...p, w, h })
    return true
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  drawDistricts(ctx, game.city, v, reserve)
  if (!v.underground) drawZoneLabels(ctx, game, v, layers, reserve)
  drawRoadLabels(ctx, game, v, roads, layers, reserve)
  drawJunctionLabels(ctx, game, v, layers)
}
