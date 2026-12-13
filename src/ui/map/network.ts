import { recentLots } from '../settlement.ts'
import { densityAlpha } from '../density.ts'
import { paintDirections, separateDirections } from './directions.ts'
import { progressionTotals, progressionBands } from '../roads/progression.ts'
import { spillTotals, spillBands } from '../roads/spillback.ts'
import { signalTotals, signalBands } from '../roads/signals.ts'
import type { Game } from '../../city/game.ts'
import type { City, Road, Point, Zone } from '../../core/model.ts'
import { bounds, type Bounds } from '../../core/space.ts'
import type { View } from '../view.ts'
import { growthPaint } from '../development-overview.ts'
import { mobilityPaint } from '../mobility/overview.ts'
import { drawRoofs } from './roofs.ts'
import { drawLandmark } from '../landmarks.ts'
import { visibleZone } from './zones.ts'
import { joinRamp, markings } from '../markings.ts'
import { bridgeCasing, pavement, selectionLine } from '../roadways.ts'
import { width } from '../scale.ts'
import type { Context, Overlays } from './drawing.ts'
import { accent, colors, dot, path, stroke } from './drawing.ts'
import { roadColor } from './road-readings.ts'

export { roadColor, roadHint, roadMetrics } from './road-readings.ts'

export function drawZones(ctx: Context, game: Game, v: View, layers: Overlays) {
  const { zoning, thematic } = layers
  const z = v.zoom
  const recent =
    v.lots &&
    v.layer === 'network' &&
    v.tool === 'inspect' &&
    !layers.muted &&
    game.settlement.recent.length
      ? recentLots(game)
      : undefined
  const shading =
    v.layer === 'growth'
      ? growthPaint(game, v.growthMetric)
      : v.layer === 'mobility'
        ? mobilityPaint(game, v.mobilityMetric, v.mobilityDirection, v.mobilityMeasure)
        : undefined
  for (const zone of game.city.zones) {
    // Allow for setbacks and buildings on both sides of a boundary road.
    if (!visibleZone(zone.polygon, v, 128)) continue
    const selected = v.selection?.type === 'zone' && v.selection.id === zone.id
    const color = shading?.get(zone.id) ?? (shading ? '#dadddf' : colors[zone.use])
    if (zoning || selected) {
      path(ctx, zone.polygon)
      ctx.closePath()
      ctx.fillStyle = color + (shading ? 'a6' : zoning ? densityAlpha(game.city, zone) : '45')
      ctx.fill()
      ctx.lineWidth = 0.85 / z
      ctx.strokeStyle = color + 'ba'
      ctx.stroke()
    }
    if (!v.lots) continue
    const mark = recent?.get(zone.id)
    if (mark && !selected) {
      ctx.save()
      ctx.globalAlpha *= mark.alpha
      path(ctx, zone.polygon)
      ctx.closePath()
      ctx.fillStyle = mark.colour + '24'
      ctx.fill()
      ctx.lineWidth = 1 / z
      ctx.strokeStyle = mark.colour + 'ac'
      ctx.stroke()
      ctx.restore()
    }
    if (
      (!shading || (zone.hub && v.layer === 'growth' && v.growthMetric === 'orders')) &&
      !thematic &&
      drawLandmark(ctx, zone, z, zone.hub ? game.sim.dispatch.report(zone.id).queued : 0)
    )
      continue
    drawRoofs(ctx, v, zone, game.sim.demand.lots.get(zone.id)!, color, selected, layers)
  }
}

export function drawZoneAccess(ctx: Context, game: Game, zone: Zone, p: Point, z: number) {
  stroke(ctx, [...zone.polygon, zone.polygon[0]], 2 / z, accent)
  for (const id of game.sim.demand.gates.get(zone.id)!) {
    const n = game.sim.graph.nodes.get(id)!
    ctx.setLineDash([4 / z, 4 / z])
    stroke(ctx, [p, n], 1.4 / z, accent)
    ctx.setLineDash([])
    dot(ctx, n, 5 / z, accent)
  }
}

const roadBoxes = new WeakMap<City, Bounds[]>()

// Each layout has a new City object. Cache one box per road in construction
// order so the visible bridges and junctions retain their painting order.
export function visibleRoads(city: City, v: View) {
  if (city.roads.length <= 500) return city.roads
  let boxes = roadBoxes.get(city)
  if (!boxes) {
    boxes = city.roads.map((r) => bounds(r.points))
    roadBoxes.set(city, boxes)
  }
  // Account for lane offsets and ramp tapers in metres, and symbol widths
  // in screen pixels when the road is drawn wider than its paved surface.
  const margin = 96 + 12 / v.zoom
  const dx = (v.width * 0.7) / v.zoom + margin
  const dy = (v.height * 0.7) / v.zoom + margin
  const roads: Road[] = []
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i]
    if (
      box.left <= v.x + dx &&
      box.right >= v.x - dx &&
      box.top <= v.y + dy &&
      box.bottom >= v.y - dy
    )
      roads.push(city.roads[i])
  }
  return roads
}

const contextRoads = { street: '#d3d7da', avenue: '#b6bec3', highway: '#9ba6ad', ramp: '#a9b3b9' }

export function drawRoads(
  ctx: Context,
  game: Game,
  v: View,
  roads: Road[],
  { thematic, muted }: Overlays,
) {
  const z = v.zoom,
    chosen = v.roadEdit ? undefined : v.selection
  const target = chosen?.type === 'car' ? game.sim.cars.get(chosen.id) : undefined
  const highlight = new Set((target?.path ?? v.path).map(Math.abs))
  const split = !muted && separateDirections(v)
  const pixels = (road: Road) =>
    Math.max(width(road, z, v.lanesVisible), split && !road.oneWay && !road.closed ? 6 : 0)
  const ramps = new Map<Road, string>()
  for (const bridge of [false, true]) {
    for (const r of roads) {
      if (bridge !== r.bridge) continue
      const w = pixels(r)
      if (bridge) {
        if (r.kind === 'ramp') ctx.lineCap = 'butt'
        stroke(ctx, bridgeCasing(game.sim.graph, r, z), (w + Math.min(5, w * 0.55)) / z, '#fff')
        ctx.lineCap = 'round'
      }
      if (highlight.has(r.id) || (chosen?.type === 'road' && chosen.id === r.id)) {
        if (r.kind === 'ramp') ctx.lineCap = 'butt'
        stroke(ctx, selectionLine(game.sim.graph, r), (w + 6) / z, accent)
        ctx.lineCap = 'round'
      }
    }
    for (const r of roads) {
      if (bridge !== r.bridge) continue
      if (split && !r.oneWay && !r.closed) {
        const { graph } = game.sim
        const forward = graph.edges.get(r.id)!,
          reverse = graph.edges.get(-r.id)!
        paintDirections(
          ctx,
          pavement(graph, r),
          forward.length,
          pixels(r),
          z,
          roadColor(game, r, v, forward),
          roadColor(game, r, v, reverse),
        )
        continue
      }
      const color =
        (muted || v.layer === 'growth' || v.layer === 'mobility') && !r.closed
          ? contextRoads[r.kind]
          : roadColor(game, r, v)
      const w = width(r, z, v.lanesVisible)
      if (r.closed) ctx.setLineDash([6 / z, 6 / z])
      stroke(ctx, pavement(game.sim.graph, r), w / z, color)
      if (r.kind === 'ramp' && !r.closed) ramps.set(r, color)
      if (r.closed) ctx.setLineDash([])
    }
    // The casing of a raised road can cover a ramp on either level.
    if (bridge)
      for (const [road, color] of ramps)
        joinRamp(ctx, game.sim.graph, road, z, color, v.lanesVisible)
    if (muted) continue
    for (const road of roads)
      if (bridge === road.bridge) markings(ctx, game.sim.graph, road, z, v.lanesVisible, thematic)
  }

  if (
    v.timeline === undefined &&
    !muted &&
    v.layer === 'speed' &&
    (v.trafficMetric === 'signals' ||
      v.trafficMetric === 'progression' ||
      v.trafficMetric === 'spillback') &&
    z < 0.2
  ) {
    // At city scale a short link can be narrower than a pixel. Mark
    // spillback at the entry junction and missed greens at the signal.
    const spill = v.trafficMetric === 'spillback'
    const progression = v.trafficMetric === 'progression'
    const palette = spill ? spillBands : progression ? progressionBands : signalBands
    const rows = progression
      ? progressionTotals(game, v.mapMinutes).rows
      : spill
        ? spillTotals(game, v.mapMinutes).rows
        : signalTotals(game, v.mapMinutes).rows
    const markers = new Map<number, { point: Point; band: number }>()
    for (const { edge, band } of rows) {
      if (!v.onLevel(edge.road)) continue
      const point = spill ? edge.from : edge.to
      if ((markers.get(point.id)?.band ?? 0) < band) markers.set(point.id, { point, band })
    }
    for (const { point, band } of markers.values()) {
      const radius = band === 2 ? 2.5 : 4
      dot(ctx, point, (radius + 1.2) / z, '#fff')
      dot(ctx, point, radius / z, palette[band][0])
    }
  }
}
