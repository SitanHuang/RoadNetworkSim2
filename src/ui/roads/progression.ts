import type { Game } from '../../city/game.ts'
import { history, type Log } from '../../city/road-history.ts'
import type { Edge, Graph } from '../../core/routes.ts'
import type { Arrivals } from '../../junctions/arrivals.ts'
import { btn, esc, num } from '../html.ts'
import {
  arrivalCount,
  arrivalDefinition,
  arrivalHint,
  arrivalShare,
  greenShare,
} from './arrivals.ts'
import { heading, junction } from './direction.ts'
import { queueReadings } from './queue-frequency.ts'

const minimum = 30
export const progressionBands = [
  ['#c7ced0', 'Under 30 arrivals'],
  ['#278375', '≥10 pt above'],
  ['#839aaa', 'Within 10 pt'],
  ['#dc8c35', '10–20 pt below'],
  ['#b33729', '≥20 pt below'],
] as const
export const progressionDefinition =
  arrivalDefinition +
  ' Colours compare the share arriving on green with the share of the cycle that was green, in percentage points. In the combined view, the lower difference among directions with 30 or more detections sets the colour.'

type Reading = Arrivals & { edge: Edge; difference: number; band: number; queue: number }
type Summary = Arrivals & {
  roads: Map<number, Reading>
  directions: Map<number, Reading>
  rows: Reading[]
  minute: number
  minutes: number
  graph: Graph
}
const cache = new WeakMap<Log, Summary>()

function band(n: number, difference: number) {
  if (n < minimum) return 0
  if (difference <= -20) return 4
  if (difference <= -10) return 3
  return difference >= 10 ? 1 : 2
}

export function progressionTotals(game: Game, minutes: number) {
  const log = history(game)
  const previous = cache.get(log)
  const { minute, graph } = log
  if (previous?.minute === minute && previous.minutes === minutes && previous.graph === graph)
    return previous
  const totals: Summary = {
    arrivals: 0,
    onGreen: 0,
    expectedGreen: 0,
    roads: new Map(),
    directions: new Map(),
    rows: [],
    minute,
    minutes,
    graph,
  }
  for (const edge of game.sim.graph.edges.values()) {
    const data = queueReadings(game, edge.id, minutes)
    if (!data?.arrivals) continue
    const { arrivals, onGreen, expectedGreen, queue } = data
    totals.arrivals += arrivals
    totals.onGreen += onGreen
    totals.expectedGreen += expectedGreen
    const difference = Math.round((1000 * (onGreen - expectedGreen)) / arrivals) / 10
    const row = {
      edge,
      arrivals,
      onGreen,
      expectedGreen,
      queue,
      difference,
      band: band(arrivals, difference),
    }
    totals.directions.set(edge.id, row)
    const other = totals.roads.get(edge.road.id)
    if (
      !other ||
      row.band > other.band ||
      (row.band === other.band && difference < other.difference)
    )
      totals.roads.set(edge.road.id, row)
    if (row.band >= 3) totals.rows.push(row)
  }
  totals.rows.sort((a, b) => b.expectedGreen - b.onGreen - (a.expectedGreen - a.onGreen))
  cache.set(log, totals)
  return totals
}

export function progressionHint(row?: Reading) {
  if (!row) return arrivalHint()
  return heading(row.edge) + ' · ' + arrivalHint(row) + (row.band ? '' : ' · Small sample')
}

export function progressionReport(game: Game, minutes: number) {
  const totals = progressionTotals(game, minutes)
  if (!totals.arrivals) return ''
  const rows = totals.rows.slice(0, 8).map((row) => {
    const { edge, difference, queue } = row
    const name = esc(edge.road.name || 'Road ' + edge.road.id)
    const road = btn('focus/' + edge.road.id, name, 'ref', 'Inspect road ' + edge.road.id)
    const plot =
      '<div class="arrival-gauge"><i style="width:' +
      arrivalShare(row) +
      '"></i><b style="left:' +
      greenShare(row) +
      '"></b></div>'
    const link =
      edge.control === 'signal' && !edge.to.actuated
        ? btn(
            'timing/profile/' + edge.id + '/' + minutes,
            plot,
            'flat',
            'Plot arrivals at J' + edge.to.id,
          )
        : plot
    return `<tr><td>${road}</td><td>${junction(edge)}</td><td>${arrivalCount(row)}</td><td>${arrivalShare(row)}</td><td>${greenShare(row)}</td><td>${difference.toFixed(1)} pt</td><td>${(queue / 6).toFixed(1)}</td><td title="${arrivalHint(row)}">${link}</td></tr>`
  })
  const table = rows.length
    ? `<table><thead><tr><th>Approach</th><th>To</th><th>On green</th><th>Share</th><th>Green time</th><th>Gap</th><th>Veh·min</th><th>0–100%</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <p>The bar marks the share projected to arrive on green. The tick marks the share of time available. Select the bar at a fixed signal to plot arrivals by second. Approaches at least 10 percentage points below that mark with 30 or more detections are ranked by the shortfall in vehicles. A long queue can reach the detector and distort this estimate.</p>`
    : '<p>No approach with at least 30 detections fell 10 percentage points below its green time share.</p>'
  return `<section class="progression-report"><h3>Signal progression · ${arrivalShare(totals)} on green · ${greenShare(totals)} green time · ${num(totals.arrivals)} detections</h3>${table}<p>${arrivalDefinition}</p></section>`
}
