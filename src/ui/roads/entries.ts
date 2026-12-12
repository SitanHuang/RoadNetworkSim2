import { DrivewayForecast } from '../../core/driveway-forecast.ts'
import { drivewayId } from '../../core/frontage.ts'
import type { Game } from '../../city/game.ts'
import type { Trip } from '../../core/demand.ts'
import { endpoint } from '../../core/external.ts'
import type { Simulation } from '../../core/simulation.ts'
import { junction } from './direction.ts'
import { btn, esc, metres, num, row } from '../html.ts'

interface EntryQueue {
  first: Trip
  count: number
}

// Keep the requested frontage visible even when a closed street forces
// a driver to try a nearby junction instead.
function queues(sim: Simulation, include: (trip: Trip) => boolean) {
  const groups = new Map<string, EntryQueue>()
  for (const trip of sim.pending) {
    if (trip.busRun !== undefined || !include(trip)) continue
    const { entry } = trip
    const key = entry
      ? trip.source + '/' + drivewayId(entry.edge, entry.x)
      : 'junction/' + trip.origin
    const queue = groups.get(key)
    if (queue) {
      if (trip.start < queue.first.start) queue.first = trip
      queue.count++
    } else groups.set(key, { first: trip, count: 1 })
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.first.start - b.first.start)
}

const reasons = {
  front: 'Needs space ahead',
  back: 'Needs space behind',
  both: 'Needs both gaps',
  line: 'Earlier request',
  closure: 'Lane blocked',
}

function obstruction(sim: Simulation, trip: Trip, forecast: DrivewayForecast) {
  const { entry, entryWait: wait } = trip
  if (!entry || !wait) return ''
  const estimate = forecast.estimate(entry, sim.time)
  const driver = wait.offer && sim.cars.get(wait.offer.id)
  const yielding =
    driver && driver.path[0] === entry.edge && driver.lane === wait.lane
      ? btn(
          'vehicle/' + driver.id,
          'Yielding · ' + driver.id,
          'ref',
          'Inspect the driver leaving a gap',
        )
      : ''
  const locate = btn(
    'driveway/' + entry.edge + '/' + entry.x,
    metres(entry.x),
    'ref',
    'Locate this driveway · distance from the upstream junction',
  )
  return `<tr class="entry-gap"><td colspan="4"><div>${locate}<span>Lane ${wait.lane + 1} · ${reasons[wait.reason]}</span><span title="Estimated wait for a new trip from this driveway. Other origins using the same entrance are included.">Est. ${num(estimate)} s</span>${yielding}</div></td></tr>`
}

function table(sim: Simulation, groups: EntryQueue[], game?: Game) {
  const forecast = new DrivewayForecast(sim.pending)
  const rows = groups.map(({ first, count }) => {
    const edge = first.entry && sim.graph.edges.get(first.entry.edge)
    const name = game ? endpoint(game.city, first.source) : edge?.road.name
    const label = name || (edge ? 'Road ' + edge.road.id : 'Junction')
    const place = game
      ? btn(
          first.source < 0 ? 'node-id/' + -first.source : 'zone-id/' + first.source,
          esc(label),
          'flat',
          'Inspect ' + label,
        )
      : edge
        ? btn(
            'focus/' + edge.road.id,
            esc(label),
            'flat',
            'Inspect ' + label + ' towards junction ' + edge.to.id,
          )
        : 'Junction'
    const node = first.origin
    const target = edge
      ? junction(edge)
      : sim.graph.nodes.has(node)
        ? btn('node-id/' + node, String(node), 'ref', 'Inspect junction ' + node)
        : '—'
    return `<tr><td>${place}</td><td>${target}</td><td>${num(count)}</td><td>${num(sim.time - first.start)} s</td></tr>${obstruction(sim, first, forecast)}`
  })
  return `<table class="entry-queues"><thead><tr><th>${game ? 'Origin' : 'Requested exit'}</th><th>Direction</th><th>Veh</th><th title="Time already spent waiting by the oldest request in this group">Oldest</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
}

export function entryDetail(sim: Simulation, origin: number) {
  const groups = queues(sim, (t) => t.source === origin)
  const total = groups.reduce((n, q) => n + q.count, 0)
  return (
    row('Awaiting road access now', num(total)) +
    row('Lost at entry · all time', num(sim.losses.entryByOrigin[origin] ?? 0)) +
    (groups.length ? table(sim, groups) : '')
  )
}

export function roadEntries(game: Game, road: number) {
  const groups = queues(game.sim, (t) => !!t.entry && Math.abs(t.entry.edge) === road)
  if (!groups.length) return ''
  return '<h3>Waiting at requested driveways</h3>' + table(game.sim, groups, game)
}
