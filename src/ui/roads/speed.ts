import { dischargeHint } from './discharge.ts'
import type { Game } from '../../city/game.ts'
import type { Edge } from '../../core/routes.ts'
import type { Road } from '../../core/model.ts'
import { num } from '../html.ts'
import { heading, junction } from './direction.ts'
import { historicalDirection, historicalRoad, directionTotals } from './history.ts'
import { spillHint, spillReading } from './spillback.ts'
import { leadingConstraint, queueFrequency, queueReadings } from './queue-frequency.ts'
import { queuePressure } from './queue-pressure.ts'

// Each historical reading can include the same car again. Use the lowest
// bands on both queue maps to distinguish brief stops from recurring ones.
const pale = new WeakMap<object, boolean>()

export function speedBand(ratio: number) {
  return ratio < 0.2 ? 0 : ratio < 0.45 ? 1 : ratio < 0.7 ? 2 : 3
}

export function fadeSpeed(
  game: Game,
  road: Road,
  minutes: number,
  observations: { count: number },
  direction?: Edge,
) {
  if (observations.count < 3) return true
  if (!minutes) return false
  const cached = pale.get(observations)
  if (cached !== undefined) return cached
  const frequency = queueFrequency(game, road, minutes, direction)
  const brief =
    !!frequency &&
    frequency.share < 0.1 &&
    (queuePressure(game, road, minutes, direction)?.share ?? Infinity) < 0.04
  pale.set(observations, brief)
  return brief
}

function exits(game: Game, road: Road, minutes: number) {
  const n =
    (directionTotals(game, road.id, minutes)?.exits ?? 0) +
    (directionTotals(game, -road.id, minutes)?.exits ?? 0)
  return num(n) + (n === 1 ? ' exit' : ' exits')
}

function speedEvidence(game: Game, road: Road, minutes: number) {
  const frequency = queueFrequency(game, road, minutes)
  const storage = queuePressure(game, road, minutes)
  const values = [exits(game, road, minutes)]
  if (frequency) {
    const { reading, edge } = frequency
    values.push(
      heading(edge) +
        ' queued in ' +
        num(reading.blocked) +
        ' of ' +
        num(reading.samples) +
        ' readings',
    )
  }
  if (storage)
    values.push(
      heading(storage.edge) + ' · ' + (100 * storage.share).toFixed(1) + '% mean storage used',
    )
  return values
}

export function speedHint(game: Game, road: Road, minutes: number, first: string) {
  if (!minutes) {
    const peak = queuePressure(game, road, 0)
    if (!peak?.queued) return first
    const { edge, queued, share } = peak
    return (
      first +
      '\n' +
      heading(edge) +
      ' · ' +
      num(queued) +
      ' queued · ≈' +
      (share * 100).toFixed(1) +
      '% of storage'
    )
  }
  const [exits, ...evidence] = speedEvidence(game, road, minutes)
  const lines = [first + ' · ' + exits, ...evidence]
  for (const id of [road.id, -road.id]) {
    const edge = game.sim.graph.edges.get(id)
    if (!edge) continue
    const row = queueReadings(game, id, minutes)
    if (!row) continue
    const reason = leadingConstraint(row)
    const details = []
    if (reason) details.push(reason)
    if (row.greens) details.push(num(row.missed) + ' of ' + num(row.greens) + ' greens missed')
    if (details.length) lines.push(heading(edge) + ' · ' + details.join(' · '))
    if (row.trackedGreens && row.missed) lines.push(dischargeHint(row))
    if (row.spillback) lines.push(spillHint(spillReading(game, edge, minutes)))
  }
  return lines.join('\n')
}

function directionRow(game: Game, id: number, minutes: number) {
  const edge = game.sim.graph.edges.get(id)
  if (!edge) return ''
  const speed = historicalDirection(game, id, minutes)
  if (!speed) return `<tr><td>${junction(edge)}</td><td colspan="4">No history</td></tr>`
  const { count, samples, ratio, exits } = speed
  const observations = num(count) + (count === 1 ? ' vehicle observation' : ' vehicle observations')
  const duration = num(samples) + (samples === 1 ? ' recorded minute' : ' recorded minutes')
  const frequency = queueReadings(game, id, minutes)
  const queued = frequency ? frequency.blocked + '/' + frequency.samples : '—'
  const pressure = queuePressure(game, edge.road, minutes, edge)!
  return `<tr><td>${junction(edge)}</td>
    <td title="${observations} · ${duration}">${count ? Math.round(100 * ratio) + '%' : '—'}</td>
    <td title="${speed.flow.toFixed(1)} exits/min · ${duration}">${num(exits)}</td>
    <td>${queued}</td>
    <td title="Mean queue of ${pressure.queued.toFixed(1)} vehicles">${(100 * pressure.share).toFixed(1)}%</td></tr>`
}

export function speedSummary(game: Game, road: Road, minutes: number) {
  const speed = historicalRoad(game, road, minutes)
  if (!speed) return '<div class="road-line">No history in this period</div>'
  const label = speed.count ? Math.round(speed.ratio * 100) + '% of limit' : 'No speed data'
  const rows = [road.id, -road.id].map((id) => directionRow(game, id, minutes)).join('')
  return `<div class="road-line"><b>${label}${road.oneWay ? '' : ' · Both directions'}</b><span>${exits(game, road, minutes)}</span></div>
    <table class="road-summary road-period"><thead><tr>
    <th>Direction</th><th title="Mean speed as a percentage of the posted limit, weighted by vehicle observations">Speed</th>
    <th title="Total exits during the selected period">Exits</th>
    <th title="Ten-second samples with a queue divided by all recorded samples">Queued</th>
    <th title="Mean share of lane length used by the queue, estimated at 7 m per vehicle">Storage</th>
    </tr></thead><tbody>${rows}</tbody></table>`
}
