import type { Car, Traffic } from '../core/driving.ts'
import type { RoadSamples } from '../core/road-samples.ts'
import { green, type Edge, type Graph } from '../core/routes.ts'
import { size } from '../core/vehicles.ts'
import { detectionLength } from './actuated.ts'

type Approach = { link: Traffic; waiting?: Set<number> }
type Group = { edge: Edge; active: boolean; arms: Approach[] }
type Snapshot = [number, number[]][]

// Follow the stopped platoon at each stop line. A gap longer than the
// detection zone separates it from a queue farther up the same lane.
function waitingAtRed({ lanes, edge }: Traffic) {
  let ids: Set<number> | undefined
  for (const lane of lanes) {
    let rear = edge.length - edge.setback
    for (const car of lane) {
      if (car.committed !== undefined) continue
      if (car.speed >= 1.4 || car.path.length === 1 || rear - car.x > detectionLength) break
      ids ??= new Set()
      ids.add(car.id)
      rear = car.x - size(car.vehicle)
    }
  }
  return ids
}

function remaining(link: Traffic, waiting: Set<number>) {
  let count = 0
  for (const lane of link.lanes)
    for (const car of lane) if (car.committed === undefined && waiting.has(car.id)) count++
  return count
}

function samePlan(a: Edge, b: Edge | undefined) {
  return (
    b &&
    b.control === 'signal' &&
    a.from.id === b.from.id &&
    a.to.id === b.to.id &&
    a.primary === b.primary &&
    a.greenDelay === b.greenDelay &&
    a.to.cycle === b.to.cycle &&
    a.to.offset === b.to.offset &&
    a.to.split === b.to.split &&
    a.to.actuated?.main === b.to.actuated?.main &&
    a.to.actuated?.cross === b.to.actuated?.cross
  )
}

export class SignalQueues {
  private approaches = new Map<number, Approach>()
  private groups: Group[] = []

  // Ignore a green already in progress on load or after a network edit
  // unless the IDs observed at its start were saved.
  reset(traffic: Map<number, Traffic>, time: number, saved?: Snapshot) {
    this.approaches.clear()
    const groups = new Map<string, Group>()
    const open = new Map(saved)
    for (const link of traffic.values()) {
      const { edge } = link
      if (edge.control !== 'signal') continue
      const ids = open.get(edge.id)
      const arm = { link, waiting: ids && new Set(ids) }
      this.approaches.set(edge.id, arm)

      // Fixed plans with the same timing change together. Detectors
      // can hold green independently at each junction.
      const { id, cycle, offset, split, actuated } = edge.to
      const key = actuated
        ? id + '/' + edge.primary
        : [cycle, offset, split, edge.primary, edge.greenDelay].join('/')
      const group = groups.get(key)
      if (group) group.arms.push(arm)
      else groups.set(key, { edge, active: green(edge, time), arms: [arm] })
    }
    this.groups = [...groups.values()]
  }

  update(time: number, samples: RoadSamples) {
    for (const group of this.groups) {
      const active = green(group.edge, time)
      if (active === group.active) continue
      group.active = active
      for (const approach of group.arms) {
        const { link, waiting } = approach
        if (active) approach.waiting = waitingAtRed(link)
        else if (waiting) {
          samples.greenEnd(link.edge.id, waiting.size, remaining(link, waiting))
          approach.waiting = undefined
        }
      }
    }
  }

  // A timeout or a route invalidated by an edit can remove a waiting
  // vehicle without a crossing. Omit the incomplete observation.
  lost(car: Car) {
    if (car.committed !== undefined) return
    const approach = this.approaches.get(car.path[0])
    if (approach?.waiting?.has(car.id)) approach.waiting = undefined
  }

  save(next?: Graph) {
    const rows: Snapshot = []
    for (const { link, waiting } of this.approaches.values())
      if (waiting && (!next || samePlan(link.edge, next.edges.get(link.edge.id))))
        rows.push([link.edge.id, [...waiting]])
    return rows
  }
}
