import { opposingReport } from './opposing.ts'
import { progressionReport } from './progression.ts'
import { spillReport } from './spillback.ts'
import { signalReport } from './signals.ts'
import type { Game } from '../../city/game.ts'
import type { Edge } from '../../core/routes.ts'
import { btn, clock, esc, num } from '../html.ts'
import { junction } from './direction.ts'
import { timeIntervals } from './corridor.ts'
import { queueRanking, recordedMinutes, firstRoadMinute, series, type Reading } from './history.ts'
import { queueSummary } from './queue-frequency.ts'
import { storageShare } from './queue-pressure.ts'

function timeline(
  edge: Edge,
  minutes: number,
  readings: (Reading | undefined)[],
  maximum: number,
  positions: number[],
) {
  let bars = '',
    missing = '',
    peak = 0,
    at = 0
  for (const [i, reading] of readings.entries()) {
    const x = positions[i],
      right = positions[i + 1]
    if (!reading) {
      missing += `M${x} 19V0H${right}V19Z`
      continue
    }
    const { queue, time } = reading
    if (queue > peak) {
      peak = queue
      at = time
    }
    if (!queue) continue
    const h = Math.max(1, (19 * queue) / maximum)
    bars += `M${x} 19V${+(19 - h).toFixed(1)}H${right}V19Z`
  }
  const peakLabel =
    'Peak queue of ' +
    +peak.toFixed(1) +
    ' at ' +
    clock(at) +
    (minutes > 180 ? ' · quarter-hour mean ending at this time' : '')
  const plot = `<svg width="168" height="20" style="display:block" aria-hidden="true"><path d="M0 19.5H168" stroke="currentColor" opacity=".4"/><path d="${bars}" fill="currentColor"/><path d="${missing}" fill="currentColor" opacity=".14"/></svg>`
  return btn('queue-history/' + edge.id, plot, 'flat', peakLabel + ' · Open corridor history')
}

const reports = new WeakMap<ReturnType<typeof queueRanking>, string>()

export function queueReport(game: Game, minutes: number) {
  const rows = queueRanking(game, minutes)
  const cached = reports.get(rows)
  if (cached) return cached
  const result =
    render(game, minutes, rows) +
    signalReport(game, minutes) +
    progressionReport(game, minutes) +
    spillReport(game, minutes) +
    opposingReport(game, minutes)
  reports.set(rows, result)
  return result
}

function render(game: Game, minutes: number, rows: ReturnType<typeof queueRanking>) {
  if (!rows.length)
    return `<section><h3>Queues by period</h3><p>${recordedMinutes(game, minutes) ? 'No queues were observed during the recorded minutes.' : 'No road readings yet. Resume the simulation to record the next minute.'}</p></section>`
  const start = firstRoadMinute(game, minutes) - 1
  const end = Math.floor(game.sim.time / 60)
  const positions = timeIntervals(start, end, minutes > 180 ? 15 : 1).map(
    (t) => +((168 * (t - start)) / (end - start)).toFixed(1),
  )
  const traces = rows.map(({ edge }) => series(game, edge.id, minutes))
  let maximum = 1
  for (const readings of traces)
    for (const point of readings) if (point) maximum = Math.max(maximum, Math.ceil(point.queue))
  return `<section class="queue-report">
    <h3>Queues by period · ${minutes >= 60 ? minutes / 60 + 'h' : minutes + 'm'}</h3>
    <table><thead><tr><th>Approach</th><th>To</th><th title="Minutes recorded">Min</th><th>Veh·min</th><th title="Mean queue in vehicles">Mean Q</th><th>Exits/min</th><th title="Mean share of directional lane space used by queues">Storage</th><th title="Share of ten-second readings with a queue">Frequency</th><th title="Most common constraint at the front of the queue, weighted by queued vehicles">Constraint</th><th>Queue · 0–${maximum} veh</th></tr></thead>
    <tbody>${rows
      .map(
        ({ edge, queue, samples, exits }, index) => `
      <tr data-road="${edge.road.id}">
      <td>${btn('focus/' + edge.road.id, esc(edge.road.name || 'Road ' + edge.road.id), 'ref', 'Inspect road ' + edge.road.id)}</td>
      <td>${junction(edge)}</td><td>${num(samples)}</td><td>${queue.toLocaleString('en-US', { maximumFractionDigits: 1 })}</td>
      <td>${(queue / samples).toFixed(1)}</td><td>${(exits / samples).toFixed(1)}</td>
      <td>${(100 * storageShare(edge, queue / samples)).toFixed(1)}%</td>
      ${queueSummary(game, edge.id, minutes)}
      <td>${timeline(edge, minutes, traces[index], maximum, positions)}</td></tr>`,
      )
      .join('')}</tbody></table>
    <p>Each minute contributes its mean queue in vehicle-minutes. Frequency is the share of ten-second readings with a queue. The most common constraint at the front is weighted by queue size. Bars show mean queues${minutes > 180 ? ' averaged over each quarter hour' : ''}. Shading marks intervals without readings. Select a trace to inspect the corridor.</p>
  </section>`
}
