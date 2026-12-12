import type { Game } from '../../city/game.ts'
import { history, type Log } from '../../city/road-history.ts'
import { entryBoundary, type Edge, type Graph } from '../../core/routes.ts'
import type { Road } from '../../core/model.ts'
import { btn, esc, num } from '../html.ts'
import { bearing, heading, junction } from './direction.ts'
import { queueReadings } from './queue-frequency.ts'

export const spillDefinition =
  'A queue blocked entry at a junction or lane transition. Blue marks a queue across two sections of an uninterrupted road. Each direction counts once per ten-second reading.'

export const spillBands = [
  ['#dadfe1', 'No readings'],
  ['#93aab3', 'None'],
  ['#d5aa52', 'Once'],
  ['#cf6f30', '2+ · <10%'],
  ['#ad331e', '2+ · ≥10% blocked'],
  ['#557e9d', 'Across sections'],
] as const

type Reading = {
  boundary: ReturnType<typeof entryBoundary>
  edge: Edge
  blocked: number
  samples: number
  share: number
  band: number
}
type Summary = {
  minute: number
  minutes: number
  graph: Graph
  rows: Reading[]
  roads: Map<number, Reading>
}
const cache = new WeakMap<Log, Summary>()

export function spillReading(game: Game, edge: Edge, minutes: number): Reading | undefined {
  const row = queueReadings(game, edge.id, minutes)
  if (!row?.spillSamples) return
  const { spillback: blocked, spillSamples: samples } = row
  const share = blocked / samples
  const band = blocked === 0 ? 1 : blocked === 1 ? 2 : share < 0.1 ? 3 : 4
  const boundary = entryBoundary(game.sim.graph, edge)
  return { edge, boundary, blocked, samples, share, band }
}

export function spillTotals(game: Game, minutes: number) {
  const log = history(game)
  const { minute, graph } = log
  const previous = cache.get(log)
  if (previous?.minute === minute && previous.minutes === minutes && previous.graph === graph)
    return previous
  const roads = new Map<number, Reading>()
  const rows: Reading[] = []
  const rank = (r: Reading) => (r.boundary === 'section' && r.blocked ? 1.5 : r.band)
  for (const edge of game.sim.graph.edges.values()) {
    const row = spillReading(game, edge, minutes)
    if (!row) continue
    const current = roads.get(edge.road.id)
    if (
      !current ||
      rank(row) > rank(current) ||
      (rank(row) === rank(current) && row.share > current.share)
    )
      roads.set(edge.road.id, row)
    if (row.blocked && row.boundary !== 'section') rows.push(row)
  }
  rows.sort((a, b) => b.blocked - a.blocked || b.share - a.share)
  const result = { minute, minutes, graph, rows, roads }
  cache.set(log, result)
  return result
}

function fraction(row: Reading) {
  return num(row.blocked) + ' of ' + num(row.samples) + ' · ' + (row.share * 100).toFixed(1) + '%'
}

export function spillHint(row?: Reading) {
  if (!row) return 'No spillback readings'
  if (!row.blocked)
    return (
      heading(row.edge) +
      ' · No blocked entries at ' +
      row.edge.from.id +
      ' · ' +
      num(row.samples) +
      ' readings'
    )
  if (row.boundary === 'section')
    return (
      heading(row.edge) + ' · Queue across sections at ' + row.edge.from.id + ' · ' + fraction(row)
    )
  if (row.boundary === 'lanes')
    return heading(row.edge) + ' · Lane transition at ' + row.edge.from.id + ' · ' + fraction(row)

  return (
    heading(row.edge) + ' · Entry blocked at junction ' + row.edge.from.id + ' · ' + fraction(row)
  )
}

function upstream(edge: Edge) {
  return btn(
    'node-id/' + edge.from.id,
    String(edge.from.id),
    'ref',
    'Inspect upstream junction ' + edge.from.id,
  )
}

export function spillSummary(game: Game, road: Road, minutes: number) {
  const rows: string[] = []
  for (const id of [road.id, -road.id]) {
    const edge = game.sim.graph.edges.get(id)
    if (!edge) continue
    const row = spillReading(game, edge, minutes)
    if (row)
      rows.push(
        `<div class="road-line" title="${spillDefinition}"><span>${bearing(edge)} · ${row.boundary === 'section' ? 'Across sections' : row.boundary === 'lanes' ? 'Lane transition' : 'Spillback at'} ${upstream(edge)}</span><span>${fraction(row)}</span></div>`,
      )
  }
  return rows.join('') || '<div class="road-line">No spillback readings</div>'
}

export function spillReport(game: Game, minutes: number) {
  const { rows } = spillTotals(game, minutes)
  if (!rows.length) return ''
  const entries = rows.slice(0, 8).map((row) => {
    const { edge } = row
    const label = esc(edge.road.name || 'Road ' + edge.road.id)
    const road = btn('focus/' + edge.road.id, label, 'ref', 'Inspect road ' + edge.road.id)
    return `<tr data-road="${edge.road.id}"><td>${road}</td><td>${upstream(edge)}${row.boundary === 'lanes' ? ' · Lanes' : ''}</td><td>${junction(edge)}</td><td>${fraction(row)}</td><td><div class="road-share"><i style="width:${100 * row.share}%"></i></div></td></tr>`
  })
  return `<section class="spill-report"><h3>Spillback · ${num(rows.length)} ${rows.length === 1 ? 'direction' : 'directions'}</h3>
  <table><thead><tr><th>Receiving road</th><th>Entry at</th><th>To</th><th>Blocked readings</th><th>0–100%</th></tr></thead><tbody>${entries.join('')}</tbody></table>
  <p>${spillDefinition} Select the entry junction to inspect the affected approaches.</p></section>`
}
