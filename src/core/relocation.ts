import { at, project } from './geometry.ts'
import type { Driveway } from './frontage.ts'
import type { Graph } from './routes.ts'
import type { Traffic, Car } from './driving.ts'
import { bits } from './vehicles.ts'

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
    const point = at(old.road.points, old.id > 0 ? location.x : old.length - location.x)
    let best = 1,
      found
    for (const candidate of graph.edges.values()) {
      if (Math.sign(candidate.id) !== Math.sign(old.id)) continue
      const snap = project(candidate.road.points, point)
      if (snap.distance < best) {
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
    car.x = where!.x
    // Keep a driver's planned route if every remaining movement is legal.
    // A local edit should only trigger searches for the affected drivers.
    let valid = car.path[0] === t.edge.id
    const old = previous.get(car.path[0])!.edge
    if (!valid || old.from.id !== t.edge.from.id || old.to.id !== t.edge.to.id) car.sectionLoss = 0
    let last = t.edge
    for (let i = 1; valid && i < car.path.length; i++) {
      const next = graph.edges.get(car.path[i])
      if (!next || next.forbidden & bits[car.vehicle ?? 'car'] || !last.next.includes(next))
        valid = false
      else last = next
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
      !valid ||
      (car.committed !== undefined &&
        car.committed >= (traffic.get(car.path[1])?.lanes.length ?? 0))
    )
      delete car.committed
    car.lane = Math.min(car.lane, t.lanes.length - 1)
    t.lanes[car.lane].push(car)
    return true
  }
  return { relocate, restoreCar }
}
