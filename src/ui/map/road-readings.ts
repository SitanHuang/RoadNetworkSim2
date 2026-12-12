import { separateDirections } from './directions.ts'
import type { Edge } from '../../core/routes.ts'
import { progressionTotals, progressionBands, progressionHint } from '../roads/progression.ts'
import { timelineColor, timelineHint } from './timeline.ts'
import { spillReading, spillTotals, spillHint, spillBands } from '../roads/spillback.ts'
import { signalReading, signalBands, signalHint } from '../roads/signals.ts'
import { fadeSpeed, speedHint } from '../roads/speed.ts'
import type { Game } from '../../city/game.ts'
import type { Road } from '../../core/model.ts'
import { classes } from '../../core/model.ts'
import type { View } from '../view.ts'
import { mapPeriod } from './guides.ts'
import {
  leadingConstraint,
  queueFrequency,
  queueReadings,
  frequencyHint,
  frequencyBands,
} from '../roads/queue-frequency.ts'
import { queuePressure, pressureBands } from '../roads/queue-pressure.ts'
import { heading } from '../roads/direction.ts'
import { directionTotals, historicalRoad } from '../roads/history.ts'
import { flows, speeds } from './drawing.ts'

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

function mapMetrics(game: Game, road: Road, v: View, edge?: Edge) {
  if (edge) {
    if (!v.mapMinutes) {
      const { speed, count, flow } = game.sim.traffic.get(edge.id)!
      return { count, flow, ratio: (3.6 * speed) / road.speed }
    }
    const values = directionTotals(game, edge.id, v.mapMinutes)
    if (!values?.samples) return
    const { count, relativeSpeed, exits, samples } = values
    return { count, ratio: count ? relativeSpeed / (10 * count) : 0, flow: exits / samples }
  }
  return v.mapMinutes ? historicalRoad(game, road, v.mapMinutes) : roadMetrics(game, road)
}

export function roadHint(game: Game, road: Road, v: View) {
  const name = road.name || classes[road.kind].title
  if (road.closed) return name + ' · Closed'
  if (v.layer !== 'speed' && v.layer !== 'flow') return name + ' · ' + road.speed + ' km/h'
  if (v.timeline !== undefined) return timelineHint(game, road, v)
  const label = name + ' · ' + mapPeriod(v.mapMinutes)
  if (separateDirections(v) && !road.oneWay) {
    const hints = [road.id, -road.id].map((id) =>
      metricHint(game, road, v, game.sim.graph.edges.get(id)),
    )
    return [label, ...hints].join('\n')
  }
  return label + ' · ' + metricHint(game, road, v)
}

function metricHint(game: Game, road: Road, v: View, direction?: Edge) {
  const prefix = direction ? heading(direction) + ' · ' : ''
  if (v.layer === 'speed' && v.trafficMetric === 'spillback') {
    const row = direction
      ? spillReading(game, direction, v.mapMinutes)
      : spillTotals(game, v.mapMinutes).roads.get(road.id)
    return row ? spillHint(row) : prefix + spillHint()
  }
  if (v.layer === 'speed' && v.trafficMetric === 'progression') {
    const totals = progressionTotals(game, v.mapMinutes)
    const row = direction ? totals.directions.get(direction.id) : totals.roads.get(road.id)
    return row ? progressionHint(row) : prefix + progressionHint()
  }
  if (v.layer === 'speed' && v.trafficMetric === 'signals') {
    const reading = signalReading(game, road, v.mapMinutes, direction)
    return reading ? signalHint(reading) : prefix + 'No queued greens recorded'
  }
  if (v.layer === 'speed' && v.trafficMetric === 'frequency') {
    const reading = queueFrequency(game, road, v.mapMinutes, direction)
    return reading ? frequencyHint(reading) : prefix + 'No ten-second history'
  }
  if (v.layer === 'speed' && v.trafficMetric === 'queue') {
    const pressure = queuePressure(game, road, v.mapMinutes, direction)
    if (!pressure) return prefix + 'No readings'
    const { edge, queued, share } = pressure
    return (
      heading(edge) +
      ' · ' +
      queued.toFixed(v.mapMinutes ? 1 : 0) +
      ' queued · ≈' +
      (100 * share).toFixed(1) +
      '% of storage'
    )
  }
  const metrics = mapMetrics(game, road, v, direction)
  if (!metrics) return prefix + 'No readings'
  if (v.layer === 'flow') return prefix + metrics.flow.toFixed(v.mapMinutes ? 1 : 0) + ' veh/min'
  if (!metrics.count) return prefix + 'No vehicles observed'
  const unit = v.mapMinutes ? 'vehicle observations' : metrics.count === 1 ? 'vehicle' : 'vehicles'
  const first =
    prefix + Math.round(metrics.ratio * 100) + '% of limit · ' + metrics.count + ' ' + unit
  if (direction) {
    const pressure = queuePressure(game, road, v.mapMinutes, direction)
    const storage = pressure
      ? ' · ' +
        (pressure.share * 100).toFixed(1) +
        (v.mapMinutes ? '% mean storage used' : '% storage used')
      : ''
    const reading = v.mapMinutes ? queueReadings(game, direction.id, v.mapMinutes) : undefined
    if (!reading?.blocked) return first + storage
    const { blocked, samples, missed, greens, spillback, spillSamples } = reading
    const evidence = [blocked + ' of ' + samples + ' readings queued']
    const reason = leadingConstraint(reading)
    if (reason) evidence.push(reason)
    if (greens) evidence.push(missed + ' of ' + greens + ' greens missed')
    if (spillback) evidence.push('Entry blocked in ' + spillback + ' of ' + spillSamples)
    return first + storage + '\n  ' + evidence.join(' · ')
  }
  return speedHint(game, road, v.mapMinutes, first)
}

export function roadColor(game: Game, r: Road, v: View, direction?: Edge) {
  if (r.closed) return '#b94a33'
  if (v.timeline !== undefined) return timelineColor(game, r, v)
  if (v.layer === 'speed' && v.trafficMetric === 'spillback') {
    const row = direction
      ? spillReading(game, direction, v.mapMinutes)
      : spillTotals(game, v.mapMinutes).roads.get(r.id)
    return spillBands[row?.boundary === 'section' && row.blocked ? 5 : (row?.band ?? 0)][0]
  }
  if (v.layer === 'speed' && v.trafficMetric === 'signals')
    return signalBands[signalReading(game, r, v.mapMinutes, direction)?.band ?? 0][0]
  if (v.layer === 'speed' && v.trafficMetric === 'progression') {
    const totals = progressionTotals(game, v.mapMinutes)
    const row = direction ? totals.directions.get(direction.id) : totals.roads.get(r.id)
    return progressionBands[row?.band ?? 0][0]
  }
  if (v.layer === 'speed' && v.trafficMetric === 'frequency') {
    const reading = queueFrequency(game, r, v.mapMinutes, direction)
    if (!reading) return '#e0e4e6'
    const { share } = reading
    return frequencyBands[share >= 0.75 ? 3 : share >= 0.4 ? 2 : share >= 0.1 ? 1 : 0][0]
  }
  if (v.layer === 'speed' && v.trafficMetric === 'queue') {
    const data = queuePressure(game, r, v.mapMinutes, direction)
    if (!data) return '#d4d9dd'
    const { share } = data
    return pressureBands[share > 0.4 ? 3 : share > 0.18 ? 2 : share >= 0.04 ? 1 : 0][0]
  }
  if (v.layer === 'speed' || v.layer === 'flow') {
    const metrics = mapMetrics(game, r, v, direction)
    if (!metrics) return '#c5cbcd'
    const { count, ratio, flow } = metrics
    if (v.layer === 'speed') {
      if (!count) return '#c5cbcd'
      const band = ratio < 0.2 ? 0 : ratio < 0.45 ? 1 : ratio < 0.7 ? 2 : 3
      return band < 3 && fadeSpeed(game, r, v.mapMinutes, metrics, direction)
        ? ['#d8a496', '#e6b898', '#ddc891'][band]
        : speeds[band][0]
    }
    return flows[flow < 5 ? 0 : flow < 15 ? 1 : flow < 30 ? 2 : 3][0]
  }
  return r.kind === 'street' ? '#353a3f' : '#171b20'
}
