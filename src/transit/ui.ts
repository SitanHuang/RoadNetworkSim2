import { modeTabs, modeStops, services, stopQueues } from './filter.ts'
import { modes } from './model.ts'
import { accessPanel, refreshStudy } from './access-panel.ts'
import { serviceIntent } from './connections.ts'
import type { Game } from '../city/game.ts'
import { btn, clock, esc, head, input, num, row, tabs } from '../ui/html.ts'
import type { View } from '../ui/view.ts'
import { editing, transitClick as place } from './editor.ts'
import { block, ell, section, table, values } from './components.ts'
import { controls } from './forms.ts'
import { matrix } from './matrix.ts'
import { chart } from './chart.ts'
import {
  journeyTitle,
  lineLink,
  manifest,
  passengerDetail,
  transitInspect,
  vehicleDetail,
} from './inspect.ts'
import type { Point } from '../core/model.ts'
import { serviceReport } from './service-report.ts'
import type { Line, Mode, Stop, TransitFrame } from './model.ts'
import { circuit, nextDeparture } from './network.ts'
import { demand, diagram, riders, lineHeader, lineButton } from './line-panel.ts'

export { drawTransit } from './render.ts'
export { transitAction, transitChange } from './editor.ts'

export function transitClick(game: Game, v: View, p: Point) {
  const editor = editing(game)
  if (editor.draft || editor.placing || !transitInspect(game, v, p)) place(game, v, p)
}

const minutes = (seconds: number) => `${(seconds / 60).toFixed(1)} min`
const total = (items: Record<number, number>) => Object.values(items).reduce((n, v) => n + v, 0)
function stopButton(stop: Stop) {
  return btn('tx/stop/' + stop.id, ell(stop.name), 'flat', 'Show ' + stop.name)
}

function overview(game: Game, frame: TransitFrame) {
  const { network } = game.sim.transit
  const { mode } = editing(game)
  const lines = services(network, mode)
  if (!lines.length)
    return mode
      ? section(
          'No ' +
            modes[mode].toLowerCase() +
            ' lines. Select a vehicle type under New line to add one.',
        )
      : ''
  const runs = mode
    ? frame.runs.filter((run) => network.lines.get(run.line)?.mode === mode)
    : frame.runs
  const aboard = runs.reduce((n, r) => n + r.load, 0)
  const waiting = lines.reduce((n, line) => n + (frame.waiting[line.id] ?? 0), 0)
  return (
    serviceReport(game, frame, lineButton, lines) +
    block(
      mode ? modes[mode] + ' · now' : 'Live operation',
      values([
        ['Lines', num(lines.length)],
        ['Vehicles', num(runs.length)],
        ['On board', num(aboard)],
        ['Waiting', num(waiting)],
      ]) +
        (mode
          ? ''
          : values([
              ['Walking or parking', num(frame.walking)],
              ['Driving to stops', num(frame.driving - frame.drivingHome)],
              ['Driving from stops', num(frame.drivingHome)],
              ['P+R incl. reserved', num(total(frame.parking))],
            ])),
    ) +
    chart(frame, mode)
  )
}

export function lineDetail(game: Game, line: Line, frame: TransitFrame, editor = editing(game)) {
  const { network } = game.sim.transit
  const pattern = network.patterns.get(line.id),
    reverse = network.patterns.get(-line.id)
  const lap =
    line.loop && pattern && reverse
      ? block(
          'Circuit · both directions',
          section(
            row(
              'Loop time ↓ / ↑',
              minutes(circuit(pattern).period) + ' / ' + minutes(circuit(reverse).period),
            ),
            row('Scheduled fleet ↓ / ↑', circuit(pattern).fleet + ' / ' + circuit(reverse).fleet),
          ),
        )
      : ''
  switch (editor.section) {
    case 'edit':
      return ''
    case 'demand':
      return demand(game, line, frame, editor)
    case 'riders':
      return riders(game, line, frame, editor)
    case 'runs':
      break
    default:
      return diagram(game, line, frame, editor) + lap
  }
  const time = game.sim.time
  const stops = line.stops.map((id, i) => {
    const stop = network.stops.get(id)!
    function scheduled(offset?: number) {
      return offset === undefined ? '—' : clock(nextDeparture(line, time - offset) + offset)
    }
    const backward = line.loop
      ? (line.stops.length - i) % line.stops.length
      : line.stops.length - i - 1
    return [
      stopButton(stop),
      num(frame.lineQueues?.[line.id]?.[id] ?? 0),
      !line.loop && i === line.stops.length - 1 ? '—' : scheduled(pattern?.offsets[i]),
      !line.loop && i === 0 ? '—' : scheduled(reverse?.offsets[backward]),
    ]
  })
  const vehicles = frame.runs
    .filter((r) => r.line === line.id)
    .map((r) => {
      const index = r.index + (r.status === 'moving' ? 1 : 0)
      const id = network.patterns.get(r.line * r.direction)!.stops[index]
      const stop = network.stops.get(id)!
      return [
        btn(
          'tx/run/' + r.id,
          (r.direction === 1 ? '↓ ' : '↑ ') + ell(stop.name),
          'flat',
          'Inspect vehicle ' + r.id,
        ),
        r.status === 'boarding'
          ? 'Dwell'
          : line.mode === 'bus'
            ? 'On road'
            : r.signal === 'approach'
              ? 'Signal'
              : clock(r.until),
        num(r.load) + ' / ' + num(line.capacity),
      ]
    })
  return (
    lap +
    (vehicles.length
      ? block(
          'Vehicles · now',
          table(['At / next stop', 'ETA / status', 'Aboard / cap.'], vehicles),
        )
      : section('No active vehicles.')) +
    block(
      'Scheduled departures · local time',
      table(['Stop', 'Waiting now', 'Next ↓', 'Next ↑'], stops),
    )
  )
}

export function stopDetail(game: Game, stop: Stop, frame: TransitFrame, editor = editing(game)) {
  const { network } = game.sim.transit
  const rows = []
  for (const p of network.serves.get(stop.id) ?? []) {
    const index = p.stops.indexOf(stop.id)
    const offset = p.offsets[index]
    const next = nextDeparture(p.line, game.sim.time - offset) + offset
    const via = p.line.loop ? p.stops[index + 1] : p.stops.at(-1)!
    rows.push([lineButton(p.line), stopButton(network.stops.get(via)!), clock(next)])
  }
  const links = [...network.connections.get(stop.id)!].filter(([id]) => id !== stop.id)
  return (
    block(
      'Station',
      `<section>${row('Waiting now', num(frame.queues[stop.id] ?? 0))}
      ${row('Parking · incl. reservations', num(frame.parking[stop.id] ?? 0) + ' / ' + num(stop.parking))}
      ${row('Street access', network.nodes.has(stop.id) ? btn('node-id/' + network.nodes.get(stop.id), 'Junction ' + network.nodes.get(stop.id), 'ref') : 'No junction')}</section>`,
    ) +
    manifest(game, serviceIntent(game, frame, 'stop', stop.id, editor), 'stop', editor) +
    (rows.length
      ? block('Scheduled departures · local time', table(['Line', 'To / loop via', 'Next'], rows))
      : '') +
    (links.length
      ? block(
          'Walking transfers · before waiting',
          table(
            ['Stop', 'Time'],
            links.map(([id, seconds]) => [stopButton(network.stops.get(id)!), minutes(seconds)]),
          ),
        )
      : '')
  )
}

function journeys(game: Game, frame: TransitFrame) {
  const { totals } = frame
  const { network } = game.sim.transit
  const lines = frame.samples
    .map((r) => {
      const chain = [
        r.parkingNode ? 'Drive and park' : 'Walk',
        ...r.legs.map((l) => lineLink(network, l.line)),
        r.pickup ? 'Walk to car → Drive home' : 'Walk',
      ]
      return section(
        journeyTitle(game, r),
        row(esc(r.purpose) + ' · ' + clock(r.start), minutes(r.ready - r.start)),
        '<p>' + chain.join(' → ') + '</p>',
      )
    })
    .join('')
  const current = section(
    row('Driving to stops', num(frame.driving - frame.drivingHome)),
    row('Driving from stops', num(frame.drivingHome)),
    row('Walking, parking or changing', num(frame.walking)),
    row('Waiting at platforms', num(total(frame.queues))),
    row('On board', num(frame.runs.reduce((sum, r) => sum + r.load, 0))),
  )
  const summary = section(
    row('Started', num(totals.chosen)),
    row('With a car leg', num(totals.drive)),
    row('Transfers made', num(totals.transfers)),
    row('Completed', num(totals.completed)),
    row('Mean door to door', totals.completed ? minutes(totals.elapsed / totals.completed) : '—'),
    row('Cancelled or stranded', num(totals.lost)),
  )
  return (
    block('Transit passengers · now', current) +
    block('Transit journeys · all time', summary) +
    block('Recent arrivals', lines || section('No completed journeys yet.'))
  )
}

function live(game: Game) {
  const { line, stop, page, draft, run, mode } = editing(game)
  const frame = game.sim.transit.frame()
  const { network } = game.sim.transit
  if (draft) return ''
  if (game.sim.transit.watching) return passengerDetail(game, frame, game.sim.transit.watching)
  if (run) {
    const current = frame.runs.find((r) => r.id === run)
    return current
      ? vehicleDetail(game, current)
      : '<section>This vehicle has finished its run. Select another vehicle on the map.</section>'
  }
  if (line) return lineDetail(game, network.lines.get(line)!, frame)
  if (stop) return stopDetail(game, network.stops.get(stop)!, frame)
  if (page === 'matrix') return ''
  if (page === 'journeys') return journeys(game, frame)
  if (page === 'stops') {
    const visible = modeStops(network, mode)
    const queues = stopQueues(network, frame, mode)
    const rows = [...network.stops.values()]
      .filter((s) => !visible || visible.has(s.id))
      .map((s) => [
        stopButton(s),
        num(queues[s.id] ?? 0),
        s.parking ? num(frame.parking[s.id] ?? 0) + ' / ' + num(s.parking) : '—',
      ])
    return rows.length
      ? table(['Stop', 'Waiting now', 'P+R used / total'], rows)
      : section('No stops for this selection.')
  }
  return overview(game, frame)
}

export function transitPanel(game: Game, v: View) {
  if (v.stationWalk) return accessPanel(game, v.stationWalk)
  const { page, draft, warning, line, section: tab, mode, placing, stop, run } = editing(game)
  const filter = !draft && !placing && !line && !stop && !run && page !== 'journeys'
  const service = line && !draft ? game.sim.transit.network.lines.get(line) : undefined
  return (
    head('Public transport') +
    `<div class="transit-map">${input('tx/muted', 'Fade roads and hide traffic', v.muteRoads)}</div>` +
    (draft
      ? ''
      : tabs(
          'tx/tab',
          { lines: 'Lines', stops: 'Stops', matrix: 'Transfers', journeys: 'Journeys' },
          page,
        )) +
    (filter ? '<div class="transit-map">' + modeTabs('tx/mode', mode) + '</div>' : '') +
    (warning ? `<section class="bad">${esc(warning)}</section>` : '') +
    (service
      ? lineHeader(game, service) + (tab === 'edit' ? controls(game) : '')
      : page === 'matrix' && !draft
        ? matrix(game, mode)
        : controls(game)) +
    `<div id="tx-live">${live(game)}</div>`
  )
}

export function updateTransit(game: Game, v: View) {
  if (v.stationWalk) return refreshStudy(game, v.stationWalk)
  const panel = document.getElementById('tx-live')
  if (
    !panel ||
    panel.querySelector(
      'button:not([data-action^="tx/group/"],[data-action^="tx/window/"],[data-action^="tx/period/"]):hover,button:focus,[data-preview]:hover,.tx-plot:hover',
    )
  )
    return
  const offsets = Array.from(panel.querySelectorAll('.tx-intent'), (el) => el.scrollTop)
  panel.innerHTML = live(game)
  panel.querySelectorAll('.tx-intent').forEach((el, i) => {
    el.scrollTop = offsets[i] ?? 0
  })
}
