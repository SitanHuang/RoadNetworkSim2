import type { Game } from '../../city/game.ts'
import type { QueueReport } from '../../city/queue-history.ts'
import { firstRoadMinute, history } from '../../city/road-history.ts'
import { holds } from '../../core/driving.ts'
import type { Road } from '../../core/model.ts'
import type { Edge } from '../../core/routes.ts'
import { causes } from '../../junctions/queues.ts'
import { num } from '../html.ts'
import { heading } from './direction.ts'

export const frequencyBands = [
  ['#b8c4c8', '<10%'],
  ['#d5aa52', '10–40%'],
  ['#d16a2e', '40–75%'],
  ['#a7301d', '≥75% of samples queued'],
] as const

export function queueReadings(game: Game, id: number, minutes: number) {
  const log = history(game)
  const direction = log.directions.get(id)
  if (!direction) return
  const reading = log.constraints.report(
    id,
    firstRoadMinute(game, minutes),
    log.minute,
    direction.first,
  )
  if (reading.samples) return reading
}

export function queueFrequency(game: Game, road: Road, minutes: number, direction?: Edge) {
  let peak: { edge: Edge; share: number; reading: QueueReport } | undefined
  for (const id of direction ? [direction.id] : [road.id, -road.id]) {
    const reading = queueReadings(game, id, minutes)
    if (!reading) continue
    const share = reading.blocked / reading.samples
    if (!peak || share > peak.share || (share === peak.share && reading.queue > peak.reading.queue))
      peak = { edge: game.sim.graph.edges.get(id)!, share, reading }
  }
  return peak
}

function breakdown(reading: QueueReport) {
  return holds
    .map((name, index) => ({ name: causes[name], count: reading.holds[index] }))
    .filter((row) => row.count)
    .sort((a, b) => b.count - a.count)
}

export function leadingConstraint(reading: QueueReport) {
  return breakdown(reading)[0]?.name
}

export function frequencyHint({
  edge,
  share,
  reading,
}: NonNullable<ReturnType<typeof queueFrequency>>) {
  const dominant = leadingConstraint(reading)
  const reason = dominant ? ' · ' + dominant : ''
  return (
    heading(edge) +
    ' · Queue at ' +
    (share * 100).toFixed(1) +
    '% · ' +
    num(reading.blocked) +
    ' of ' +
    num(reading.samples) +
    ' samples' +
    reason
  )
}

export function queueSummary(game: Game, id: number, minutes: number) {
  const reading = queueReadings(game, id, minutes)
  if (!reading) return '<td>—</td><td>—</td>'
  const first = leadingConstraint(reading)
  const title =
    num(reading.blocked) + ' of ' + num(reading.samples) + ' ten-second readings had a queue'
  return `<td title="${title}">${((100 * reading.blocked) / reading.samples).toFixed(1)}%</td><td>${first ?? '—'}</td>`
}

export function queueCauses(game: Game, id: number, minutes: number) {
  const reading = queueReadings(game, id, minutes)
  const label = heading(game.sim.graph.edges.get(id)!)
  if (!reading) return '<div class="road-line">' + label + ' · No ten-second history</div>'
  const { samples, blocked, queue } = reading
  const fraction = ((100 * blocked) / samples).toFixed(1)
  const summary = `<div class="road-line"><b>${label}</b><span title="Samples with at least one queued vehicle in this direction">Queued ${fraction}% · ${num(blocked)} of ${num(samples)}</span></div>`
  if (!queue) return summary
  const rows = breakdown(reading).map(({ name, count }) => {
    const pct = (100 * count) / queue
    const share = pct < 1 ? '&lt;1' : pct === 100 ? '100' : pct.toFixed(1)
    return `<tr><td>${name}</td><td><div class="road-share"><i style="width:${pct}%"></i></div></td><td>${share}%</td></tr>`
  })
  return (
    summary +
    `<table class="queue-causes" aria-label="Share of queued vehicle observations by front vehicle constraint towards ${label}"><tbody>${rows.join('')}</tbody></table>`
  )
}
