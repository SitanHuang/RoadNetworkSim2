import type { GreenQueues } from '../../core/road-samples.ts'
import {
  dischargeCell,
  dischargeDefinition,
  dischargeHint,
  dischargeLabel,
  dischargeNote,
} from './discharge.ts'
import { arrivalDefinition, arrivalHint } from './arrivals.ts'
import { history, type Log } from '../../city/road-history.ts'
import type { Game } from '../../city/game.ts'
import type { Edge, Graph } from '../../core/routes.ts'
import type { Road } from '../../core/model.ts'
import { btn, esc, num } from '../html.ts'
import { heading, junction } from './direction.ts'
import { queueReadings } from './queue-frequency.ts'

export const signalBands = [
  ['#d2dade', 'None recorded'],
  ['#43857e', 'Cleared'],
  ['#dcaf57', '1 miss'],
  ['#d87029', '2+ · <25%'],
  ['#b23725', '2+ · ≥25% missed'],
] as const

export type GreenCount = { greens: number; missed: number }
type Result = GreenCount & GreenQueues & { edge: Edge; share: number; band: number }

export function greenLabel({ greens, missed }: GreenCount) {
  return num(missed) + ' of ' + num(greens)
}

function result(game: Game, edge: Edge, minutes: number): Result | undefined {
  const reading = queueReadings(game, edge.id, minutes)
  if (!reading?.greens) return
  const { greens, missed, trackedGreens, queueAtGreen, stillWaiting } = reading
  const share = missed / greens
  const band = missed === 0 ? 1 : missed === 1 ? 2 : share < 0.25 ? 3 : 4
  return { edge, greens, missed, share, band, trackedGreens, queueAtGreen, stillWaiting }
}

export function signalReading(game: Game, road: Road, minutes: number, direction?: Edge) {
  if (direction) return result(game, direction, minutes)
  let peak: Result | undefined
  for (const id of [road.id, -road.id]) {
    const edge = game.sim.graph.edges.get(id)
    if (!edge) continue
    const row = result(game, edge, minutes)
    if (
      row &&
      (!peak || row.band > peak.band || (row.band === peak.band && row.share > peak.share))
    )
      peak = row
  }
  return peak
}

export function signalHint(row: Result) {
  return (
    heading(row.edge) +
    ' · Queue remained after ' +
    greenLabel(row) +
    ' greens · ' +
    (100 * row.share).toFixed(1) +
    '%' +
    (row.trackedGreens ? '\n' + dischargeHint(row) : '')
  )
}

export const greenDefinition =
  'Only greens that began with a queue count. A miss means at least one of those vehicles was still behind the stop line when green ended. Results appear at the next minute boundary.'

export function signalSummary(game: Game, road: Road, minutes: number) {
  const rows: string[] = []
  for (const id of [road.id, -road.id]) {
    const edge = game.sim.graph.edges.get(id)
    if (!edge) continue
    const row = result(game, edge, minutes)
    const arrivals = queueReadings(game, id, minutes)
    if (!row && !arrivals?.arrivals && edge.control !== 'signal') continue
    const label = row
      ? 'Queue remained after ' + greenLabel(row) + ' greens'
      : 'No queued greens recorded'
    rows.push(
      `<div class="road-line" title="${greenDefinition}">${junction(edge)}<span>${label}</span></div>`,
    )
    if (row?.trackedGreens) {
      const title = dischargeDefinition + ' ' + dischargeHint(row)
      rows.push(
        `<div class="road-line" title="${title}"><span>Initial queues · ${num(row.trackedGreens)} ${row.trackedGreens === 1 ? 'green' : 'greens'}</span><span>${dischargeLabel(row)}</span></div>`,
      )
    }
    if (arrivals?.arrivals) {
      const label = arrivalHint(arrivals)
      const link =
        edge.control === 'signal' && !edge.to.actuated
          ? btn(
              'timing/profile/' + edge.id + '/' + minutes,
              label,
              'ref',
              'Plot arrivals at J' + edge.to.id + '. ' + arrivalDefinition,
            )
          : label
      rows.push(`<div class="road-line" title="${arrivalDefinition}">${link}</div>`)
    }
  }
  return rows.join('')
}

type Summary = GreenCount & { rows: Result[]; graph: Graph; minute: number; minutes: number }
const summaries = new WeakMap<Log, Summary>()

export function signalTotals(game: Game, minutes: number) {
  const log = history(game)
  const previous = summaries.get(log)
  const { minute, graph } = log
  if (previous?.minute === minute && previous.minutes === minutes && previous.graph === graph)
    return previous
  const rows: Result[] = []
  let greens = 0,
    missed = 0
  for (const edge of game.sim.graph.edges.values()) {
    const row = result(game, edge, minutes)
    if (!row) continue
    greens += row.greens
    missed += row.missed
    if (!row.missed) continue
    rows.push(row)
  }
  rows.sort((a, b) => b.missed - a.missed || b.share - a.share)
  const summary = { greens, missed, rows, minute, minutes, graph }
  summaries.set(log, summary)
  return summary
}

export function signalReport(game: Game, minutes: number) {
  const { greens, missed, rows } = signalTotals(game, minutes)
  if (!greens) return ''
  const top = rows.slice(0, 8)
  const tracked = top.some((row) => row.trackedGreens)
  const entries = top.map((row) => {
    const { edge, share } = row
    const label = esc(edge.road.name || 'Road ' + edge.road.id)
    const road = btn('focus/' + edge.road.id, label, 'ref', 'Inspect road ' + edge.road.id)
    return `<tr data-road="${edge.road.id}"><td>${road}</td><td>${junction(edge)}</td><td>${num(row.greens)}</td><td>${num(row.missed)}</td><td>${(share * 100).toFixed(1)}%</td><td><div class="road-share"><i style="width:${100 * share}%"></i></div></td>${tracked ? dischargeCell(row) : ''}</tr>`
  })
  const table = entries.length
    ? `<table><thead><tr><th>Approach</th><th>To</th><th>Queued greens</th><th>Missed</th><th>Share</th><th>0–100%</th>${tracked ? `<th title="${dischargeDefinition}">Through</th>` : ''}</tr></thead><tbody>${entries.join('')}</tbody></table>`
    : ''
  return `<section class="signal-report"><h3>Missed greens · ${greenLabel({ greens, missed })} across all approaches</h3>${table}<p>${greenDefinition} ${tracked ? dischargeNote : ''} Check the receiving road for a full exit before extending green.</p></section>`
}
