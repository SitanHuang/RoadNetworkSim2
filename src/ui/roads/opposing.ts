import type { Game } from '../../city/game.ts'
import { queueScale } from '../../city/road-history.ts'
import type { Edge } from '../../core/routes.ts'
import { btn, esc, num } from '../html.ts'
import { junction } from './direction.ts'
import { directionTotals, historicalDirection } from './history.ts'
import { queueSummary } from './queue-frequency.ts'
import { storageShare } from './queue-pressure.ts'
import { fadeSpeed, speedBand } from './speed.ts'

type Speed = NonNullable<ReturnType<typeof historicalDirection>>
type Comparison = { edge: Edge; slow: Speed; opposite: Speed; waiting: number }

// The speed map weights each observation equally. A direction with a short
// queue can disappear into a stream of vehicles passing the other way.
function comparisons(game: Game, minutes: number) {
  const rows: Comparison[] = []
  for (const edge of game.sim.graph.edges.values()) {
    const { road, id } = edge
    if (road.oneWay) continue
    const totals = directionTotals(game, id, minutes)
    if (!totals?.queue || totals.count < 3) continue
    const slow = historicalDirection(game, id, minutes)!
    if (speedBand(slow.ratio) !== 0) continue
    const opposite = historicalDirection(game, -id, minutes)
    if (!opposite || opposite.count < 3 || speedBand(opposite.ratio) !== 3) continue
    if (fadeSpeed(game, road, minutes, slow, edge)) continue
    rows.push({ edge, slow, opposite, waiting: totals.queue / queueScale })
  }
  return rows.sort((a, b) => b.waiting - a.waiting)
}

function speedCell(speed: Speed) {
  const value = (100 * speed.ratio).toFixed(1)
  const label = speed.ratio < 0.2 && value === '20.0' ? '&lt;20' : value
  return `<td title="${num(speed.count)} vehicle observations">${label}%</td>`
}

export function opposingReport(game: Game, minutes: number) {
  const rows = comparisons(game, minutes)
  if (!rows.length) return ''
  const body = rows
    .slice(0, 8)
    .map(({ edge, slow, opposite, waiting }) => {
      const { id, name } = edge.road
      const road = btn('focus/' + id, esc(name || 'Road ' + id), 'ref', 'Inspect road ' + id)
      const storage = storageShare(edge, waiting / slow.samples)
      return `<tr data-road="${id}"><td>${road}</td><td>${junction(edge)}</td>
      ${speedCell(slow)}${speedCell(opposite)}
      <td>${waiting.toFixed(1)}</td><td>${(100 * storage).toFixed(1)}%</td>
      ${queueSummary(game, edge.id, minutes)}</tr>`
    })
    .join('')
  return `<section class="opposing-report"><h3>Opposing speeds · ${num(rows.length)} ${rows.length === 1 ? 'section' : 'sections'}</h3>
    <table><thead><tr><th>Road</th><th>Slow direction</th><th>Speed</th><th>Opposite</th>
    <th title="Total vehicle-minutes queued in the slower direction">Veh·min</th><th>Storage</th><th>Frequency</th><th>Constraint</th></tr></thead>
    <tbody>${body}</tbody></table>
    <p>One direction averaged below 20% of the limit and the other at least 70%. Pale speed readings are excluded. Hover over a speed for the observation count. The table lists up to eight sections with the most vehicle-minutes queued in the slower direction. Storage, frequency and constraint refer to that direction.</p></section>`
}
