import type { Car, Traffic } from './driving.ts'
import { advance, stopLineDistance, stopTolerance } from './driving.ts'
import { size } from './vehicles.ts'
import { green, rightOnRed } from './routes.ts'
import { speedAt, approachSpeed, uTurnDepth, uTurnSpeed } from './alignment.ts'
import { gradeAt } from '../terrain/model.ts'
import { courtesyGap, exitLane, laneDrop, mergingNeighbour } from '../junctions/lanes.ts'
import type { RightOfWay, TrafficState } from '../junctions/priority.ts'

// A moving platoon makes space as it clears the junction. Estimate the
// leader's rear position when the follower clears the far side, bounded by
// the next vehicle or obstruction. Car following still uses the current gap.
function clearingExit(
  lane: Car[],
  leader: Car,
  obstruction: number,
  distance: number,
  speed: number,
  need: number,
) {
  const ahead = lane.at(-2)
  const elapsed = Math.min(4, distance / Math.max(speed, leader.speed))
  const room = Math.min(
    obstruction,
    ahead ? ahead.x + ahead.speed * elapsed - size(ahead.vehicle) : Infinity,
  )
  const front = need + size(leader.vehicle)
  if (front + 2 > room) return false
  return leader.x + elapsed * leader.speed >= front
}

// A long crossing can hold more than one moving vehicle before the
// junction centre. Count the space already claimed by this lane in
// the same exit. Drivers on different approaches still need a reservation.
function claimedSpace(link: Traffic, car: Car, exit: Traffic, lane: number) {
  let claimed = 0
  for (const ahead of link.lanes[car.lane]) {
    if (ahead === car) break
    if (ahead.path[1] === exit.edge.id && ahead.committed === lane)
      claimed += size(ahead.vehicle) + 2
  }
  return claimed
}

// The nearest constraint can be a leader, a lane obstruction or a stop
// line. A committed driver retains the receiving lane until the turn ends.
function constraints(
  state: TrafficState,
  junctions: RightOfWay,
  link: Traffic,
  car: Car,
  leader: Car | undefined,
  front: number,
  dt: number,
) {
  const edge = link.edge
  let blocker = leader
  car.hold = leader ? 'leader' : 'clear'
  let gap = front - car.x - (leader ? size(leader.vehicle) : 0)
  let speed = leader?.speed ?? 0
  const remaining = edge.length - car.x
  const stopDistance = stopLineDistance(edge, car)
  let next: Traffic | undefined
  let admitted = false
  let index = 0
  const lineGap = remaining - stopDistance + 2
  const approachingLine =
    car.x <= edge.length - stopDistance && remaining - stopDistance <= car.speed * dt + 1
  const joining =
    leader &&
    leader.committed !== undefined &&
    leader.speed > 1 &&
    car.committed === undefined &&
    approachingLine
  if ((!leader || joining) && car.path.length > 1) {
    next = state.traffic.get(car.path[1])!
    index = exitLane(car, edge, next, state.graph)
    if (index < 0) {
      car.hold = 'yield'
      if (lineGap < gap) {
        gap = Math.max(0, lineGap)
        speed = 0
      }
    } else {
      const lane = next.lanes[index]
      const tail = lane.at(-1)
      const obstruction = next.block?.lane === index ? next.block.x : Infinity
      const space = Math.min(tail ? tail.x - size(tail.vehicle) : Infinity, obstruction)
      if (!leader && space < obstruction) blocker = tail
      const claimed = leader ? claimedSpace(link, car, next, index) : 0
      const need = claimed + Math.min(next.edge.length * 0.7, stopDistance + size(car.vehicle) / 2)
      if (car.committed === undefined) car.hold = junctions.hold(state, car, edge, next.edge, index)
      const clear = car.hold === 'clear'
      const following =
        tail !== undefined &&
        tail.speed > 1 &&
        tail.approach === edge.id &&
        (tail.approachLane === car.lane ||
          (tail.approachLane !== undefined &&
            tail.approachLane >= index &&
            car.lane >= index &&
            laneDrop(edge, next.edge, index)))
      admitted =
        car.committed !== undefined ||
        (clear &&
          need <= next.edge.length &&
          (space >= need ||
            (following &&
              clearingExit(lane, tail, obstruction, remaining + stopDistance, car.speed, need))))
      // On approach, follow a moving queue at its measured speed. Recheck
      // storage before the front of the vehicle crosses the stop line.
      const clearing =
        tail &&
        space < obstruction &&
        tail.speed > 1 &&
        remaining - stopDistance > car.speed * dt + 1
      if (!clear || (!admitted && !clearing)) {
        gap = Math.max(0, Math.min(lineGap, gap))
        speed = 0
        if (clear) {
          car.hold = 'storage'
          blocker = space < obstruction ? tail : undefined
        } else if (
          (car.hold === 'conflict' || car.hold === 'yield') &&
          remaining - stopDistance > car.speed * dt + 1 &&
          laneDrop(edge, next.edge, index)
        ) {
          const merging = mergingNeighbour(link, car, next.edge, index)
          if (merging?.committed === index && merging.speed > 1) {
            // Approach behind a moving neighbour without crossing the stop
            // line. The lane reservation is checked again on the next tick.
            gap = Math.max(gap, merging.x - car.x - size(merging.vehicle))
            speed = merging.speed
          }
        }
      } else if (leader) {
        car.hold = 'leader'
      } else if (space < Infinity) {
        // A distant stopped vehicle still affects car following, but this
        // driver has permission to proceed or is approaching a moving tail.
        gap = Math.max(0, remaining + space)
        speed = space < obstruction ? tail!.speed : 0
      }
    }
  } else if (
    leader &&
    car.committed === undefined &&
    car.path.length > 1 &&
    remaining >= stopDistance &&
    lineGap < gap &&
    (!green(edge, state.time) || approachingLine)
  ) {
    gap = lineGap
    speed = 0
    blocker = undefined
    if (!green(edge, state.time)) car.hold = 'signal'
  }
  if (link.lanes.length > 1 && remaining < 100 && car.speed < 4) {
    const room = courtesyGap(link, car)
    if (room < gap) {
      car.hold = 'yield'
      speed = 0
      gap = room
      blocker = undefined
      admitted = false
    }
  }
  const courtesy = link.courtesy?.get(car.id)
  if (courtesy && courtesy.lane === car.lane && courtesy.at >= car.x && courtesy.at - car.x < gap) {
    car.hold = 'yield'
    gap = courtesy.at - car.x
    speed = 0
    admitted = false
  }
  const block = link.block
  if (block && block.lane === car.lane && car.x <= block.x && block.x - car.x < gap) {
    car.hold = 'closure'
    gap = block.x - car.x
    speed = 0
  }

  // Following distance governs acceleration. Even if the leader pulls
  // away within this step, a crossing still needs its own admission.
  const line = edge.length - stopDistance
  const holdAtLine =
    car.path.length > 1 && car.committed === undefined && !admitted && car.x <= line
  let stopLimit = holdAtLine ? Math.min(gap, line - car.x) : gap
  // The following model approaches the stop line asymptotically.
  // End the last few centimetres of creep before accepting a gap on red.
  if (
    holdAtLine &&
    next &&
    car.speed < 0.4 &&
    line - car.x <= stopTolerance &&
    rightOnRed(edge, next.edge) &&
    !green(edge, state.time)
  )
    stopLimit = 0
  let stepLimit = Infinity
  // A short section can end within this step. Permission at its entrance
  // does not extend to the next junction. Brake for a visible red upstream.
  if (next && admitted && !leader && car.path.length > 2) {
    const exit = next.edge
    // Leave a millimetre before the next line to avoid rounding past it
    // when changing coordinates. A step boundary alone never stops a car.
    const toLine = remaining + (exit.length - stopLineDistance(exit, car))
    stepLimit = toLine - 0.001
    if (toLine < edge.limit ** 2 / 4 + 5 && !green(exit, state.time)) {
      stopLimit = Math.min(stopLimit, stepLimit)
      if (toLine + 2 < gap) {
        gap = toLine + 2
        speed = 0
      }
    }
  }
  return { gap, speed, index, next, line, admitted, blocker, stopLimit, stepLimit }
}

export function moveVehicle(
  state: TrafficState,
  junctions: RightOfWay,
  link: Traffic,
  car: Car,
  leader: Car | undefined,
  front: number,
  dt: number,
  rain: number,
) {
  const { edge, block } = link
  const { gap, speed, index, next, line, admitted, blocker, stopLimit, stepLimit } = constraints(
    state,
    junctions,
    link,
    car,
    leader,
    front,
    dt,
  )
  const remaining = edge.length - car.x
  const before = car.x
  const moving = car.speed > 0
  const heavy = car.vehicle === 'truck' || car.vehicle === 'bus'
  let limit = speedAt(edge, before, heavy)
  if (car.approach === -edge.id && before < uTurnDepth(edge)) limit = Math.min(limit, uTurnSpeed)
  if (remaining < (edge.limit * edge.limit) / 4 + 5 && car.path.length > 1) {
    const exit = next?.edge ?? state.graph.edges.get(car.path[1])!
    limit = Math.min(limit, approachSpeed(edge, exit, remaining))
  }
  if (link.opposite !== undefined && Math.abs(link.opposite - before) < 70) limit *= 0.8
  if (block && Math.abs(block.x - before) < 90) limit *= 0.7
  advance(
    car,
    dt,
    limit,
    gap,
    speed,
    gradeAt(edge.profile, before, edge.id < 0),
    rain,
    stopLimit,
    stepLimit,
  )
  // Time spent creeping in the queue does not count towards the stop.
  if (moving && !car.speed && car.hold === 'stop' && edge.control === 'signal') car.standstill = 0
  // Keep the observed dependency for inspection. The receiving lane may
  // change by the time the next display frame is drawn.
  let blockedBy: number | undefined
  if (car.speed < 1.4 && car.x < edge.length) {
    const close = gap <= 2 + 1.4 * car.gap * (1 + 0.25 * rain)
    if (car.hold === 'storage' || (car.hold === 'leader' && close)) blockedBy = blocker?.id
  }
  if (blockedBy !== undefined) car.blockedBy = blockedBy
  else if (car.blockedBy !== undefined) delete car.blockedBy
  if (next && admitted && car.committed === undefined && car.x > line) {
    car.committed = index
    junctions.reserve(state, edge, next.edge, index, car)
  }

  return { gap, speed, index, next }
}
