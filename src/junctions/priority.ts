import { chooseLane } from '../core/driving.ts'
import type { Car, Traffic } from '../core/driving.ts'
import { mergeLane } from '../core/ramps.ts'
import { green, turn } from '../core/routes.ts'
import type { Edge, Graph } from '../core/routes.ts'
import { conflicts } from './conflicts.ts'
import { canJoinRing } from './control.ts'

type Reservation = {
  until: number
  from: number
  incoming: number
  exit: number
  lane: number
}

export interface TrafficState {
  readonly graph: Graph
  readonly traffic: Map<number, Traffic>
  readonly time: number
}

export function exitLane(car: Car, edge: Edge, next: Traffic, graph: Graph) {
  if (car.committed !== undefined) return car.committed
  if (next.block) return chooseLane(next)
  const exit = next.edge
  const merge = mergeLane(edge, exit)
  if (merge !== undefined && exit.road.kind === 'highway') return merge
  const movement = turn(edge, exit)
  if (movement === 'right') return next.lanes.length - 1
  if (movement === 'left') return 0
  if (edge.road.kind === exit.road.kind) return Math.min(car.lane, next.lanes.length - 1)
  return chooseLane(next, graph.edges.get(car.path[2]))
}

// The approach and exit lane are reserved together so independent streams
// can move at the same time. The reservation ends after the crossing time.
export class RightOfWay {
  private busy = new Map<number, Reservation[]>()

  snapshot() {
    return [...this.busy]
  }
  restore(entries: ReturnType<RightOfWay['snapshot']>) {
    this.busy = new Map(entries.filter(([, reservations]) => Array.isArray(reservations)))
  }

  hold(state: TrafficState, car: Car, edge: Edge, exit: Edge, lane: number) {
    const { graph, time, traffic } = state
    if (!green(edge, time)) return 'signal'
    const held = this.busy.get(edge.to.id)
    if (held)
      for (const movement of held) {
        if (movement.until <= time) continue
        // Successive vehicles in the same lane follow their leader through
        // the junction. Keep the reservation against all other streams.
        if (
          movement.from === edge.id &&
          movement.incoming === car.lane &&
          movement.exit === exit.id &&
          movement.lane === lane
        )
          continue
        const from = graph.edges.get(movement.from),
          to = graph.edges.get(movement.exit)
        if (
          from &&
          to &&
          conflicts(edge, exit, lane, from, to, movement.lane, car.lane, movement.incoming)
        )
          return 'conflict'
      }
    if (edge.control === 'free') return 'clear'
    const ringEntry =
      edge.road.roundabout &&
      edge.road.kind === 'ramp' &&
      !edge.primary &&
      edge.control === 'priority'
    if (ringEntry) return canJoinRing(car, edge, graph.incoming, traffic) ? 'clear' : 'yield'
    if (edge.control === 'stop') {
      if (car.standstill < 1) return 'stop'
      if (edge.to.rules?.[edge.road.id] !== 'stop') return 'clear'
    }
    const left = turn(edge, exit) === 'left'
    if ((edge.primary && !left) || car.standstill > 30) return 'clear'
    for (const other of graph.incoming.get(edge.to.id)!) {
      if (other === edge || !green(other, time)) continue
      if (!other.primary && !left) continue
      for (const queue of traffic.get(other.id)!.lanes) {
        const head = queue[0]
        if (!head || head.speed <= 1 || other.length - head.x >= head.speed * 3) continue
        const next = traffic.get(head.path[1])
        if (!next) continue
        const otherLane = exitLane(head, other, next, graph)
        if (conflicts(edge, exit, lane, other, next.edge, otherLane, car.lane, head.lane))
          return 'yield'
      }
    }
    return 'clear'
  }

  reserve(state: TrafficState, edge: Edge, exit: Edge, lane: number, car: Car) {
    const { time, graph } = state
    if (
      edge.control === 'free' &&
      edge.road.lanes <= exit.road.lanes &&
      edge.next.length === 1 &&
      graph.incoming.get(edge.to.id)!.every((e) => e === edge || e.road === exit.road)
    )
      return
    const held = this.busy.get(edge.to.id)?.filter((r) => r.until > time) ?? []
    const duration = Math.max(
      edge.control === 'stop' ? 1.6 : 0.7,
      Math.min(4, edge.setback / Math.max(3, car.speed)),
    )
    held.push({ until: time + duration, from: edge.id, incoming: car.lane, exit: exit.id, lane })
    this.busy.set(edge.to.id, held)
  }
}
