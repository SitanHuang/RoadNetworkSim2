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
import { counts } from './model.ts'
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
  const lines = Array.from(network.lines.values())
  if (!lines.length) return ''
  const rows = lines.map((line) => {
    const c = frame.counts[line.id] ?? counts()
    const status = !line.enabled
      ? 'Off'
      : network.issues.has(line.id)
        ? '<span class="bad">Gap</span>'
        : network.railExceptions.has(line.id)
          ? '<span class="bad">Limits</span>'
          : line.headway / 60 + ' min'
    return [lineButton(line), status, num(frame.waiting[line.id] ?? 0), num(c.boarded)]
  })
  const aboard = frame.runs.reduce((n, r) => n + r.load, 0)
  return (
    block(
      'Services · both directions',
      table(
        [
          'Line',
          '<span title="Scheduled interval between departures in each direction">Headway</span>',
          '<span title="People waiting for this line at all stops">Waiting now</span>',
          '<span title="All boardings since the line opened, including transfers">Boardings</span>',
        ],
        rows,
      ) +
        '<p class="tx-note">Headway is the scheduled gap between departures in each direction. Boardings count every time a passenger got on since the line opened, including transfers.</p>',
    ) +
    block(
      'Live operation',
      values([
        ['Vehicles', num(frame.runs.length)],
        ['On board', num(aboard)],
        ['Waiting', num(total(frame.queues))],
        ['On foot or changing', num(frame.walking)],
        ['Driving to stops', num(frame.driving)],
        ['P+R incl. reserved', num(total(frame.parking))],
      ]),
    ) +
    chart(frame)
  )
}

function lineDetail(game: Game, line: Line, frame: TransitFrame) {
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
  switch (editing(game).section) {
    case 'edit':
      return ''
    case 'demand':
      return demand(game, line, frame)
    case 'riders':
      return riders(game, line, frame)
    case 'runs':
      break
    default:
      return diagram(game, line, frame) + lap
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

function stopDetail(game: Game, stop: Stop, frame: TransitFrame) {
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
    manifest(game, frame.platforms[stop.id], 'stop') +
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
      const chain = r.legs.map((l) => lineLink(network, l.line)).join(' → ')
      return section(
        journeyTitle(game, r),
        row(esc(r.purpose) + ' · ' + clock(r.start), minutes(r.ready - r.start)),
        '<p>' + (r.parkingNode ? 'Drive and park' : 'Walk') + ' → ' + chain + ' → Walk</p>',
      )
    })
    .join('')
  const current = section(
    row('Driving to stops', num(frame.driving)),
    row('Walking, parking or changing', num(frame.walking)),
    row('Waiting at platforms', num(total(frame.queues))),
    row('On board', num(frame.runs.reduce((sum, r) => sum + r.load, 0))),
  )
  const summary = section(
    row('Started', num(totals.chosen)),
    row('With car access', num(totals.drive)),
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
  const { line, stop, page, draft, run } = editing(game)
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
    const rows = Array.from(network.stops.values(), (s) => [
      stopButton(s),
      num(frame.queues[s.id] ?? 0),
      s.parking ? num(frame.parking[s.id] ?? 0) + ' / ' + num(s.parking) : '—',
    ])
    return rows.length ? table(['Stop', 'Waiting now', 'P+R used / total'], rows) : ''
  }
  return overview(game, frame)
}

export function transitPanel(game: Game, v: View) {
  const { page, draft, warning, line, section: tab } = editing(game)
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
    (warning ? `<section class="bad">${esc(warning)}</section>` : '') +
    (service
      ? lineHeader(game, service) + (tab === 'edit' ? controls(game) : '')
      : page === 'matrix' && !draft
        ? matrix(game)
        : controls(game)) +
    `<div id="tx-live">${live(game)}</div>`
  )
}

export function updateTransit(game: Game, _v: View) {
  const panel = document.getElementById('tx-live')
  if (
    !panel ||
    panel.querySelector(
      'button:not([data-action^="tx/group/"]):hover,button:focus,[data-preview]:hover,.tx-plot:hover',
    )
  )
    return
  const offsets = Array.from(panel.querySelectorAll('.tx-intent'), (el) => el.scrollTop)
  panel.innerHTML = live(game)
  panel.querySelectorAll('.tx-intent').forEach((el, i) => {
    el.scrollTop = offsets[i] ?? 0
  })
}
