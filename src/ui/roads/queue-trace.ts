import type { Car } from '../../core/driving.ts'
import type { Edge } from '../../core/routes.ts'
import type { Simulation } from '../../core/simulation.ts'
import { waitReason } from '../../junctions/queues.ts'
import { btn, esc } from '../html.ts'
import { junction } from './direction.ts'

type Section = { edge: Edge; front: Car; count: number }

// The display has the current positions and the last following decisions.
// A leader may already have moved or changed lanes since that decision.
export function traceQueue(sim: Simulation, first: Car) {
  const sections: Section[] = []
  const seen = new Set<number>()
  let car = first
  while (car.speed < 1.4) {
    if (seen.has(car.id)) return { sections, cycle: true }
    seen.add(car.id)
    const edge = sim.graph.edges.get(car.path[0])!
    const section = sections.at(-1)
    if (section?.edge === edge) {
      section.count++
      section.front = car
    } else sections.push({ edge, front: car, count: 1 })
    if (car.blockedBy === undefined) break
    const leader = sim.cars.get(car.blockedBy)
    if (!leader) break
    if (car.hold === 'leader') {
      if (leader.path[0] !== edge.id || leader.lane !== car.lane || leader.x <= car.x) break
    } else if (car.hold !== 'storage' || leader.path[0] !== car.path[1]) break
    car = leader
  }
  return { sections, cycle: false }
}

export function downstreamQueue(sim: Simulation, first: Car) {
  const { sections, cycle } = traceQueue(sim, first)
  if (sections.length < 2) return ''
  const { edge: last } = sections.at(-1)!
  // The panel is held still while a link is hovered. Preserve the same
  // road sequence and endpoints in its preview and click target.
  const ids = sections.map((s) => s.edge.id).join(',')
  const preview = ['spill', first.id, ids, first.x, sections.at(-1)!.front.x, sim.time].join('/')
  const label = cycle ? 'Circular wait' : 'Follow queue'
  const rows = sections.slice(1).map(({ edge, front, count }) => {
    const road = btn(
      'focus/' + edge.road.id,
      esc(edge.road.name || 'Road ' + edge.road.id),
      'ref',
      'Inspect receiving road',
    )
    const reason = btn(
      'vehicle/' + front.id,
      waitReason(front, edge) || 'Inspect',
      'ref',
      'Inspect vehicle ' + front.id,
    )
    return `<tr title="${count} linked in lane ${front.lane + 1}"><td>${road}</td><td>${junction(edge)}</td><td>${front.lane + 1}</td><td>${reason}</td></tr>`
  })
  return `<div class="road-line"><b>From lane ${first.lane + 1} · downstream</b><button class="ref" data-action="focus/${last.road.id}" data-preview="${preview}" title="Hover to trace the queue. Click to inspect the last road.">${label}</button></div>
    <table class="queue-trace"><thead><tr><th>Road</th><th>To</th><th>Lane</th><th>At front</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
}
