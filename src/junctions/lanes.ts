import { size } from '../core/vehicles.ts'
import {
  hasLaneChangeSpace,
  chooseLane,
  laneChoiceLookahead,
  turnLane,
  stopLineDistance,
} from '../core/driving.ts'
import type { Car, Traffic } from '../core/driving.ts'
import { mergeLane } from '../core/ramps.ts'
import { turn, type Edge, type Graph } from '../core/routes.ts'
import type { TrafficState } from './priority.ts'

// Only the outside stream can reach an added lane without crossing a
// parallel stream. A short pocket may leave no room for a later lane change.
function widening(car: Car, next: Traffic, graph: Graph) {
  const { edge, lanes } = next
  const turnExit = graph.edges.get(car.path[2])
  if (turnExit && !hasLaneChangeSpace(edge)) {
    const required = turnLane(edge, turnExit)
    if (required !== undefined) return Math.max(required, car.lane)
  }
  const queue = lanes[car.lane].at(-1)
  if (!queue || queue.speed >= 1.4 || queue.x > laneChoiceLookahead) return car.lane
  let best = car.lane
  let space = queue.x - size(queue.vehicle)
  const end = edge.length - stopLineDistance(edge, car)
  for (let i = car.lane + 1; i < lanes.length; i++) {
    const tail = lanes[i].at(-1)
    const room = tail ? tail.x - size(tail.vehicle) : end
    const mergeCost = turnExit && i >= turnExit.road.lanes ? size(car.vehicle) + 2 : 0
    if (room - mergeCost > space + 2) {
      space = room - mergeCost
      best = i
    }
  }
  return best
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
  if (edge.road.kind === exit.road.kind) {
    if (
      (edge.road.kind === 'street' || edge.road.kind === 'avenue') &&
      car.lane === edge.road.lanes - 1 &&
      next.lanes.length > edge.road.lanes
    )
      return widening(car, next, graph)
    return Math.min(car.lane, next.lanes.length - 1)
  }
  return chooseLane(next, graph.edges.get(car.path[2]))
}

export function laneDrop(edge: Edge, exit: Edge, lane: number) {
  return (
    edge.road.lanes === exit.road.lanes + 1 &&
    lane === exit.road.lanes - 1 &&
    edge.road.kind === exit.road.kind &&
    (edge.road.kind === 'street' || edge.road.kind === 'avenue') &&
    turn(edge, exit) === 'straight'
  )
}

export function mergingNeighbour(link: Traffic, car: Car, exit: Edge, lane: number) {
  const other = car.lane === lane ? lane + 1 : lane
  const head = link.lanes[other]?.[0]
  if (head?.path[1] === exit.id) return head
}

// When two queued lanes feed one, the last vehicle to enter the receiving
// lane identifies the stream that should leave the next gap for its neighbour.
export function waitForMerge(state: TrafficState, car: Car, edge: Edge, exit: Edge, lane: number) {
  if (!laneDrop(edge, exit, lane) || car.lane < lane) return false
  const link = state.traffic.get(edge.id)!
  const head = mergingNeighbour(link, car, exit, lane)
  if (!head) return false
  if (head.committed !== undefined) return head.committed === lane
  const next = state.traffic.get(exit.id)!
  if (next.block || link.block?.lane === head.lane) return false
  const previous = next.lanes[lane].at(-1)
  if (
    car.speed >= 1.4 ||
    head.speed >= 1.4 ||
    edge.length - head.x > stopLineDistance(edge, head) + 2
  )
    return false
  if (previous?.approach === edge.id) return previous.approachLane === car.lane
  return head.standstill > car.standstill + 2
}
