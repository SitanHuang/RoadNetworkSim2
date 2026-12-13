import { roadLevel } from './model.ts'
import { allLanes } from '../junctions/connections.ts'
import { hasLaneChangeSpace, plannedSources } from '../junctions/lane-plan.ts'
import { at, distance, project } from './geometry.ts'
import type { Driveway } from './frontage.ts'
import type { Graph } from './routes.ts'
import type { Traffic, Car } from './driving.ts'
import { insertionGap, obstructed } from './driveway-gaps.ts'
import { bits, size } from './vehicles.ts'

// Match positions on the old alignment to the edited network. A segment
// with the same endpoints keeps its relative position. After a split the
// closest projection within one metre determines the successor.
export function relocation(
  previous: Map<number, Traffic>,
  graph: Graph,
  traffic: Map<number, Traffic>,
) {
  const relocate = (location: Driveway) => {
    const old = previous.get(location.edge)?.edge
    if (!old) return
    const current = graph.edges.get(old.id)
    if (current && old.from.id === current.from.id && old.to.id === current.to.id)
      return { edge: current.id, x: (location.x * current.length) / old.length }
    const along = old.id > 0 ? location.x : old.length - location.x
    const point = at(old.road.points, along)
    let best = 1,
      found
    for (const candidate of graph.edges.values()) {
      if (
        roadLevel(candidate.road) !== roadLevel(old.road) ||
        Math.sign(candidate.id) !== Math.sign(old.id)
      )
        continue
      const snap = project(candidate.road.points, point)
      if (snap.distance < best) {
        // Several roads can meet at this point. Check a second point
        // inside the common span before accepting a shared endpoint.
        const step = Math.min(along, snap.along) >= 1 ? -1 : 1
        if (snap.distance < 1e-6) {
          if (step > 0 && Math.min(old.length - along, candidate.length - snap.along) < 1) continue
          const next = at(old.road.points, along + step)
          if (distance(next, at(candidate.road.points, snap.along + step)) > 1e-6) continue
        }
        best = snap.distance
        found = { edge: candidate.id, x: old.id > 0 ? snap.along : candidate.length - snap.along }
      }
    }
    return found
  }
  function restoreCar(car: Car) {
    const where = relocate({ edge: car.path[0], x: car.x })
    const t = where && traffic.get(where.edge)
    if (car.exit) {
      car.exit = relocate(car.exit)
      if (car.exit) car.target = graph.edges.get(car.exit.edge)!.to.id
    }
    if (!t || !graph.nodes.has(car.target)) {
      return false
    }
    const crossing = car.committed === undefined ? undefined : relocate({ edge: car.path[1], x: 1 })
    car.x = where!.x
    // Keep a driver's planned route if every remaining movement is legal.
    // A local edit should only trigger searches for the affected drivers.
    let valid = car.path[0] === t.edge.id
    const old = previous.get(car.path[0])!.edge
    if (!valid || old.from.id !== t.edge.from.id || old.to.id !== t.edge.to.id) car.sectionLoss = 0
    let last = t.edge
    let reachable = allLanes(last)
    for (let i = 1; valid && i < car.path.length; i++) {
      const next = graph.edges.get(car.path[i])
      if (!next || next.forbidden & bits[car.vehicle ?? 'car'] || !last.next.includes(next))
        valid = false
      else {
        const rows = last.connections.get(next.id)!
        let connected = 0
        for (let lane = 0; lane < rows.length; lane++)
          if (reachable & (1 << lane)) connected |= rows[lane]
        valid = connected !== 0
        reachable = hasLaneChangeSpace(next) ? allLanes(next) : connected
        last = next
      }
    }
    if (!valid || last.to.id !== car.target || (car.exit && car.exit.edge !== last.id)) {
      const atExit = car.exit && car.exit.edge === t.edge.id && car.exit.x >= car.x
      const remaining = atExit
        ? []
        : graph.route(
            t.edge.to.id,
            car.target,
            car.profile,
            t.edge.id,
            car.exit?.edge,
            car.vehicle,
            car.driver?.perception,
          )
      if (!remaining) {
        return false
      }
      car.path = [t.edge.id, ...remaining]
    }
    if (
      car.committed !== undefined &&
      (old.to.id !== t.edge.to.id ||
        crossing?.edge !== car.path[1] ||
        car.committed >= (traffic.get(car.path[1])?.lanes.length ?? 0))
    )
      delete car.committed
    if (
      car.committed === undefined &&
      !hasLaneChangeSpace(t.edge) &&
      !(plannedSources(t.edge, car.path, 0, graph) & (1 << car.lane))
    ) {
      const path = graph.route(
        t.edge.to.id,
        car.target,
        car.profile,
        t.edge.id,
        car.exit?.edge,
        car.vehicle,
        car.driver?.perception,
        car.lane,
      )
      if (path) car.path = [t.edge.id, ...path]
      else {
        delete car.previousLane
        delete car.lastLaneChange
        return 'displaced' as const
      }
    }
    if (car.lane >= t.lanes.length) {
      delete car.previousLane
      delete car.lastLaneChange
      return 'displaced' as const
    }
    t.lanes[car.lane].push(car)
    return true
  }
  return { relocate, restoreCar }
}

// A removed lane may already be occupied. Keep the original lane index
// until a gap opens, so undo can restore a waiting driver to that lane.
export function rejoin(link: Traffic, car: Car, graph: Graph) {
  const allowed = hasLaneChangeSpace(link.edge)
    ? allLanes(link.edge)
    : plannedSources(link.edge, car.path, 0, graph)
  const length = size(car.vehicle)
  for (let index = link.lanes.length - 1; index >= 0; index--) {
    if (!(allowed & (1 << index)) || obstructed(link, index, car.x, length)) continue
    const queue = link.lanes[index]
    const { slot, ahead, behind } = insertionGap(queue, car.x, length)
    if (ahead || behind) continue
    car.lane = index
    queue.splice(slot, 0, car)
    return true
  }
  return false
}
