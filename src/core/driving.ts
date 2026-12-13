import { allLanes, nearestLane, sources } from '../junctions/connections.ts'
import { entryMargin, exitMargin, plannedSources } from '../junctions/lane-plan.ts'
import { size } from './vehicles.ts'
import type { Edge, Graph } from './routes.ts'
import type { Trip } from './demand.ts'

export function stopLineDistance(edge: Edge, car: Car) {
  return Math.min(edge.length * 0.6, edge.setback + (size(car.vehicle) - 5) / 2)
}

export const stopTolerance = 0.05

export const holds = [
  'clear',
  'signal',
  'conflict',
  'stop',
  'yield',
  'leader',
  'storage',
  'closure',
] as const
export type Hold = (typeof holds)[number]

export interface Car extends Trip {
  hold?: Hold
  /** Vehicle limiting this driver at the last step, including across a junction. */
  blockedBy?: number
  id: number
  path: number[]
  lane: number
  committed?: number
  approach?: number
  approachLane?: number
  previousLane?: number
  lastLaneChange?: number
  lastCourtesy?: number
  x: number
  speed: number
  standstill: number
  distance: number
  delay: number
  sectionLoss?: number
  profile: number
  gap: number
  power: number
  factor: number
  changed: number
  lastCheck: number
}

// All drivers use the same property layout through admission, movement
// and recovery from older saves. Keep optional fields in place as their
// values change so the motion loop can reuse property offsets.
export function drivingState(saved: Car): Car {
  return {
    id: saved.id,
    path: saved.path,
    lane: saved.lane,
    x: saved.x,
    speed: saved.speed,
    standstill: saved.standstill,
    distance: saved.distance,
    delay: saved.delay,
    sectionLoss: saved.sectionLoss,
    profile: saved.profile,
    gap: saved.gap,
    power: saved.power,
    factor: saved.factor,
    changed: saved.changed,
    lastCheck: saved.lastCheck,
    hold: saved.hold,
    blockedBy: saved.blockedBy,
    committed: saved.committed,
    approach: saved.approach,
    approachLane: saved.approachLane,
    previousLane: saved.previousLane,
    lastLaneChange: saved.lastLaneChange,
    lastCourtesy: saved.lastCourtesy,
    vehicle: saved.vehicle,
    market: saved.market,
    marketLink: saved.marketLink,
    boundary: saved.boundary,
    fixture: saved.fixture,
    resident: saved.resident,
    inactiveEntry: saved.inactiveEntry,
    entryWait: saved.entryWait,
    commute: saved.commute,
    driver: saved.driver,
    trial: saved.trial,
    holdsParking: saved.holdsParking,
    busRun: saved.busRun,
    parkRide: saved.parkRide,
    entry: saved.entry,
    exit: saved.exit,
    origin: saved.origin,
    target: saved.target,
    source: saved.source,
    destination: saved.destination,
    purpose: saved.purpose,
    start: saved.start,
  } satisfies Record<keyof Car, unknown>
}

export interface Traffic {
  courtesy?: Map<number, { lane: number; at: number }>
  block?: import('./incidents.ts').Incident
  opposite?: number
  edge: Edge
  lanes: Car[][]
  exits: number
  departures?: number
  loss?: number
  flow: number
  speed: number
  queue: number
  count: number
}

export function acceleration(
  speed: number,
  desired: number,
  gap: number,
  leader: number,
  headway: number,
  power: number,
) {
  const dynamic = speed * headway + (speed * (speed - leader)) / (2 * Math.sqrt(power * 2))
  const safe = 2 + Math.max(0, dynamic)
  const speedRatioSquared = (speed / desired) ** 2
  return power * (1 - speedRatioSquared * speedRatioSquared - (safe / Math.max(0.1, gap)) ** 2)
}

export function advance(
  car: Car,
  dt: number,
  limit: number,
  gap: number,
  leader: number,
  grade = 0,
  rain = 0,
  stopLimit = gap,
  stepLimit = Infinity,
) {
  // Drivers compensate for part of the grade with throttle. Trucks have less spare power.
  const power = Math.max(
    0.3,
    Math.min(
      car.power * 1.25,
      car.power - 9.81 * grade * (car.vehicle === 'truck' || car.vehicle === 'bus' ? 0.8 : 0.45),
    ),
  )
  const desired = limit * car.factor * (1 - 0.12 * rain)
  const a = acceleration(car.speed, desired, gap, leader, car.gap * (1 + 0.25 * rain), power)
  const t = a < 0 ? Math.min(dt, -car.speed / a) : dt
  const travel = Math.max(0, Math.min(stopLimit, stepLimit, car.speed * t + (a * t * t) / 2))
  car.x += travel
  car.distance += travel
  car.speed = travel >= stopLimit ? 0 : Math.max(0, car.speed + a * t)
  car.delay += Math.max(0, dt - travel / limit)
  car.sectionLoss = (car.sectionLoss ?? 0) + Math.max(0, dt - travel / desired)
  car.standstill = car.speed < 0.4 ? car.standstill + dt : 0
}

export const laneChoiceLookahead = 100

export function chooseLane(traffic: Traffic, allowed = allLanes(traffic.edge)) {
  const { lanes, block } = traffic
  if (block) allowed = allowed & ~(1 << block.lane) || allowed
  let best = -1
  for (let i = 0; i < lanes.length; i++) {
    if (!(allowed & (1 << i))) continue
    if (best < 0 || (lanes[i].at(-1)?.x ?? Infinity) > (lanes[best].at(-1)?.x ?? Infinity)) best = i
  }
  return best
}

function following(car: Car, leader: Car | undefined, limit: number) {
  return acceleration(
    car.speed,
    limit * car.factor,
    leader ? leader.x - car.x - size(leader.vehicle) : Infinity,
    leader?.speed ?? 0,
    car.gap,
    car.power,
  )
}

// Simplified MOBIL uses the incentive of the driver and the braking imposed
// on the new follower. A planned turn takes precedence over overtaking.
export function changeLane(
  t: Traffic,
  car: Car,
  index: number,
  time: number,
  exit?: Edge,
  graph?: Graph,
) {
  const { edge, lanes } = t
  const current = lanes[car.lane]
  const block = t.block
  if (block?.vehicle === car.id || car.committed !== undefined) return
  const avoid = block && block.lane === car.lane && block.x >= car.x && block.x - car.x < 150
  if (!avoid && (car.x < entryMargin || (car.lastLaneChange ?? -10) > time - 5)) return
  const remaining = edge.length - car.x
  const horizon = edge.limit * (12 + car.gap * 5)
  const choices = !exit
    ? allLanes(edge)
    : graph
      ? plannedSources(edge, car.path, 0, graph, horizon)
      : sources(edge.connections.get(exit.id)!)
  const required = !!choices && !(choices & (1 << car.lane))
  // A driver who could not detour may still accept a gap when stopped
  // before the line. Moving drivers must finish changing lanes earlier.
  if (
    !avoid &&
    remaining < Math.max(exitMargin, edge.setback) &&
    !(required && car.speed < 1.4 && remaining + 1e-6 >= stopLineDistance(edge, car))
  )
    return
  const target = required ? nearestLane(choices, car.lane) : undefined
  const leader = current[index - 1]
  if (!avoid && target === undefined && (!leader || leader.x - car.x > laneChoiceLookahead)) return
  const before = following(car, leader, edge.limit)
  const politeness = 0.1 + (0.35 * (car.gap - 0.9)) / 0.9
  let best = 0.2,
    to = car.lane,
    at = 0
  for (let side = -1; side <= 1; side += 2) {
    if (!avoid && target !== undefined && side !== Math.sign(target - car.lane)) continue
    if (!avoid && !required && !(choices & (1 << (car.lane + side)))) continue
    const lane = lanes[car.lane + side]
    if (!lane || (block && block.lane === car.lane + side && block.x >= car.x)) continue
    let low = 0,
      high = lane.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (lane[mid].x > car.x) low = mid + 1
      else high = mid
    }
    const ahead = lane[low - 1],
      rear = lane[low]
    if (
      (ahead && ahead.x - car.x < size(ahead.vehicle) + 2) ||
      (rear && car.x - rear.x < size(car.vehicle) + 2)
    )
      continue
    const after = following(car, ahead, edge.limit)
    if (after < -4) continue
    const braking = rear ? following(rear, car, edge.limit) : 0
    if (braking < -4) continue
    const gain =
      (avoid || target !== undefined ? 100 : 0) +
      after -
      before +
      (rear ? politeness * (braking - following(rear, ahead, edge.limit)) : 0)
    if (gain > best) {
      best = gain
      to = car.lane + side
      at = low
    }
  }
  if (to === car.lane) return
  current.splice(index, 1)
  lanes[to].splice(at, 0, car)
  car.previousLane = car.lane
  car.lane = to
  car.lastLaneChange = time
  return required || avoid ? 'required' : 'optional'
}

export function lateralPosition(car: Car, time: number) {
  if (car.lastLaneChange === undefined || car.previousLane === undefined) return car.lane
  const t = Math.min(1, Math.max(0, (time - car.lastLaneChange) / 2.5))
  return car.previousLane + (car.lane - car.previousLane) * t * t * (3 - 2 * t)
}
