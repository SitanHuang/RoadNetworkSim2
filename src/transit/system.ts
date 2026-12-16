import { chooseLocal, destinationCost, type LocalTravel } from '../mobility/choice.ts'
import { parkedUntil } from '../mobility/model.ts'
import { DrivewayForecast } from '../core/driveway-forecast.ts'
import { releaseMinutes } from '../events/profile.ts'
import { expireBoardings } from './boarding.ts'
import { expireActivity } from './activity.ts'
import type { City, Zone } from '../core/model.ts'
import { completeMarket } from '../region/history.ts'
import { chooseConnection } from '../region/assignment.ts'
import type { Demand, Trip, Random } from '../core/demand.ts'
import type { JourneyLog } from '../core/district-trips.ts'
import type { Graph } from '../core/routes.ts'
import { counts, initialState, loseRider, serviceSample } from './model.ts'
import type { TransitState, TransitFrame, Rider, Journey } from './model.ts'
import { TransitNetwork } from './network.ts'
import { ServiceOperations } from './operations.ts'
import { reconcile, type Relocate } from './reconcile.ts'
import { transitFrame } from './frame.ts'
import { beginSurvey, minuteSurvey, observeChoice } from './survey.ts'
import { planJourney, modeChoice } from './planner.ts'
import { passenger } from './walking.ts'

// Keep the chosen mode through the final walk, even if an earlier service
// has since been removed. Older saves only identify the lines.
export function riderMode(
  rider: Rider,
  network: TransitNetwork,
): NonNullable<Rider['districtMode']> {
  if (rider.districtMode) return rider.districtMode
  if (rider.parkingNode || rider.pickup) return 'mixed'
  const mode = network.lines.get(rider.legs[0].line)?.mode
  if (!mode || rider.legs.some((leg) => network.lines.get(leg.line)?.mode !== mode)) return 'mixed'
  return mode === 'bus' ? 'scheduledBus' : mode
}

export class TransitSystem {
  state = initialState()
  network: TransitNetwork
  private occupied: Record<number, number> = {}
  private preview?: TransitFrame
  private cached?: TransitFrame
  private city: City
  private hour = -1
  private unobserved: number[] = []
  private operations!: ServiceOperations

  constructor(city: City, graph: Graph) {
    this.city = city
    this.network = new TransitNetwork(city, graph)
    this.restore()
  }

  get lineCounts() {
    return this.preview?.counts ?? this.state.counts
  }

  restore(state?: TransitState) {
    this.state = state ?? initialState()
    this.state.activity ??= {}
    this.unobserved = [...this.network.lines.keys()].filter((id) => !this.state.activity[id])
    if (this.network.lines.size) this.state.survey ??= beginSurvey(this.state.now)
    this.operations = new ServiceOperations(this.state, this.network)
    this.preview = this.cached = undefined
    this.occupied = {}
    for (const [stop, times] of Object.entries(this.state.parked))
      this.occupied[+stop] = times.length
    for (const rider of Object.values(this.state.driving)) if (!rider.pickup) this.reserve(rider, 1)
    for (const line of this.network.lines.values()) this.state.counts[line.id] ??= counts()
  }

  replace(city: City, graph: Graph, relocate?: Relocate) {
    delete this.state.survey
    this.rebuild(city, graph, relocate)
  }

  private rebuild(city: City, graph: Graph, relocate?: Relocate) {
    const previous = this.network,
      next = new TransitNetwork(city, graph, city === this.city ? previous.foot : undefined)
    this.city = city
    this.network = next
    reconcile(this.state, previous, next, relocate)
    this.restore(this.state)
  }

  private reserve(rider: Rider, amount: number) {
    const stop = rider.legs[0].from
    this.occupied[stop] = (this.occupied[stop] ?? 0) + amount
  }

  destinationCost(local: LocalTravel, trip: Trip, home: Zone, site: Zone) {
    this.network.refresh(trip.start)
    return destinationCost(local, this.network, this.state, this.occupied, trip, home, site)
  }

  assign(
    trips: Trip[],
    rng: Random,
    pending?: readonly Trip[],
    demand?: Demand,
    local?: LocalTravel,
  ) {
    if (
      !trips.length ||
      (!local && !this.network.patterns.size && !trips.some((t) => t.commute || t.market))
    )
      return trips
    const { state, network } = this
    this.cached = undefined
    const road: Trip[] = []
    const examined = new Set<number>()
    const waits = pending?.length ? new DrivewayForecast(pending) : undefined
    function recordProposal(
      time: number,
      proposal: Journey | undefined,
      driving: number,
      chosen: boolean,
      entryDelay?: number,
      inbound?: boolean,
    ) {
      const survey = (state.survey ??= beginSurvey(time))
      if (!survey.requests) survey.start = time
      for (const record of [survey, minuteSurvey(state, time)])
        observeChoice(record, examined, proposal, driving, chosen, entryDelay, inbound)
    }

    for (let trip of trips) {
      if (
        (trip.vehicle && trip.vehicle !== 'car' && trip.vehicle !== 'taxi') ||
        trip.busRun ||
        trip.parkRide
      ) {
        road.push(trip)
        continue
      }
      const { commute } = trip
      if (commute?.mode === 'car' || commute?.mode === 'taxi') {
        road.push({ ...trip, vehicle: commute.mode })
        continue
      }
      const trial = trip.trial?.passenger
      const preferences = trial?.preferences ?? rng
      if (
        local &&
        !commute &&
        !trip.vehicle &&
        !trip.market &&
        trip.source > 0 &&
        trip.destination > 0
      ) {
        network.refresh(trip.start)
        examined.clear()
        const decision = chooseLocal(
          local,
          network,
          state,
          this.occupied,
          trip,
          preferences,
          examined,
          waits,
        )
        if (decision) {
          if (decision.road) road.push(decision.road)
          if (network.patterns.size && !decision.service) {
            recordProposal(
              trip.start,
              decision.proposal,
              decision.drive?.driving ?? Infinity,
              !!decision.chosen,
              decision.drive?.entryDelay,
            )
          }
          if (decision.chosen) this.beginJourney(trip, decision.chosen, road)
          continue
        }
      }
      const fallback: Trip = commute ? { ...trip, vehicle: 'taxi' } : trip
      if (!network.patterns.size && !trip.market) {
        road.push(fallback)
        continue
      }
      network.refresh(trip.start)
      examined.clear()
      const regional =
        trip.market && demand
          ? chooseConnection(
              demand.external.region,
              network,
              state,
              this.occupied,
              trip,
              preferences,
              examined,
              waits,
            )
          : undefined
      if (trip.market && !regional) {
        trial?.choose('unavailable')
        trial?.finish()
        continue
      }
      if (regional) trip = regional.trip
      const itinerary = regional
        ? regional.journey
        : planJourney(network, state, this.occupied, trip, preferences, examined, waits)
      const choice =
        itinerary && !commute && !regional ? modeChoice(network, trip, itinerary, waits) : undefined
      const chosen =
        regional || commute
          ? !!itinerary
          : choice !== undefined && preferences.draw() < choice.probability
      recordProposal(
        trip.start,
        regional?.proposal ?? itinerary,
        regional?.drive ?? choice?.driving ?? Infinity,
        chosen,
        choice?.entryDelay,
        regional?.inboundBoundary ?? trip.boundary?.inbound,
      )
      if (!itinerary || !chosen) {
        road.push(regional?.trip ?? fallback)
        continue
      }
      this.beginJourney(trip, itinerary, road)
    }
    return road
  }

  onResident?: (rider: Rider) => void

  private beginJourney(trip: Trip, itinerary: Journey, road: Trip[]) {
    const { state, network } = this
    const trial = trip.trial?.passenger
    const { source, destination, purpose, start } = trip
    const r: Rider = {
      ...itinerary,
      id: state.next++,
      leg: 0,
      source,
      destination,
      purpose,
      start,
      ready: start,
      wait: 0,
      drive: 0,
    }
    if (trip.boundary) r.boundary = trip.boundary
    if (trip.market) {
      r.market = trip.market
      r.marketLink = trip.marketLink
    }
    if (trip.fixture) r.fixture = trip.fixture
    r.districtMode = riderMode(r, network)
    if (trip.resident) {
      r.resident = trip.resident
      this.onResident?.(r)
    }
    if (trial) {
      trial.choose(r.parkingNode ? 'parkRide' : r.districtMode)
      r.finishTrial = trial.finish
    }
    if (trip.entry) r.entry = trip.entry
    if (trip.exit) r.exit = trip.exit
    state.totals.chosen++
    if (r.parkingNode || r.pickup) state.totals.drive++
    if (r.parkingNode) {
      state.driving[r.id] = r
      this.reserve(r, 1)
      road.push({
        ...trip,
        vehicle: 'car',
        parkRide: r.id,
        target: r.parkingNode,
        exit: undefined,
      })
    } else this.operations.approach(r, start)
  }

  // A bus can enter its next stop only after the corresponding road agent arrives.
  finish(trip: Trip, time: number, success: boolean, trips?: JourneyLog) {
    if (!trip.busRun && !trip.parkRide) {
      if (trip.trial || (trip.vehicle !== 'car' && trip.vehicle !== 'taxi')) return
      if (success) {
        if (trip.market) {
          completeMarket(this.state, trip, time)
          this.cached = undefined
        }
        this.state.totals.roadCompleted++
        this.state.totals.roadElapsed += time - trip.start
      } else this.state.totals.roadLost++
      return
    }
    this.cached = undefined
    const { state } = this
    if (trip.parkRide) {
      const rider = state.driving[trip.parkRide]
      if (!rider) return
      delete state.driving[trip.parkRide]
      if (rider.pickup) {
        if (!success) {
          loseRider(state, rider)
          return
        }
        rider.drive = time - rider.ready
        rider.ready = time
        rider.exit = trip.exit
        this.complete(rider, trips)
        return
      }
      const stop = rider.legs[0].from
      if (
        success &&
        this.network.parkingAccess.has(stop) &&
        this.network.nodes.get(stop) === rider.parkingNode
      ) {
        rider.drive = time - rider.start
        const parking = (state.parked[stop] ??= [])
        rider.parkedUntil =
          rider.purpose === 'Work' && rider.source > 0 && rider.destination > 0
            ? (Math.floor(time / 86400) + 1) * 86400
            : parkedUntil(rider, time)
        // Leave time to return by transit even for spectators who park
        // early and stay until the last group leaves the stadium.
        if (rider.fixture)
          rider.parkedUntil = Math.max(
            rider.parkedUntil,
            rider.fixture.whistle + releaseMinutes(3) * 60 + 7200,
          )
        parking.push(rider.parkedUntil)
        this.operations.approach(rider, time)
      } else {
        this.reserve(rider, -1)
        loseRider(state, rider)
      }
    } else {
      const index = state.runs.findIndex((run) => run.id === trip.busRun)
      if (index === -1) return
      const run = state.runs[index]
      if (!success) for (const rider of run.riders) loseRider(state, rider)
      if (!success || !this.operations.arrive(run, time)) state.runs.splice(index, 1)
    }
  }

  private cleanup(time: number) {
    if (this.state.boardings) expireBoardings(this.state.boardings, time)
    expireActivity(this.state, time)
    const { queues, parked } = this.state
    for (const [stop, queue] of Object.entries(queues)) {
      queues[+stop] = queue.filter((r) => {
        const line = this.network.lines.get(r.legs[r.leg].line)!
        if (time - r.ready <= Math.max(1800, 3 * line.headway)) return true
        loseRider(this.state, r)
        return false
      })
    }
    for (const [stop, times] of Object.entries(parked)) {
      const active = times.filter((end) => end > time)
      this.occupied[+stop] -= times.length - active.length
      parked[+stop] = active
    }
  }

  step(time: number, pending: Trip[], trips?: JourneyLog) {
    if (!this.network.lines.size && !this.state.walking.length && !this.network.lots.length) {
      if (this.state.markets) {
        if (Math.floor(this.state.now / 3600) !== Math.floor(time / 3600)) this.cached = undefined
        this.state.now = time
      }
      return
    }
    const { state } = this
    const hour = Math.floor(time / 3600)
    if (this.hour !== hour) {
      if (this.city.transit?.lines.some((l) => l.mode === 'bus'))
        this.rebuild(this.city, this.network.graph)
      this.hour = hour
    }
    if (Math.floor(state.now) !== Math.floor(time)) this.cached = undefined
    if (Math.floor(state.now / 60) !== Math.floor(time / 60)) this.cleanup(time)
    state.now = time
    if (this.network.lines.size) minuteSurvey(state, time)
    if (this.network.lines.size) state.boardings ??= { since: time, total: 0, batches: [] }
    if (this.unobserved.length) {
      for (const id of this.unobserved) state.activity[id] = { since: time, samples: [] }
      this.unobserved = []
      this.cached = undefined
    }
    const start = Math.floor(time / 300) * 300
    if (state.history.at(-1)?.time !== start) {
      const sample = serviceSample(start)
      for (const queue of Object.values(state.queues))
        for (const rider of queue) {
          if (rider.ready > time) break
          sample.waiting++
          const line = this.network.lines.get(rider.legs[rider.leg].line)!
          sample.byMode[line.mode].waiting++
        }
      state.history.push(sample)
      if (state.history.length > 36) state.history.shift()
      this.cached = undefined
    }
    if (this.operations.step(time, pending)) this.cached = undefined
    for (let i = state.walking.length - 1; i >= 0; i--) {
      const rider = state.walking[i]
      if (rider.ready > time) continue
      state.walking.splice(i, 1)
      if (rider.pickup) this.pickUp(rider, pending, time)
      else this.complete(rider, trips)
    }
  }

  private pickUp(rider: Rider, pending: Trip[], time: number) {
    const { stop, node, target, until } = rider.pickup!
    const spaces = this.state.parked[stop]
    const index = spaces?.indexOf(until) ?? -1
    this.cached = undefined
    if (
      index < 0 ||
      time >= until ||
      this.network.nodes.get(stop) !== node ||
      !this.network.parkingAccess.has(stop)
    ) {
      loseRider(this.state, rider)
      return
    }
    spaces.splice(index, 1)
    this.occupied[stop]--
    this.state.driving[rider.id] = rider
    const { id, source, destination, purpose, exit } = rider
    pending.push({
      parkRide: id,
      ...(rider.fixture && { fixture: rider.fixture }),
      vehicle: 'car',
      source,
      destination,
      purpose,
      exit,
      start: time,
      origin: node,
      target,
    })
  }

  private complete(rider: Rider, trips?: JourneyLog) {
    const { state } = this
    rider.finishTrial?.(rider.ready)
    completeMarket(state, rider, state.now)
    state.totals.completed++
    const parking = rider.parkedUntil
      ? { stop: rider.legs[0].from, until: rider.parkedUntil }
      : undefined
    trips?.record(rider, riderMode(rider, this.network), parking)
    state.totals.elapsed += rider.ready - rider.start
    state.totals.platformTime += rider.wait
    state.totals.drivingTime += rider.drive
    state.totals.walkingTime += rider.egress + rider.legs.reduce((sum, l) => sum + l.walk, 0)
    state.recent.unshift(rider)
    if (state.recent.length > 5) state.recent.pop()
    this.cached = undefined
  }

  display(frame: TransitFrame) {
    this.preview = frame
  }

  watching?: number
  private lastPassenger?: Rider

  private comparisons = new Map<number, Rider | undefined>()

  watch(id?: number, comparisons: number[] = []) {
    if (
      id === this.watching &&
      comparisons.length === this.comparisons.size &&
      comparisons.every((key) => this.comparisons.has(key))
    )
      return
    const previous = (key: number) =>
      key === this.watching ? this.lastPassenger : this.comparisons.get(key)
    const last = id === undefined ? undefined : previous(id)
    this.comparisons = new Map(comparisons.map((key) => [key, previous(key)]))
    this.watching = id
    this.lastPassenger = last
    this.cached = undefined
  }

  frame(): TransitFrame {
    if (this.preview) return this.preview
    if (this.cached) return this.cached
    const watched = this.watching
      ? passenger(this.state, this.watching, this.lastPassenger)
      : undefined
    this.lastPassenger = watched?.rider
    this.cached = transitFrame(this.network, this.state, this.occupied, watched)
    if (this.comparisons.size) {
      this.cached.comparisons = Array.from(this.comparisons, ([id, last]) => {
        const current = watched?.id === id ? watched : passenger(this.state, id, last)
        this.comparisons.set(id, current.rider)
        return current
      })
    }
    return this.cached
  }
}
