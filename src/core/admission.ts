import type { TrafficState } from '../junctions/priority.ts'
import type { Random, Trip } from './demand.ts'
import { chooseLane } from './driving.ts'
import type { Car } from './driving.ts'
import { bits, size, vehicleFor } from './vehicles.ts'

interface AdmissionState extends TrafficState {
  readonly rng: Random
  readonly next: number
}

type EntryPlan = { path: number[]; curb: boolean; reconsider: number }

const maxEntryWait = 15 * 60

function assignDriver(trip: Trip, rng: Random) {
  const draw = rng.draw()
  return {
    profile: trip.trial?.profile ?? (draw < 0.25 ? 1 : draw < 0.5 ? 2 : 0),
    style: trip.trial?.style ?? rng.draw(),
    perception: trip.busRun
      ? 0
      : 1 + (trip.trial ? trip.trial.id % 32 : Math.floor(rng.draw() * 32)),
  }
}

// Front positions decrease along the queue. A vehicle entering mid-block
// needs room ahead and enough time for the approaching driver to brake.
function insertionSlot(queue: Car[], front: number, length: number) {
  let slot = queue.length
  while (slot && queue[slot - 1].x < front) slot--
  const leader = queue[slot - 1]
  const follower = queue[slot]
  if (leader && leader.x - front < size(leader.vehicle) + 4) return
  if (follower && front - follower.x < length + 3 + follower.speed * 1.5) return
  return slot
}

export class Admission {
  private plans = new Map<Trip, EntryPlan>()

  invalidate(edge?: number) {
    if (edge === undefined) this.plans.clear()
    else
      for (const [trip, plan] of this.plans) if (plan.path.includes(edge)) this.plans.delete(trip)
  }

  snapshot(queue: Trip[]) {
    return queue.map((trip) => this.plans.get(trip) ?? null)
  }

  restore(queue: Trip[], plans?: (EntryPlan | null)[]) {
    this.plans.clear()
    plans?.forEach((plan, i) => {
      if (plan) this.plans.set(queue[i], plan)
    })
  }

  // Waiting for an entry gap takes many admission cycles. Stagger route
  // reviews by driver style and keep the original choice of street access.
  private entryPlan({ graph, time }: TrafficState, trip: Trip): EntryPlan | undefined {
    const { origin, target } = trip
    const vehicle = trip.vehicle!
    const { profile, perception, style } = trip.driver!
    const { entry, exit } = trip
    let curb = true
    const first = entry && graph.edges.get(entry.edge)
    const last = exit && graph.edges.get(exit.edge)
    let path: number[] | undefined
    if (first && !last && !(first.forbidden & bits[vehicle]) && graph.nodes.has(target)) {
      const tail = graph.route(first.to.id, target, profile, first.id, 0, vehicle, perception)
      if (tail) path = [first.id, ...tail]
    } else if (last && !first && !(last.forbidden & bits[vehicle]) && graph.nodes.has(origin)) {
      path = graph.route(origin, last.to.id, profile, 0, last.id, vehicle, perception)
    } else if (
      first &&
      last &&
      entry &&
      exit &&
      !(first.forbidden & bits[vehicle]) &&
      !(last.forbidden & bits[vehicle])
    ) {
      if (first === last && entry.x + 6 < exit.x) path = [first.id]
      else {
        const rest = graph.route(
          first.to.id,
          last.to.id,
          profile,
          first.id,
          last.id,
          vehicle,
          perception,
        )
        if (rest) path = [first.id, ...rest]
      }
    }
    // A cul-de-sac or a turn ban can make a particular driveway inaccessible.
    // Allow a walk to another entrance before counting an unserved trip.
    if (!path) {
      curb = false
      if (graph.nodes.has(origin) && graph.nodes.has(target))
        path = graph.route(origin, target, profile, 0, 0, vehicle, perception)
    }
    if (path?.length) return { path, curb, reconsider: time + 30 + 60 * style }
  }

  attempt(state: AdmissionState, trip: Trip): Car | 'waiting' | 'entry' | 'access' | 'route' {
    const { graph, time, rng, traffic } = state
    const { target, start } = trip
    const vehicle = (trip.vehicle ??= vehicleFor(trip.purpose, rng.draw()))
    const heavy = vehicle === 'truck' || vehicle === 'bus'
    const { profile, style } = (trip.driver ??= assignDriver(trip, rng))
    const waiting = this.plans.get(trip)
    const plan = waiting && waiting.reconsider > time ? waiting : this.entryPlan(state, trip)
    if (!plan || time - start > maxEntryWait) {
      this.plans.delete(trip)
      const missing = (!trip.entry && trip.origin < 0) || (!trip.exit && trip.target < 0)
      return plan ? 'entry' : missing ? 'access' : 'route'
    }
    const { path, curb } = plan
    const entry = curb ? trip.entry : undefined,
      exit = curb ? trip.exit : undefined
    const link = traffic.get(path[0])!
    const lane = chooseLane(link, graph.edges.get(path[1]))
    const x = entry?.x ?? 0,
      line = link.lanes[lane]
    const slot = insertionSlot(line, x, size(vehicle))
    if (slot === undefined) {
      this.plans.set(trip, plan)
      return 'waiting'
    }
    this.plans.delete(trip)
    const car: Car = {
      ...trip,
      entry,
      exit,
      target: exit ? graph.edges.get(exit.edge)!.to.id : target,
      path: [...path],
      lane,
      id: trip.trial?.id ?? state.next,
      speed: 0,
      x,
      standstill: 0,
      distance: 0,
      delay: time - start,
      profile,
      gap: heavy ? 1.95 - style * 0.45 : 1.8 - style * 0.9,
      power: heavy ? 0.8 + 0.3 * style : 1.1 + style,
      factor: heavy ? 0.86 + style * 0.12 : 0.88 + style * 0.23,
      changed: 0,
      lastCheck: time,
    }
    line.splice(slot, 0, car)
    return car
  }
}
