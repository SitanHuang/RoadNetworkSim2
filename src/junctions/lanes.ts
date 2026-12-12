import { nearestLane, sources } from './connections.ts'
import { size } from '../core/vehicles.ts'
import { chooseLane, laneChoiceLookahead, stopLineDistance } from '../core/driving.ts'
import { plannedSources, receivingMask } from './lane-plan.ts'
import type { Car, Traffic } from '../core/driving.ts'
import { turn, type Edge, type Graph } from '../core/routes.ts'
import type { TrafficState } from './priority.ts'

// Only the outside stream can reach an added lane without crossing a
// parallel stream. A short pocket may leave no room for a later lane change.
function widening(car: Car, next: Traffic, graph: Graph) {
  const { edge, lanes } = next
  const turnExit = graph.edges.get(car.path[2])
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
  const exit = next.edge
  let legal = receivingMask(edge, car.lane, exit, car.path, graph)
  if (!legal) return -1
  if ((legal & (legal - 1)) === 0) return 31 - Math.clz32(legal)
  const preferred = plannedSources(exit, car.path, 1, graph, exit.limit * 14)
  legal = preferred & legal || legal
  if (
    !next.block &&
    edge.road.kind === exit.road.kind &&
    car.lane === edge.road.lanes - 1 &&
    next.lanes.length > edge.road.lanes &&
    !edge.to.connectors?.[edge.road.id]?.[exit.road.id]
  ) {
    const lane = widening(car, next, graph)
    if (legal & (1 << lane)) return lane
  }
  return chooseLane(next, legal)
}

// A slow driver can leave a gap for the head of a neighbouring queue.
// A car alongside the requester keeps going so the gap can actually open.
export function courtesyGap(link: Traffic, car: Car) {
  if (car.gap < 1.25 || car.speed > 4 || car.committed !== undefined) return Infinity
  const edge = link.edge
  let gap = Infinity
  for (let side = -1; side <= 1; side += 2) {
    const head = link.lanes[car.lane + side]?.[0]
    if (
      !head ||
      edge.length - head.x > 35 ||
      head.standstill < 2 ||
      head.committed !== undefined ||
      head.x <= car.x
    )
      continue
    const rows = edge.connections.get(head.path[1])
    if (!rows || rows[head.lane] || nearestLane(sources(rows), head.lane) !== car.lane) continue
    const room = head.x - car.x - size(head.vehicle)
    if (room >= 2 + (car.speed * car.speed) / 4 && room < 20) gap = Math.min(gap, room)
  }
  return gap
}

export function laneDrop(edge: Edge, exit: Edge, lane: number) {
  return (
    edge.road.lanes === exit.road.lanes + 1 &&
    !edge.to.connectors?.[edge.road.id] &&
    !edge.fork &&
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
