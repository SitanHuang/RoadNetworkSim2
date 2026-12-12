import { progressionTotals, progressionBands, progressionHint } from '../roads/progression.ts'
import { timelineColor, timelineHint } from './timeline.ts'
import { spillTotals, spillHint, spillBands } from '../roads/spillback.ts'
import { signalTotals, signalReading, signalBands, signalHint } from '../roads/signals.ts'
import { fadeSpeed, speedEvidence } from '../roads/speed.ts'
import type { Game } from '../../city/game.ts'
import type { City, Road, Point, Zone } from '../../core/model.ts'
import { classes } from '../../core/model.ts'
import type { View } from '../view.ts'
import { growthPaint } from '../development-overview.ts'
import { mapPeriod } from './guides.ts'
import { queueFrequency, frequencyHint, frequencyBands } from '../roads/queue-frequency.ts'
import { queuePressure, pressureBands } from '../roads/queue-pressure.ts'
import { heading } from '../roads/direction.ts'
import { historicalRoad } from '../roads/history.ts'
import { drawLandmark, drawLot } from '../landmarks.ts'
import { visibleZone } from './zones.ts'
import { joinRamp, markings } from '../markings.ts'
import { bridgeCasing, pavement } from '../roadways.ts'
import { width } from '../scale.ts'
import type { Context, Overlays } from './drawing.ts'
import { accent, colors, dot, flows, speeds, path, stroke } from './drawing.ts'

export function roadMetrics(game: Game, road: Road) {
  const a = game.sim.traffic.get(road.id),
    b = game.sim.traffic.get(-road.id)
  const count = (a?.count ?? 0) + (b?.count ?? 0)
  const queue = (a?.queue ?? 0) + (b?.queue ?? 0)
  const flow = (a?.flow ?? 0) + (b?.flow ?? 0)
  const ratio = count
    ? (((a ? a.speed * a.count : 0) + (b ? b.speed * b.count : 0)) * 3.6) / count / road.speed
    : 1
  return { count, queue, flow, ratio, speed: ratio * road.speed }
}

function mapMetrics(game: Game, road: Road, v: View) {
  return v.mapMinutes ? historicalRoad(game, road, v.mapMinutes) : roadMetrics(game, road)
}

export function roadHint(game: Game, road: Road, v: View) {
  const name = road.name || classes[road.kind].title
  if (road.closed) return name + ' · Closed'
  if (v.layer !== 'speed' && v.layer !== 'flow') return name + ' · ' + road.speed + ' km/h'
  if (v.timeline !== undefined) return timelineHint(game, road, v)
  const prefix = name + ' · ' + mapPeriod(v.mapMinutes) + ' · '
  if (v.layer === 'speed' && v.trafficMetric === 'spillback')
    return prefix + spillHint(spillTotals(game, v.mapMinutes).roads.get(road.id))
  if (v.layer === 'speed' && v.trafficMetric === 'progression')
    return prefix + progressionHint(progressionTotals(game, v.mapMinutes).roads.get(road.id))
  if (v.layer === 'speed' && v.trafficMetric === 'signals') {
    const reading = signalReading(game, road, v.mapMinutes)
    return prefix + (reading ? signalHint(reading) : 'No queued greens recorded')
  }
  if (v.layer === 'speed' && v.trafficMetric === 'frequency') {
    const reading = queueFrequency(game, road, v.mapMinutes)
    return prefix + (reading ? frequencyHint(reading) : 'No ten-second history')
  }
  if (v.layer === 'speed' && v.trafficMetric === 'queue') {
    const pressure = queuePressure(game, road, v.mapMinutes)
    if (!pressure) return prefix + 'No readings'
    const { edge, queued, share } = pressure
    return (
      prefix +
      heading(edge) +
      ' · ' +
      queued.toFixed(v.mapMinutes ? 1 : 0) +
      ' queued · ≈' +
      (100 * share).toFixed(1) +
      '% of storage'
    )
  }
  const metrics = mapMetrics(game, road, v)
  if (!metrics) return prefix + 'No readings'
  if (v.layer === 'flow') return prefix + metrics.flow.toFixed(v.mapMinutes ? 1 : 0) + ' veh/min'
  if (!metrics.count) return prefix + 'No vehicles observed'
  const unit = v.mapMinutes ? 'vehicle observations' : metrics.count === 1 ? 'vehicle' : 'vehicles'
  const first =
    prefix + Math.round(metrics.ratio * 100) + '% of limit · ' + metrics.count + ' ' + unit
  if (!v.mapMinutes) return first
  const [exits, ...evidence] = speedEvidence(game, road, v.mapMinutes)
  return [first + ' · ' + exits, ...evidence].join('\n')
}

export function drawZones(
  ctx: Context,
  game: Game,
  v: View,
  { zoning, thematic, navigating, muted }: Overlays,
) {
  const z = v.zoom
  const growth = v.layer === 'growth' ? growthPaint(game, v.growthMetric) : undefined
  for (const zone of game.city.zones) {
    // Allow for setbacks and buildings on both sides of a boundary road.
    if (!visibleZone(zone.polygon, v, 128)) continue
    const selected = v.selection?.type === 'zone' && v.selection.id === zone.id
    const color = growth?.get(zone.id) ?? (growth ? '#dadddf' : colors[zone.use])
    if (zoning || selected) {
      path(ctx, zone.polygon)
      ctx.closePath()
      ctx.fillStyle = color + (growth ? 'a6' : '45')
      ctx.fill()
      ctx.lineWidth = 0.85 / z
      ctx.strokeStyle = color + 'ba'
      ctx.stroke()
    }
    if (!v.lots) continue
    if (!growth && !thematic && drawLandmark(ctx, zone, z)) continue
    // Below street scale the individual rooftops can be subpixel. Keep
    // the same district tint during and after camera movement.
    if (!zoning && !selected && !thematic && !muted && zone.occupied && z < 0.3) {
      const fade = Math.min(1, (0.3 - z) / 0.18)
      const occupancy = Math.min(1, zone.occupied / zone.capacity)
      path(ctx, zone.polygon)
      ctx.globalAlpha = fade * occupancy * 0.22
      ctx.fillStyle = color
      ctx.fill()
      ctx.globalAlpha = 1
    }
    if (navigating && z < 0.3 && !selected) continue
    for (const lot of game.sim.demand.lots.get(zone.id)!) {
      if (lot.rank > (zone.occupied * (zone.floorRatio ?? 1)) / zone.capacity) continue
      if (
        Math.abs(lot.x - v.x) > (v.width * 0.7) / z + 60 ||
        Math.abs(lot.y - v.y) > (v.height * 0.7) / z + 60
      )
        continue
      const active = selected || (v.selection?.type === 'road' && lot.road === v.selection.id)
      drawLot(
        ctx,
        lot,
        zone.use,
        z,
        active ? '#85b2c5' : zoning ? color + 'ac' : thematic ? '#e7eaec' : undefined,
      )
    }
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

// Preserve construction order so adjoining roads and bridges overlap consistently.
export function visibleRoads(city: City, v: View) {
  if (city.roads.length <= 500) return city.roads
  const visible = v.nearby(city, v, (Math.max(v.width, v.height) * 0.7) / v.zoom + 40).roads
  return city.roads.filter((r) => visible.has(r))
}

export function roadColor(game: Game, r: Road, v: View) {
  if (r.closed) return '#b94a33'
  if (v.timeline !== undefined) return timelineColor(game, r, v)
  if (v.layer === 'speed' && v.trafficMetric === 'spillback') {
    const row = spillTotals(game, v.mapMinutes).roads.get(r.id)
    return spillBands[row?.boundary === 'section' && row.blocked ? 5 : (row?.band ?? 0)][0]
  }
  if (v.layer === 'speed' && v.trafficMetric === 'signals')
    return signalBands[signalReading(game, r, v.mapMinutes)?.band ?? 0][0]
  if (v.layer === 'speed' && v.trafficMetric === 'progression')
    return progressionBands[progressionTotals(game, v.mapMinutes).roads.get(r.id)?.band ?? 0][0]
  if (v.layer === 'speed' && v.trafficMetric === 'frequency') {
    const reading = queueFrequency(game, r, v.mapMinutes)
    if (!reading) return '#e0e4e6'
    const { share } = reading
    return frequencyBands[share >= 0.75 ? 3 : share >= 0.4 ? 2 : share >= 0.1 ? 1 : 0][0]
  }
  if (v.layer === 'speed' && v.trafficMetric === 'queue') {
    const data = queuePressure(game, r, v.mapMinutes)
    if (!data) return '#d4d9dd'
    const { share } = data
    return pressureBands[share > 0.4 ? 3 : share > 0.18 ? 2 : share >= 0.04 ? 1 : 0][0]
  }
  if (v.layer === 'speed' || v.layer === 'flow') {
    const metrics = mapMetrics(game, r, v)
    if (!metrics) return '#c5cbcd'
    const { count, ratio, flow } = metrics
    if (v.layer === 'speed') {
      if (!count) return '#c5cbcd'
      const band = ratio < 0.2 ? 0 : ratio < 0.45 ? 1 : ratio < 0.7 ? 2 : 3
      return band < 3 && fadeSpeed(game, r, v.mapMinutes, metrics)
        ? ['#d8a496', '#e6b898', '#ddc891'][band]
        : speeds[band][0]
    }
    return flows[flow < 5 ? 0 : flow < 15 ? 1 : flow < 30 ? 2 : 3][0]
  }
  return r.kind === 'street' ? '#353a3f' : '#171b20'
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
    chosen = v.selection
  const target = chosen?.type === 'car' ? game.sim.cars.get(chosen.id) : undefined
  const highlight = new Set((target?.path ?? v.path).map(Math.abs))
  const ramps = new Map<Road, string>()
  for (const bridge of [false, true]) {
    for (const r of roads) {
      if (bridge !== r.bridge) continue
      const w = width(r, z, v.lanesVisible)
      if (bridge) {
        if (r.kind === 'ramp') ctx.lineCap = 'butt'
        stroke(ctx, bridgeCasing(game.sim.graph, r, z), (w + Math.min(5, w * 0.55)) / z, '#fff')
        ctx.lineCap = 'round'
      }
      if (highlight.has(r.id) || (chosen?.type === 'road' && chosen.id === r.id))
        stroke(ctx, pavement(game.sim.graph, r), (w + 6) / z, accent)
    }
    for (const r of roads) {
      if (bridge !== r.bridge) continue
      const color =
        (muted || v.layer === 'growth') && !r.closed ? contextRoads[r.kind] : roadColor(game, r, v)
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
