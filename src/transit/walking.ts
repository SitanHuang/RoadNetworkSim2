import { at, length } from '../core/geometry.ts'
import { speed } from '../walk/network.ts'
import type { PassengerView, Rider, TransitFrame, TransitState } from './model.ts'
import type { TransitNetwork } from './network.ts'

export const parkingSeconds = 90

export function walkingPath(network: TransitNetwork, rider: Rider, index: number) {
  if (index === rider.leg && rider.footpath) return rider.footpath
  const { legs, source, destination, entry, exit, boundary } = rider
  if (boundary && index === (boundary.inbound ? 0 : legs.length)) {
    const stop = network.stops.get(boundary.stop)
    return stop && [stop]
  }
  if (index === legs.length) {
    if (rider.pickup) {
      const { stop, node } = rider.pickup
      const parking = network.parkingAccess.get(stop)
      if (!parking || network.nodes.get(stop) !== node) return
      return [network.stops.get(stop)!, ...parking.points.slice().reverse()]
    }
    const egress = network.walkRoutes(destination, exit).get(legs.at(-1)!.to)
    if (egress) return [...egress.points].reverse()
    return
  }
  const from = legs[index].from
  if (index > 0) {
    if (legs[index - 1].to === from) return [network.stops.get(from)!]
    return network.transfers.get(legs[index - 1].to)?.get(from)
  }
  if (!rider.parkingNode) return network.walkRoutes(source, entry).get(from)?.points
  const parking = network.parkingAccess.get(from)
  if (parking) return [...parking.points, network.stops.get(from)!]
}

// Resolve each connection when it starts. An edit may change a future
// transfer, but an active walk follows its original path through a save.
export function beginWalk(network: TransitNetwork, rider: Rider, time: number) {
  const path = walkingPath(network, rider, rider.leg)
  if (!path) return false
  rider.footpath = path.map(({ x, y }) => ({ x, y }))
  const seconds = length(path) / speed
  if (rider.leg === rider.legs.length) {
    rider.egress = seconds + (rider.pickup ? parkingSeconds : 0)
    rider.ready = time + rider.egress
  } else {
    const allowance = rider.leg ? 45 : rider.parkingNode ? parkingSeconds : 0
    rider.legs[rider.leg].walk = seconds + allowance
    rider.ready = time + seconds + allowance
  }
  return true
}

// Returning drivers collect the car after reaching the lot. On the way
// out, parking and platform changes precede the mapped walk.
export function walkEnd(rider: Rider) {
  return rider.pickup && rider.leg === rider.legs.length
    ? rider.ready - parkingSeconds
    : rider.ready
}

// Pack position and velocity together for smooth rendering between updates.
export function pedestrian(
  network: TransitNetwork,
  rider: Rider,
  now: number,
  output: number[],
  ids: number[],
) {
  const path = walkingPath(network, rider, rider.leg)
  if (!path) return
  const metres = length(path)
  const travelled = metres - (walkEnd(rider) - now) * speed
  if (travelled < -1e-6 || travelled >= metres) return
  const p = at(path, travelled),
    q = at(path, travelled + speed * 1.6)
  output.push(p.x, p.y, (q.x - p.x) / 1.6, (q.y - p.y) / 1.6)
  ids.push(rider.id)
}

// Integer-second transit updates can span three 0.4 second ticks, with
// another tick of interpolation before the next worker frame arrives.
export function walkerPoint(frame: TransitFrame, index: number, time: number) {
  const p = frame.walkers,
    i = 4 * index,
    t = Math.max(0, Math.min(1.6, time - frame.time))
  return { x: p[i] + p[i + 2] * t, y: p[i + 1] + p[i + 3] * t }
}

// Only the selected passenger needs a complete itinerary in the UI.
// Retain the record after arrival even as newer arrivals leave the sample.
export function passenger(state: TransitState, id: number, last?: Rider): PassengerView {
  const { now } = state
  const driver = state.driving[id]
  if (driver) return { id, rider: driver, phase: driver.pickup ? 'homebound' : 'driving' }
  const match = (r: Rider) => r.id === id
  for (const run of state.runs) {
    const rider = run.riders.find(match)
    if (rider) return { id, rider, phase: 'onboard', run: run.id }
  }
  for (const queue of Object.values(state.queues)) {
    const index = queue.findIndex(match)
    if (index < 0) continue
    const rider = queue[index],
      leg = rider.legs[rider.leg]
    if (rider.ready > now) {
      const parking = rider.parkingNode && now < rider.start + rider.drive + parkingSeconds
      return { id, rider, phase: rider.leg ? 'transfer' : parking ? 'parking' : 'access' }
    }
    let ahead = 0
    for (let i = 0; i < index; i++) {
      const other = queue[i].legs[queue[i].leg]
      if (other.line === leg.line && other.direction === leg.direction) ahead++
    }
    return { id, rider, phase: 'waiting', ahead }
  }
  const walking = state.walking.find(match)
  if (walking) {
    const collecting = walking.pickup && now >= walkEnd(walking)
    return { id, rider: walking, phase: collecting ? 'pickup' : 'egress' }
  }
  const completed = state.recent.find(match)
  const arrived =
    completed ||
    (last &&
      last.leg === last.legs.length &&
      last.ready <= now &&
      (last.pickup ? last.drive > 0 : last.footpath))
  return { id, rider: completed ?? last, phase: arrived ? 'arrived' : 'lost' }
}
