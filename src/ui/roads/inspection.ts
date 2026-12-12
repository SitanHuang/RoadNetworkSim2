import { speedSummary } from './speed.ts'
import { entryBreakdown } from './entry-report.ts'
import { roadEntries } from './entries.ts'
import { storageShare } from './queue-pressure.ts'
import { heading, junction } from './direction.ts'
import type { Game } from '../../city/game.ts'
import { endpoint } from '../../core/external.ts'
import { length } from '../../core/geometry.ts'
import type { Road } from '../../core/model.ts'
import { green, turn, type Edge } from '../../core/routes.ts'
import { size } from '../../core/vehicles.ts'
import { waitReason } from '../../junctions/queues.ts'
import { btn, esc, metres, num, tabs } from '../html.ts'
import type { Selection, View } from '../view.ts'
import { examine, movements, trips, type Direction } from './analysis.ts'
import { queueCauses } from './queue-frequency.ts'
import { historyCharts, roadWindowButtons } from './charts.ts'
import { roadModes } from './modes.ts'

const pages = {
  queues: 'Queues',
  turns: 'Turns',
  demand: 'Demand',
  modes: 'Modes',
  history: 'History',
}
const active = new WeakMap<Selection, string>()

export function setRoadStats(view: View, tab: string) {
  if (view.selection) active.set(view.selection, tab)
}

function roadLink(edge: Edge) {
  const label = edge.road.name || 'Road ' + edge.road.id
  return btn(
    'focus/' + edge.road.id,
    esc(label),
    'ref',
    'Inspect ' + label + ' towards junction ' + edge.to.id,
  )
}

function summary(rows: Direction[], metresLong: number) {
  const count = rows.reduce((n, r) => n + r.count, 0)
  const queued = rows.reduce((n, r) => n + r.queued, 0)
  const speed = rows.reduce((n, r) => n + r.count * r.kmh, 0) / (count || 1)
  const exits = rows.reduce((n, r) => n + r.exits, 0)
  const body = rows
    .map(
      (r) => `<tr>
    <td>${junction(r.edge)}</td><td>${r.count}</td>
    <td class="${r.queued ? 'bad' : ''}">${r.queued}</td>
    <td>${r.count ? r.kmh.toFixed(1) : '—'}</td>
    <td>${r.exits}</td><td>${num(r.edge.delay)}</td>
    </tr>`,
    )
    .join('')
  const total =
    rows.length === 2
      ? `<tr><td>Both</td><td>${count}</td><td>${queued}</td><td>${count ? speed.toFixed(1) : '—'}</td><td>${exits}</td><td>—</td></tr>`
      : ''
  return `<div class="road-line"><b>${metres(metresLong)}</b><span>${num(count)} on road · ${num(queued)} queued</span></div>
    <table class="road-summary"><thead><tr>
    <th>Direction</th><th title="Vehicles here now">Veh</th><th title="Vehicles currently under 5 km/h">Queue</th>
    <th title="Mean speed now">km/h</th><th title="Exits in the last completed minute">Exits/min</th>
    <th title="Estimated delay in seconds, updated every ten seconds">Delay s</th>
    </tr></thead><tbody>${body}${total}</tbody></table>`
}

function laneStrip(d: Direction, lane: number) {
  const scale = 120 / d.edge.length
  let moving = '',
    halted = ''
  for (const car of d.lanes[lane].cars) {
    const w = Math.max(1.5, scale * size(car.vehicle))
    const x = Math.max(0, car.x * scale - w)
    const mark = `M${x.toFixed(2)} 2h${w.toFixed(2)}v8h-${w.toFixed(2)}Z`
    if (car.speed < 1.4) halted += mark
    else moving += mark
  }
  const block =
    d.block?.lane === lane
      ? `<path d="M${d.block.x * scale} 0v12" stroke="var(--alert)" stroke-width="3"/>`
      : ''
  return `<svg viewBox="0 0 120 12" preserveAspectRatio="none" aria-hidden="true"><path d="${moving}" class="moving"/><path d="${halted}" class="halted"/>${block}</svg>`
}

function mainTurn(game: Game, d: Direction) {
  if (!d.queued) return ''
  const busiest = movements(d).reduce((a, b) => (a.queued >= b.queued ? a : b))
  const exit = busiest.key === undefined ? undefined : game.sim.graph.edges.get(busiest.key)
  if (!exit) return ''
  const movement = turn(d.edge, exit)
  const label = movement === 'straight' ? 'straight ahead' : movement + ' turn'
  return `<div class="road-line road-route"><span>${busiest.queued} of ${d.queued} queued · ${label} →</span>${roadLink(exit)}</div>`
}

function queueTable(game: Game, d: Direction) {
  const { edge, longest } = d
  const state =
    edge.control === 'signal'
      ? green(edge, game.sim.time)
        ? 'Green'
        : 'Red'
      : edge.control === 'priority'
        ? edge.primary
          ? 'Priority'
          : 'Yield'
        : edge.control === 'stop'
          ? 'Stop sign'
          : 'Free'
  const wait = longest
    ? btn(
        'vehicle/' + longest.id,
        num(longest.standstill) + ' s',
        'ref',
        'Inspect the longest continuous stop on this approach',
      )
    : '—'
  const exits = new Set<Edge>()
  const rows = d.lanes.map((lane, i) => {
    const car = lane.firstStop
    const reason = car && waitReason(car)
    const hold = car
      ? btn(
          'vehicle/' + car.id,
          reason || 'Inspect',
          'ref',
          'Inspect vehicle ' + car.id + ' at the front of this queue',
        )
      : lane.cars.length
        ? 'Moving'
        : '—'
    if (car?.hold === 'storage') {
      const exit = game.sim.graph.edges.get(car.path[1])
      if (exit) exits.add(exit)
    }
    return `<tr><td>${i + 1}</td><td>${laneStrip(d, i)}</td><td>${lane.queued}</td><td>${hold}</td></tr>`
  })
  const downstream = [...exits].map((exit) => {
    const queue = game.sim.traffic.get(exit.id)!.queue
    return `<div class="road-line">Exit ${roadLink(exit)} <span title="Queue at the last ten-second sample">${queue} queued</span></div>`
  })
  const incident = d.block
    ? `<div class="bad">${esc(d.block.kind)} · Lane ${d.block.lane + 1} · ${metres(d.block.x)} from entry</div>`
    : ''
  return `<div class="road-line"><b>${junction(edge)} · ${state}</b><span>Longest stop ${wait}</span></div>
    ${d.queued ? `<div class="road-line" title="Queued vehicles at 7 m each divided by the combined length of lanes in this direction"><span>Queue storage used · now</span><span>≈${(storageShare(edge, d.queued) * 100).toFixed(1)}%</span></div>` : ''}
    <table class="road-lanes"><thead><tr>
    <th>Lane</th><th>Entry → exit</th><th>Queue</th><th>First in queue</th>
    </tr></thead><tbody>${rows.join('')}</tbody></table>${incident}${mainTurn(game, d)}${downstream.join('')}`
}

function turnTable(game: Game, d: Direction) {
  const rows = movements(d).map(({ key, count, queued }) => {
    const exit = key === undefined ? undefined : game.sim.traffic.get(key)
    const label = exit ? turn(d.edge, exit.edge) : 'End'
    return `<tr><td>${label}</td><td>${exit ? roadLink(exit.edge) : 'Here'}</td>
      <td>${count}</td><td>${queued}</td><td>${exit?.queue ?? '—'}</td></tr>`
  })
  return `<div class="road-line">${junction(d.edge)}<span>Next move · ${d.count} ${d.count === 1 ? 'vehicle' : 'vehicles'}</span></div>
    <table class="road-turns"><thead><tr><th>Turn</th><th>Next road</th><th>Veh</th><th>Queue</th>
    <th title="Queued on the receiving road at the last ten-second sample">Ahead</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>`
}

function place(game: Game, id: number) {
  const text = endpoint(game.city, id)
  if (id < 0 && game.sim.graph.nodes.has(-id))
    return btn('node-id/' + -id, esc(text ?? 'Junction ' + -id), 'ref')
  return text === undefined ? 'Former district' : btn('zone-id/' + id, esc(text), 'ref')
}

function demandTable(game: Game, d: Direction) {
  const purposes = trips(d, 'purpose')
  const total = purposes.reduce((sum, p) => sum + p.count, 0)
  if (!total) return ''
  const groups = purposes.map((p) => `<span>${esc(p.key)} <b>${p.count}</b></span>`)
  const columns = (['source', 'destination'] as const).map((field) => {
    const entries = trips(d, field).slice(0, 4)
    const name = field === 'source' ? 'From' : 'To'
    return `<table><thead><tr><th>${name}</th><th>Veh</th></tr></thead><tbody>${entries.map((g) => `<tr><td>${place(game, g.key)}</td><td>${g.count}</td></tr>`).join('')}</tbody></table>`
  })
  return `<div class="road-line">${junction(d.edge)}<span>${total} road ${total === 1 ? 'trip' : 'trips'}</span></div>
   <div class="road-purposes">${groups.join('')}</div><div class="road-demand">${columns.join('')}</div>`
}

function page(game: Game, rows: Direction[], tab: string, minutes: number) {
  if (tab === 'modes') return roadModes(game, rows, minutes)
  if (tab === 'history')
    return historyCharts(
      game,
      rows.map((d) => ({ id: d.edge.id, label: heading(d.edge) })),
      minutes,
    )
  if (tab === 'turns')
    return (
      rows
        .filter((r) => r.count)
        .map((r) => turnTable(game, r))
        .join('') || '<p>No vehicles on this road.</p>'
    )
  if (tab === 'demand') {
    const groups = rows.map((r) => demandTable(game, r)).join('')
    return groups
      ? groups +
          '<p>Top four origins and destinations of current trips. Scheduled buses are excluded.</p>'
      : '<p>No trips to display. Scheduled buses are excluded.</p>'
  }
  return (
    roadWindowButtons(minutes) +
    speedSummary(game, rows[0].edge.road, minutes) +
    '<h3>Live queues</h3>' +
    roadEntries(game, rows[0].edge.road.id) +
    rows.map((r) => queueTable(game, r)).join('') +
    `<div class="road-key"><i class="moving"></i>Moving<i class="halted"></i>Queued · under 5 km/h</div>
     <h3>Queue frequency and constraints</h3>` +
    rows.map((r) => queueCauses(game, r.edge.id, minutes)).join('') +
    '<p>Frequency counts ten-second readings with a queue. Bars divide queued vehicle observations by the constraint on the first slow vehicle in each lane.</p>' +
    entryBreakdown(game, minutes, { road: rows[0].edge.road.id })
  )
}

export function roadDetail(game: Game, road: Road, v: View) {
  const rows = examine(game.sim, road)
  const distance = length(road.points)
  if (!rows.length)
    return `<div class="row"><span>${metres(distance)}</span><span>Closed to traffic</span></div>`
  const tab = (v.selection && active.get(v.selection)) ?? 'queues'
  return `<div class="road-stats">${summary(rows, distance)}${tabs('roadstats', pages, tab)}${page(game, rows, tab, v.roadMinutes)}</div>`
}
