import { exitLane, waitForMerge } from './lanes.ts'
import { uTurnDepth } from '../core/alignment.ts'
import { stopLineDistance, stopTolerance, type Car, type Traffic } from '../core/driving.ts'
import { green, rightOnRed, turn } from '../core/routes.ts'
import type { Edge, Graph } from '../core/routes.ts'
import { conflicts } from './conflicts.ts'
import { canJoinRing, signalState } from './control.ts'

type Reservation = {
  owner?: number
  until: number
  from: number
  incoming: number
  exit: number
  lane: number
}

export interface TrafficState {
  readonly graph: Graph
  readonly cars: ReadonlyMap<number, Car>
  readonly traffic: Map<number, Traffic>
  readonly time: number
  pedestrianConflict?(from: Edge, to: Edge): boolean
}

// A slow turn or a skew crossing can take longer than the initial estimate.
// Reservations from older saves only have an expiry time.
function active(state: TrafficState, movement: Reservation) {
  if (movement.until > state.time) return true
  if (movement.owner === undefined) return false
  const driver = state.cars.get(movement.owner)
  if (
    movement.from === -movement.exit &&
    driver?.approach === movement.from &&
    driver.path[0] === movement.exit
  )
    return driver.x < uTurnDepth(state.graph.edges.get(movement.exit)!)
  return (
    driver?.committed === movement.lane &&
    driver.path[0] === movement.from &&
    driver.path[1] === movement.exit
  )
}

// The approach and exit lane are reserved together so independent streams
// can move at the same time.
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
    const reversing = edge.road === exit.road
    const red = !green(edge, time)
    if (red) {
      if (!rightOnRed(edge, exit)) return 'signal'
      const clearing = edge.phase
        ? edge.phase.clearing !== undefined
        : signalState(edge.to, time).active === 'clear'
      if (clearing) return 'signal'
      if (
        car.speed > 0 ||
        car.standstill < 1 ||
        edge.length - car.x > stopLineDistance(edge, car) + stopTolerance
      )
        return 'stop'
    }
    const nearCrossing =
      reversing && edge.length - car.x < stopLineDistance(edge, car) + 5 + car.speed ** 2 / 4
    if ((red || nearCrossing) && state.pedestrianConflict?.(edge, exit)) return 'yield'
    const held = this.busy.get(edge.to.id)
    if (held)
      for (const movement of held) {
        if (!active(state, movement)) continue
        // Successive vehicles in the same lane follow their leader through
        // the junction. Keep the reservation against all other streams.
        if (
          !reversing &&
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
    if (waitForMerge(state, car, edge, exit, lane)) return 'yield'
    if (edge.control === 'free' && !reversing) return 'clear'
    const ringEntry =
      edge.road.roundabout &&
      edge.road.kind === 'ramp' &&
      !edge.primary &&
      edge.control === 'priority'
    if (ringEntry) return canJoinRing(car, edge, graph.incoming, traffic) ? 'clear' : 'yield'
    if (edge.control === 'stop') {
      if (car.standstill < 1) return 'stop'
      if (!reversing && edge.to.rules?.[edge.road.id] !== 'stop') return 'clear'
    }
    const left = turn(edge, exit) === 'left'
    const mustYield = red || reversing
    if (!mustYield && ((edge.primary && !left) || car.standstill > 30)) return 'clear'
    for (const other of graph.incoming.get(edge.to.id)!) {
      if (other === edge || !green(other, time)) continue
      if (!mustYield && !other.primary && !left) continue
      for (const queue of traffic.get(other.id)!.lanes) {
        const head = queue[0]
        if (!head) continue
        if (mustYield) {
          // A queue at the line can begin to move as soon as its light changes.
          const distance = other.length - head.x - stopLineDistance(other, head)
          if (distance > Math.max(2, head.speed * 3)) continue
        } else if (head.speed <= 1 || other.length - head.x >= head.speed * 3) continue
        const next = traffic.get(head.path[1])
        if (!next) continue
        const otherLane = exitLane(head, other, next, graph)
        if (otherLane < 0) continue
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
      !edge.to.uTurns?.length &&
      !edge.to.connectors?.[edge.road.id] &&
      edge.road.lanes <= exit.road.lanes &&
      edge.next.length === 1 &&
      graph.incoming.get(edge.to.id)!.every((e) => e === edge || e.road === exit.road)
    )
      return
    const held = this.busy.get(edge.to.id)?.filter((r) => active(state, r)) ?? []
    const duration = Math.max(
      edge.control === 'stop' ? 1.6 : 0.7,
      Math.min(4, edge.setback / Math.max(3, car.speed)),
    )
    held.push({
      owner: car.id,
      until: time + duration,
      from: edge.id,
      incoming: car.lane,
      exit: exit.id,
      lane,
    })
    this.busy.set(edge.to.id, held)
  }
}
