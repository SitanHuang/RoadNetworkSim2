import type { Simulation } from '../../core/simulation.ts'
import { junction } from './direction.ts'
import { btn, esc, num, row } from '../html.ts'

interface EntryQueue {
  road?: number
  node: number
  count: number
  oldest: number
}

// The requested frontage stays with a trip even if the next admission
// attempt must use a junction because the street is closed.
export function entryDetail(sim: Simulation, origin: number) {
  const queues = new Map<string, EntryQueue>()
  let waiting = 0
  for (const trip of sim.pending) {
    if (trip.source !== origin || trip.busRun !== undefined) continue
    const road = trip.entry?.edge
    const key = road === undefined ? 'junction/' + trip.origin : 'road/' + road
    let queue = queues.get(key)
    if (!queue) {
      queue = { road, node: trip.origin, count: 0, oldest: 0 }
      queues.set(key, queue)
    }
    queue.count++
    queue.oldest = Math.max(queue.oldest, sim.time - trip.start)
    waiting++
  }
  const summary =
    row('Awaiting road access now', num(waiting)) +
    row('Lost at entry · all time', num(sim.losses.entryByOrigin[origin] ?? 0))
  if (!waiting) return summary
  const rows = [...queues.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ road, node, count, oldest }) => {
      const edge = road === undefined ? undefined : sim.graph.edges.get(road)
      const street = edge
        ? btn(
            'focus/' + edge.road.id,
            esc(edge.road.name || 'Road ' + edge.road.id),
            'flat',
            'Inspect ' +
              (edge.road.name || 'road ' + edge.road.id) +
              ' towards junction ' +
              edge.to.id,
          )
        : 'Junction'
      const target = edge
        ? junction(edge)
        : sim.graph.nodes.has(node)
          ? btn('node-id/' + node, String(node), 'ref', 'Inspect junction ' + node)
          : '—'
      return `<tr><td>${street}</td><td>${target}</td><td>${num(count)}</td><td>${num(oldest)} s</td></tr>`
    })
    .join('')
  return (
    summary +
    `<table class="entry-queues"><thead><tr><th>Requested exit</th><th>Direction</th><th>Veh</th><th>Oldest</th></tr></thead><tbody>${rows}</tbody></table>`
  )
}
