import { dischargeCell, dischargeDefinition, dischargeNote } from '../ui/roads/discharge.ts'
import { arrivalCell, arrivalDefinition } from '../ui/roads/arrivals.ts'
import { greenDefinition, greenLabel } from '../ui/roads/signals.ts'
import type { Game } from '../city/game.ts'
import { holds } from '../core/driving.ts'
import { btn, num, esc } from '../ui/html.ts'
import { roadWindowButtons } from '../ui/roads/charts.ts'
import { historicalTotals } from '../ui/roads/history.ts'
import { queueReadings } from '../ui/roads/queue-frequency.ts'
import type { Arm } from './diagram.ts'

const signal = holds.indexOf('signal')
const vehicleMinutes = (observations: number) => (observations / 6).toFixed(1)

export function approachHistory(game: Game, arms: Arm[], minutes: number) {
  const readings = arms.flatMap(({ arrival, key, label }) => {
    if (!arrival) return []
    const flow = historicalTotals(game, arrival.id, minutes)
    const queue = queueReadings(game, arrival.id, minutes)
    return [{ key, label, edge: arrival, flow, queue }]
  })
  const scale = Math.max(1, ...readings.map((r) => r.queue?.queue ?? 0))
  const rows = readings.map(({ key, label, edge, flow, queue }) => {
    const road = btn('focus/' + edge.road.id, key, 'ref', 'Inspect ' + label)
    const exits = flow.samples ? num(flow.exits) : '—'
    const start = `<tr><td>${road}</td><td>${exits}</td>`
    if (!queue) return start + '<td colspan="4">No queue readings</td></tr>'
    const red = queue.holds[signal]
    const width = (n: number) => (100 * n) / scale + '%'
    const bar = `<div class="road-share"><i style="width:${width(red)}"></i><i style="width:${width(queue.queue - red)}"></i></div>`
    const detail =
      esc(label) + ' · ' + num(queue.blocked) + ' of ' + num(queue.samples) + ' readings queued'
    return (
      start +
      `<td title="${detail}">${bar}</td><td>${vehicleMinutes(queue.queue)}</td><td>${vehicleMinutes(red)}</td><td>${num(queue.samples)}</td></tr>`
    )
  })
  const tracked = readings.some((r) => r.queue?.trackedGreens)
  const greens = readings
    .filter((r) => r.queue?.greens || r.queue?.arrivals)
    .map(({ key, queue, edge }) => {
      const arm = btn('focus/' + edge.road.id, key, 'ref', 'Inspect road ' + edge.road.id)
      const missed = queue?.greens ? greenLabel(queue) : '—'
      const share = queue?.greens ? ((100 * queue.missed) / queue.greens).toFixed(1) + '%' : '—'
      return `<tr><td>${arm}</td><td>${missed}</td><td>${share}</td>${tracked ? dischargeCell(queue) : ''}${arrivalCell(queue)}</tr>`
    })
  const signals = greens.length
    ? `<table><thead><tr><th>Arm</th><th>Missed greens</th><th>Share</th>${tracked ? `<th title="${dischargeDefinition}">Through</th>` : ''}<th title="${arrivalDefinition}">On green</th></tr></thead><tbody>${greens.join('')}</tbody></table><p>${greenDefinition} ${tracked ? dischargeNote : ''} Hover over On green for the counts and available green time.</p>`
    : ''
  return `<div class="road-stats"><h3>Approach history</h3>
    ${roadWindowButtons(minutes)}
    <table class="approach-history"><thead><tr><th>Arm</th><th title="Vehicles leaving this section, including driveway arrivals">Exits</th><th>Queue</th><th>All</th><th>Red</th><th title="Ten-second queue readings, including empty streets">Obs.</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>
    <p>All and Red are vehicle-minutes in queues. Orange counts the whole lane queue when its first slow vehicle is held at red. Obs. counts ten-second readings. Timing edits keep earlier readings.</p>${signals}</div>`
}
