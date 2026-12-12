import type { Game } from '../../city/game.ts'
import type { DemandFilter, DemandReport } from '../../city/demand-history.ts'
import { center } from '../../core/geometry.ts'
import type { RoadMode } from '../../core/road-mix.ts'
import type { Edge } from '../../core/routes.ts'
import { btn, esc, num, tabs, clock } from '../html.ts'
import { modeLabels } from '../mode-table.ts'
import type { Selection, View } from '../view.ts'
import { trips, type Direction } from './analysis.ts'
import { roadDemand } from './history.ts'
import { junction } from './direction.ts'
import { roadWindowButtons } from './charts.ts'

const displays = { live: 'Now', pairs: 'Pairs', ends: 'From / To' }
type Focus = {
  edge: number
  from: number
  to: number
  camera: { x: number; y: number; zoom: number }
}
type State = {
  display?: keyof typeof displays
  filter: DemandFilter
  purpose?: string
  focus?: Focus
}
const selections = new WeakMap<Selection, State>()

function state(v: View) {
  const hit = v.selection!
  let current = selections.get(hit)
  if (!current) {
    current = { filter: 'all' }
    selections.set(hit, current)
  }
  return current
}

export function endpoint(game: Game, id: number) {
  if (id < 0) {
    const node = game.sim.graph.nodes.get(-id)
    if (node)
      return {
        point: node,
        label: node.gateway?.name || node.name || 'Junction ' + node.id,
        action: 'node-id/' + node.id,
      }
  } else {
    const zone = game.city.zones.find((z) => z.id === id)
    if (zone)
      return {
        point: center(zone.polygon),
        label: zone.name || 'District ' + id,
        action: 'zone-id/' + id,
      }
  }
}

function place(game: Game, id: number) {
  const site = endpoint(game, id)
  return site
    ? btn(site.action, esc(site.label), 'ref', 'Inspect ' + site.label)
    : id < 0
      ? 'Former gate'
      : 'Former district'
}

export function clearDemandMap(v: View) {
  const current = v.selection && selections.get(v.selection)
  if (!current?.focus) return
  const { camera } = current.focus
  v.center(camera)
  v.zoom = camera.zoom
  delete current.focus
}

export function demandAction(
  game: Game,
  v: View,
  key: string,
  arg: string,
  first?: string,
  second?: string,
) {
  const current = state(v)
  if (key === 'od-pair') {
    const edge = Number(arg),
      from = Number(first),
      to = Number(second)
    const before = current.focus
    if (before?.edge === edge && before.from === from && before.to === to) return clearDemandMap(v)
    const origin = endpoint(game, from),
      destination = endpoint(game, to)
    if (!origin || !destination) return
    const road = game.sim.graph.edges.get(edge)!.road
    current.focus = { edge, from, to, camera: before?.camera ?? { x: v.x, y: v.y, zoom: v.zoom } }
    v.intent = 'off'
    v.fitPoints([origin.point, ...road.points, destination.point])
    return
  }
  clearDemandMap(v)
  if (key === 'od-purpose') current.purpose = arg ? decodeURIComponent(arg) : undefined
  if (key === 'od-mode') current.filter = arg as DemandFilter
  if (key === 'od-view') current.display = arg as keyof typeof displays
}

function ends(
  game: Game,
  origins: [number, number][],
  destinations: [number, number][],
  limit: number,
  unit: string,
) {
  function table(title: string, rows: [number, number][]) {
    const entries = rows
      .slice(0, limit)
      .map(([id, count]) => `<tr><td>${place(game, id)}</td><td>${num(count)}</td></tr>`)
    return `<table><thead><tr><th>${title}</th><th>${unit}</th></tr></thead><tbody>${entries.join('')}</tbody></table>`
  }
  return `<div class="road-demand">${table('From', origins)}${table('To', destinations)}</div>`
}

function purposes(rows: [string, number][], interactive = false) {
  return (
    '<div class="road-purposes">' +
    rows
      .map(([key, n]) => {
        const label = esc(key) + ' <b>' + num(n) + '</b>'
        return interactive
          ? btn(
              'od-purpose/' + encodeURIComponent(key),
              label,
              'ref',
              'Filter both directions by purpose · ' + key,
            )
          : '<span>' + label + '</span>'
      })
      .join('') +
    '</div>'
  )
}

function live(game: Game, d: Direction) {
  const groups = trips(d, 'purpose')
  const total = groups.reduce((sum, r) => sum + r.count, 0)
  if (!total) return ''
  const counts = (key: 'source' | 'destination') =>
    trips(d, key).map(({ key, count }): [number, number] => [key, count])
  return (
    `<div class="road-line">${junction(d.edge)}<span>${num(total)} road ${total === 1 ? 'trip' : 'trips'}</span></div>` +
    purposes(groups.map((r) => [r.key, r.count])) +
    ends(game, counts('source'), counts('destination'), 4, 'Veh')
  )
}

function pairs(game: Game, edge: Edge, report: DemandReport, focus?: Focus) {
  const top = report.pairs.slice(0, 6)
  if (focus?.edge === edge.id) {
    const pinned = report.pairs.find(
      (pair) => pair.source === focus.from && pair.destination === focus.to,
    )
    if (!pinned || !top.includes(pinned))
      top.push(pinned ?? { source: focus.from, destination: focus.to, count: 0 })
  }
  const rows = top.map(({ source, destination, count }) => {
    const active = focus?.edge === edge.id && source === focus.from && destination === focus.to
    const command = ['od-pair', edge.id, source, destination].join('/')
    const amount =
      endpoint(game, source) && endpoint(game, destination)
        ? btn(
            command,
            num(count),
            'ref',
            active
              ? 'Return to the selected road'
              : 'Fit both ends of this journey and the selected road on the map',
          )
        : num(count)
    return `<tr class="${active ? 'od-active' : ''}"><td>${place(game, source)}</td><td>${place(game, destination)}</td><td>${amount}</td></tr>`
  })
  return `<table class="od-pairs"><thead><tr><th>From</th><th>To</th><th>Exits</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
}

function filters(reports: DemandReport[], selected: DemandFilter) {
  const available = new Set<RoadMode>()
  for (const report of reports) for (const [mode] of report.modes) available.add(mode)
  if (selected !== 'all') available.add(selected)
  if (available.size < 2 && selected === 'all') return ''
  const modes: DemandFilter[] = ['all', ...Array.from(available).sort()]
  return (
    '<div class="od-modes">' +
    modes
      .map((mode) =>
        btn(
          'od-mode/' + mode,
          mode === 'all' ? 'All' : modeLabels[mode],
          selected === mode ? 'on' : '',
          'Show exits · ' + (mode === 'all' ? 'All trip vehicles' : modeLabels[mode]),
        ),
      )
      .join('') +
    '</div>'
  )
}

function coverage(report: DemandReport) {
  if (!report.minutes) return 'No records'
  return (
    clock((report.first! - 1) * 60) +
    '–' +
    clock(report.last! * 60) +
    ' · ' +
    num(report.minutes) +
    ' min recorded'
  )
}

export function demandPanel(game: Game, rows: Direction[], v: View) {
  const current = state(v)
  const data = rows.map(({ edge }) =>
    roadDemand(game, edge.id, v.roadMinutes, current.filter, current.purpose),
  )
  current.display ??= data.some((r) => r.minutes) ? 'pairs' : 'live'
  const display = current.display
  const control = tabs('od-view', displays, display)
  if (display === 'live') {
    const groups = rows.map((r) => live(game, r)).join('')
    return (
      control +
      (groups || '<p>No trips on this section now.</p>') +
      '<p>Up to four origins and destinations per direction. Scheduled buses are excluded.</p>'
    )
  }
  const groups = rows.map(({ edge }, i) => {
    const report = data[i]
    const count = report.minutes
      ? num(report.total) + (report.total === 1 ? ' exit' : ' exits')
      : '—'
    const line = `<div class="road-line">${junction(edge)}<span>${count}</span></div>`
    const header = line + '<div class="od-coverage">' + coverage(report) + '</div>'
    if (!report.minutes || (!report.total && current.focus?.edge !== edge.id)) return header
    return (
      header +
      (current.purpose === undefined ? purposes(report.purposes, true) : '') +
      (display === 'pairs'
        ? pairs(game, edge, report, current.focus)
        : ends(game, report.origins, report.destinations, 6, 'Exits'))
    )
  })
  const info = data.every((r) => !r.minutes)
    ? 'Trip records start with the next full minute. Choose Now to inspect vehicles already on this road.'
    : display === 'pairs'
      ? 'Select a purpose to filter trips. Select a count to locate both ends. The top six pairs are listed per direction.'
      : 'Up to six origins and destinations per direction.'
  const purpose =
    current.purpose === undefined
      ? ''
      : btn(
          'od-purpose/',
          'Purpose · ' + esc(current.purpose) + ' ×',
          'wide on',
          'Remove the trip purpose filter',
        )
  const back = current.focus ? btn('od-back', 'Back to road', 'wide') : ''
  return (
    control +
    roadWindowButtons(v.roadMinutes) +
    filters(data, current.filter) +
    purpose +
    back +
    groups.join('') +
    `<p>${info} Exits include driveway arrivals and exclude scheduled buses. Park &amp; ride uses the whole journey.</p>`
  )
}

export function demandFocus(v: View) {
  return v.selection && selections.get(v.selection)?.focus
}
