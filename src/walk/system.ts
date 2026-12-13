import type { Random, Trip } from '../core/demand.ts'
import type { JourneyLog } from '../core/district-trips.ts'
import { at, center, distance } from '../core/geometry.ts'
import type { City, Point } from '../core/model.ts'
import type { Walker, WalkFrame, WalkRoute, WalkState } from './model.ts'
import { speed } from './network.ts'
import type { WalkNetwork } from './network.ts'

// A logistic curve through the midpoints of the first two distance bands
// in England's 2024 National Travel Survey. See docs/walking.md.
export function share(metres: number) {
  return 1 / (1 + Math.exp((metres - 1957) / 795))
}

function initial(): WalkState {
  return {
    next: 1,
    time: 0,
    walkers: [],
    totals: { chosen: 0, completed: 0, elapsed: 0, distance: 0 },
  }
}

const limit = 4000

export class Walking {
  state = initial()
  private frameView?: WalkFrame
  private visible: Walker[] = []
  private city: City
  private network: WalkNetwork
  private centres = new Map<number, Point>()
  private routes = new Map<string, WalkRoute | undefined>()

  constructor(city: City, network: WalkNetwork) {
    this.city = city
    this.network = network
    this.indexZones()
  }

  private indexZones() {
    this.routes.clear()
    this.centres.clear()
    if (this.city.walk?.enabled)
      for (const z of this.city.zones) this.centres.set(z.id, center(z.polygon))
  }

  replace(city: City, network: WalkNetwork) {
    this.city = city
    this.network = network
    this.indexZones()
    this.frameView = undefined
  }

  restore(state?: WalkState) {
    this.state = state ?? initial()
    this.state.next ??= 1
    for (const walker of this.state.walkers) walker.id ??= this.state.next++
    this.frameView = undefined
  }

  get totals() {
    return this.frameView?.totals ?? this.state.totals
  }
  get walkers() {
    return this.frameView ? this.visible : this.state.walkers
  }
  get active() {
    return this.walkers.length
  }

  option(trip: Trip, rng?: Random) {
    const plan = this.city.walk
    if (!plan?.enabled || plan.share === 0) return
    const { source, destination, entry, exit } = trip
    const a = (entry && this.network.doorway(entry)) ?? this.centres.get(source)
    const b = (exit && this.network.doorway(exit)) ?? this.centres.get(destination)
    if (!a || !b) return
    const gap = distance(a, b)
    if (gap > limit) return
    const multiplier = plan.share ?? 1
    // In the sequential model a straight-line lower bound can rule out a walk
    // before a path search. Joint choice needs the path for all feasible walks.
    const draw =
      rng && trip.commute?.mode !== 'walk' ? (trip.trial?.passenger?.walkDraw ?? rng.draw()) : 0
    if (draw >= share(gap) * multiplier) return
    const key = a.x + ',' + a.y + '/' + b.x + ',' + b.y
    if (!this.routes.has(key)) {
      if (this.routes.size >= 16384) this.routes.clear()
      const path = this.network.route(a, b, limit)
      this.routes.set(key, path && this.network.sidewalk(path))
    }
    const route = this.routes.get(key)
    if (route && draw < share(route.metres) * multiplier) return route
  }

  onResident?: (resident: number, walker: number) => void

  start(trip: Trip, route: WalkRoute) {
    const { source, destination, start, purpose } = trip
    const trial = trip.trial?.passenger
    trial?.choose('walk')
    this.state.totals.chosen++
    if (trip.resident) this.onResident?.(trip.resident, this.state.next)
    this.state.walkers.push({
      ...(trip.resident && { resident: trip.resident }),
      id: this.state.next++,
      ...route,
      ...(trial && { finishTrial: trial.finish }),
      ...(trip.fixture && { fixture: trip.fixture }),
      source,
      destination,
      start,
      purpose,
    })
  }

  assign(trips: Trip[], rng: Random, matchedOnly = false) {
    if (!this.city.walk?.enabled || !this.centres.size || !trips.length) return trips
    const remaining: Trip[] = []
    for (const trip of trips) {
      const { source, destination } = trip
      if (
        (matchedOnly && !trip.commute) ||
        !this.centres.has(source) ||
        !this.centres.has(destination) ||
        (trip.commute && trip.commute.mode !== 'walk') ||
        (trip.trial && !trip.trial.passenger) ||
        trip.busRun ||
        trip.parkRide ||
        (trip.vehicle && trip.vehicle !== 'car')
      ) {
        remaining.push(trip)
        continue
      }
      const route = this.option(trip, rng)
      if (route) this.start(trip, route)
      else remaining.push(trip)
    }
    return remaining
  }

  step(time: number, trips?: JourneyLog) {
    this.frameView = undefined
    this.state.time = time
    const { totals, walkers } = this.state
    let n = 0
    for (const w of walkers) {
      if (w.start + w.seconds > time) walkers[n++] = w
      else {
        w.finishTrial?.(w.start + w.seconds)
        totals.completed++
        trips?.record(w, 'walk')
        totals.elapsed += w.seconds
        totals.distance += w.metres
      }
    }
    walkers.length = n
  }

  positions(time: number) {
    if (time === this.frameView?.time) return this.frameView.positions
    const positions = new Float32Array(2 * this.active)
    let i = 0
    for (const w of this.walkers) {
      const p = at(w.points, (time - w.start) * speed)
      positions[i++] = p.x
      positions[i++] = p.y
    }
    return positions
  }

  frame(since = 0): WalkFrame {
    const ids = Uint32Array.from(this.walkers, (w) => w.id)
    const added = this.walkers.filter((w) => w.id >= since)
    return {
      ids,
      added,
      time: this.state.time,
      totals: { ...this.totals },
      positions: this.positions(this.state.time),
    }
  }

  display(frame: WalkFrame) {
    const routes = new Map(this.visible.map((w) => [w.id, w]))
    for (const w of frame.added) routes.set(w.id, w)
    this.visible = Array.from(frame.ids, (id) => routes.get(id)!)
    this.frameView = frame
  }
}
