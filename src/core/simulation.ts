import { sameTerrain } from './layout-changes.ts'
import { Crosswalks } from '../junctions/crosswalks.ts'
import { detectArrival } from '../junctions/arrivals.ts'
import { SignalQueues } from '../junctions/signal-queues.ts'
import { LaneStats } from '../junctions/lane-stats.ts'
import { RoadDemand } from './road-demand.ts'
import { ActuatedSignals } from '../junctions/actuated.ts'
import { usableDriveway } from './frontage.ts'
import { MatchVisits } from '../events/visits.ts'
import { congestion, roadTime } from './travel-time.ts'
import { RoadMix } from './road-mix.ts'
import { RoadSamples } from './road-samples.ts'
import { MobilityState } from '../mobility/state.ts'
import { parkedUntil } from '../mobility/model.ts'
import { Walking } from '../walk/system.ts'
import { RightOfWay } from '../junctions/priority.ts'
import { risk, cause, baseline } from './incidents.ts'
import type { Incident, IncidentLog } from './incidents.ts'
import { radiusAt, uTurnDepth } from './alignment.ts'
import { moveVehicle } from './motion.ts'
import { TransitSystem } from '../transit/system.ts'
import { bits } from './vehicles.ts'
import { Demand, Random } from './demand.ts'
import type { Trip } from './demand.ts'
import { observeExit, measureTraffic } from './link-delay.ts'
import { exitMargin, receivingMask } from '../junctions/lane-plan.ts'
import { changeLane, drivingState } from './driving.ts'
import type { Car, Traffic } from './driving.ts'
import { lossLog, recordLoss } from './losses.ts'
import type { Reason } from './losses.ts'
import { History } from './history.ts'
import { Dispatch } from '../freight/dispatch.ts'
import { hubs, type Hub } from '../freight/hubs.ts'
import { Deliveries } from '../economy/deliveries.ts'
import { Residents } from '../residents/book.ts'
import { Commutes } from './commutes.ts'
import { DistrictTrips, type JourneyLog } from './district-trips.ts'
import type { City } from './model.ts'
import { Graph } from './routes.ts'
import type { Edge } from './routes.ts'
import { admissionSeconds } from './entry-queues.ts'
import { EntryHistory } from './entry-history.ts'
import { Admission } from './admission.ts'
import { relocation, rejoin } from './relocation.ts'

export const dt = 0.4
const perMinute = 60 / dt
const admissionTicks = admissionSeconds / dt

export class Simulation {
  graph: Graph
  signals: ActuatedSignals
  demand: Demand
  transit: TransitSystem
  walk: Walking
  readonly mobility = new MobilityState()
  rng: Random
  conditions = { rain: 0, frequency: 1 }
  incidents: IncidentLog = { next: 1, active: [], past: [], exposure: 0 }
  private hazards: Random
  traffic = new Map<number, Traffic>()
  cars = new Map<number, Car>()
  pending: Trip[] = []
  displaced: Car[] = []
  private admission = new Admission()
  history: History
  roadMix = new RoadMix()
  roadDemand = new RoadDemand()
  roadSamples = new RoadSamples()
  signalQueues = new SignalQueues()
  laneStats: LaneStats
  districtTrips: DistrictTrips
  entryHistory: EntryHistory
  commutes: Commutes
  hubs: Hub[]
  readonly dispatch = new Dispatch()
  readonly deliveries = new Deliveries()
  readonly residents: Residents
  matches = new MatchVisits()
  private heldDemand = false
  private journeys: JourneyLog = {
    record: (trip, mode, parking, time = this.time) => {
      this.districtTrips.record(trip, mode)
      if (trip.resident) this.residents.arrive(trip.resident, mode, time, parking)
      if (trip.fixture) this.matches.arrive(trip, mode, parking)
      if (!this.heldDemand) this.commutes.arrive(trip, mode, time, parking)
    },
  }
  tick: number
  next = 1
  completed = 0
  failed = 0
  losses = lossLog()
  private junctions = new RightOfWay()
  private crossings = new Crosswalks()

  pedestrianConflict(from: Edge, to: Edge) {
    return this.crossings.conflict(from, to, this.time, this.walk, this.transit)
  }

  constructor(city: City, start = 7 * 3600, seed = Math.random() * 2 ** 32) {
    this.hubs = hubs(city)
    this.dispatch.configure(city, this.hubs)
    this.commutes = new Commutes(city)
    this.residents = new Residents(city, () => this)
    this.graph = new Graph(city)
    this.demand = new Demand(city, this.graph)
    this.transit = new TransitSystem(city, this.graph)
    this.walk = new Walking(city, this.transit.network.foot)
    this.walk.onResident = (id, walker) => this.residents.board(id, walker, 'walk')
    this.transit.onResident = (r) =>
      this.residents.board(
        r.resident!,
        r.id,
        r.districtMode!,
        r.legs.map((l) => l.line),
      )
    this.rng = new Random(seed)
    this.hazards = new Random(seed ^ 0x1a5d328)
    this.incidents.exposure = -Math.log(1 - this.hazards.draw())
    this.tick = Math.round(start / dt)
    this.mobility.step(this.time)
    this.laneStats = new LaneStats(this.tick % perMinute !== 0)
    this.signals = new ActuatedSignals(this.graph, this.time)
    this.history = new History(this.time)
    this.districtTrips = new DistrictTrips(this.time)
    this.districtTrips.replace(city, this.time)
    this.entryHistory = new EntryHistory(this.time)
    this.graph.setHour(Math.floor(this.time / 3600) % 24)
    this.init()
  }

  get time() {
    return this.tick * dt
  }

  private init(queues?: ReturnType<SignalQueues['save']>) {
    this.traffic.clear()
    this.occupied.length = 0
    for (const edge of this.graph.edges.values()) {
      this.traffic.set(edge.id, {
        edge,
        lanes: Array.from({ length: edge.road.lanes }, () => []),
        exits: 0,
        flow: 0,
        speed: edge.limit,
        queue: 0,
        count: 0,
      })
    }
    this.signalQueues.reset(this.traffic, this.time, queues)
  }

  block(
    edge: number,
    lane: number,
    x: number,
    seconds: number,
    kind: Incident['kind'],
    cause = 'Manual',
    vehicle?: number,
  ) {
    const t = this.traffic.get(edge)!
    if (t.block) throw new Error('This direction already has a blocked lane.')
    const entry = {
      id: this.incidents.next++,
      edge,
      lane,
      x,
      start: this.time,
      end: this.time + seconds,
      kind,
      cause,
      vehicle,
    }
    this.incidents.active.push(entry)
    this.admission.invalidate(edge)
    this.attach(entry)
    return entry
  }

  private attach(entry: Incident) {
    const t = this.traffic.get(entry.edge)!
    t.block = entry
    t.edge.disruption = t.lanes.length > 1 ? 35 : Math.min(600, entry.end - this.time)
    this.graph.refresh()
    const reverse = this.traffic.get(-entry.edge)
    if (reverse && entry.kind === 'Crash') reverse.opposite = t.edge.length - entry.x
  }

  displayIncidents(log: IncidentLog) {
    if (!this.incidents.active.length && !log.active.length && this.incidents.next === log.next)
      return
    for (const i of this.incidents.active) {
      const t = this.traffic.get(i.edge)!
      t.block = undefined
      t.edge.disruption = 0
    }
    this.incidents = log
    for (const i of log.active) this.attach(i)
    this.graph.refresh()
  }

  clearIncident(id: number) {
    const list = this.incidents.active
    const i = list.findIndex((entry) => entry.id === id)
    if (i < 0) return
    const [entry] = list.splice(i, 1),
      t = this.traffic.get(entry.edge)!
    t.block = undefined
    t.edge.disruption = 0
    for (const lane of t.lanes) for (const c of lane) c.standstill = 0
    const reverse = this.traffic.get(-entry.edge)
    if (reverse) reverse.opposite = undefined
    entry.end = this.time
    this.incidents.past.unshift(entry)
    this.incidents.past.length = Math.min(this.incidents.past.length, 30)
    this.graph.refresh()
  }

  request(trip: Trip) {
    this.pending.push({ ...trip })
  }

  observeTrip?: (trip: Trip, arrival: number | undefined) => void

  private finish(car: Car) {
    if (car.holdsParking && this.mobility.release(car.destination)) {
      this.mobility.reserve(car.destination, parkedUntil(car, this.time + dt))
    }
    if (car.purpose === 'Export' && !car.trial) {
      if (car.destination > 0) this.dispatch.arrive(car.destination, this.time + dt)
      this.deliveries.record(
        car.source,
        -car.destination,
        this.time + dt,
        this.time + dt - car.start,
      )
    }
    this.observeTrip?.(car, this.time + dt)
    this.transit.finish(car, this.time + dt, true, this.journeys)
    if (car.busRun !== undefined || car.parkRide !== undefined) return
    this.completed++
    this.history.finish(car, this.time + dt)
    if (!car.trial) this.journeys.record(car, car.vehicle ?? 'car', undefined, this.time + dt)
  }

  private fail(trip: Trip, reason: Reason) {
    if (trip.holdsParking) this.mobility.release(trip.destination)
    if (trip.purpose === 'Export' && !trip.trial)
      this.deliveries.record(trip.source, -trip.destination, this.time)
    this.observeTrip?.(trip, undefined)
    this.transit.finish(trip, this.time, false)
    if (trip.busRun !== undefined || trip.parkRide !== undefined) return
    if (trip.resident) this.residents.lost(trip.resident, this.time)
    recordLoss(this.losses, trip, this.time, reason)
    this.failed++
    this.history.failed++
  }

  private spawn(trip: Trip) {
    const result = this.admission.attempt(this, trip)
    if (result === 'waiting') return false
    this.entryHistory.resolve(trip, this.time, typeof result === 'string' ? result : 'admitted')
    if (typeof result === 'string') this.fail(trip, result)
    else {
      if (!trip.trial) this.next++
      if (trip.resident && !trip.parkRide)
        this.residents.board(trip.resident, result.id, result.vehicle ?? 'car')
      this.cars.set(result.id, result)
    }
    return true
  }

  private reroute(car: Car, edge: Edge) {
    car.lastCheck = this.time
    let delay = 0
    for (let i = 1; i < car.path.length; i++) {
      const e = this.graph.edges.get(car.path[i])!
      delay += congestion(e) + e.disruption
    }
    if (delay < 45) return
    const route = this.graph.route(
      edge.to.id,
      car.target,
      car.profile,
      edge.id,
      car.exit?.edge,
      car.vehicle,
      car.driver?.perception,
    )
    if (!route?.length || route[0] === car.path[1]) return
    const cost = (path: number[]) => roadTime(this.graph, path, { approach: edge, exit: car.exit })
    if (cost(route) + 15 < cost(car.path.slice(1)) * 0.9) {
      car.path = [edge.id, ...route]
      car.changed++
      this.history.rerouted++
    }
  }

  private missedTurn(car: Car, edge: Edge) {
    const exit = this.graph.edges.get(car.path[1])!
    if (receivingMask(edge, car.lane, exit, car.path, this.graph)) return
    if (!edge.next.some((other) => edge.connections.get(other.id)![car.lane])) return
    const path = this.graph.route(
      edge.to.id,
      car.target,
      car.profile,
      edge.id,
      car.exit?.edge,
      car.vehicle,
      car.driver?.perception,
      car.lane,
    )
    // Without a legal detour the driver has to wait for a late gap.
    if (!path?.length) return
    this.laneStats.miss(edge, car, exit)
    car.path = [edge.id, ...path]
    car.changed++
    car.lastCheck = this.time
    this.history.rerouted++
  }

  private recordExit(link: Traffic, car: Car) {
    const id = link.edge.id
    observeExit(link, car)
    this.roadMix.record(id, car)
    this.roadDemand.record(id, car)
    if (car.parkRide) {
      const rider = this.transit.state.driving[car.parkRide]
      if (rider) (rider.driven ??= []).push(id)
    }
  }

  private advanceLane(link: Traffic, lane: Car[], controlled: boolean, count: number) {
    const edge = link.edge
    let leader: Car | undefined
    let front = Infinity
    for (let i = 0; count > 0; i++, count--) {
      const car = lane[i]
      const before = car.x,
        velocity = car.speed
      const remaining = edge.length - before
      const due = this.time - car.lastCheck > 140 + (car.id % 90)
      if (
        !leader &&
        car.path.length > 1 &&
        car.committed === undefined &&
        due &&
        remaining < 120 &&
        car.profile !== 2
      )
        this.reroute(car, edge)
      if (
        !leader &&
        car.path.length > 1 &&
        car.committed === undefined &&
        remaining <= Math.max(exitMargin, edge.setback + velocity * dt + 2)
      )
        this.missedTurn(car, edge)
      const rain = controlled ? 0 : this.conditions.rain
      const { gap, speed, index, next } = moveVehicle(
        this,
        this.junctions,
        link,
        car,
        leader,
        front,
        dt,
        rain,
      )
      if (edge.control === 'signal' && car.path.length > 1)
        detectArrival(this.roadSamples, edge, before, car.x, this.time, dt)
      if (
        !controlled &&
        !link.block &&
        this.conditions.frequency &&
        car.x > before &&
        car.x < edge.length
      ) {
        const radius = radiusAt(edge, before),
          ramp = edge.road.kind === 'ramp'
        const crossing = remaining < 40 && edge.control !== 'free'
        const braking = (velocity - car.speed) / dt,
          ttc = velocity > speed ? gap / (velocity - speed) : Infinity
        const factor = risk(velocity, edge.limit, radius, ramp, crossing, braking, ttc, rain)
        this.incidents.exposure -= (car.x - before) * baseline * factor * this.conditions.frequency
        if (this.incidents.exposure <= 0) {
          this.incidents.exposure = -Math.log(1 - this.hazards.draw())
          this.block(
            edge.id,
            car.lane,
            car.x,
            300 + 1200 * this.hazards.draw(),
            'Crash',
            cause(velocity, edge.limit, radius, ramp, crossing, braking, ttc),
            car.id,
          )
          car.speed = 0
        }
      }
      if (car.path.length === 1 && car.exit && car.x >= car.exit.x) {
        car.distance -= car.x - car.exit.x
        this.recordExit(link, car)
        this.finish(car)
        this.cars.delete(car.id)
        lane.splice(i--, 1)
      } else if (car.standstill > 600 && !link.block) {
        this.signalQueues.lost(car)
        this.fail(car, 'standstill')
        this.cars.delete(car.id)
        lane.splice(i--, 1)
      } else if (car.x >= edge.length && !leader) {
        this.recordExit(link, car)
        lane.splice(i--, 1)
        if (next) {
          this.laneStats.cross(edge, car.lane, next.edge, index)
          car.committed = undefined
          car.x -= edge.length
          car.approach = edge.id
          car.approachLane = car.lane
          car.path.shift()
          if (next.edge.control === 'signal' && car.path.length > 1)
            detectArrival(this.roadSamples, next.edge, before - edge.length, car.x, this.time, dt)
          car.lane = index
          if (car.lastLaneChange !== undefined) car.previousLane = index
          next.lanes[index].push(car)
        } else {
          this.finish(car)
          this.cars.delete(car.id)
        }
      } else {
        // Use the leader's position at the start of this step for its follower.
        leader = car
        front = before
      }
    }
  }

  private occupied: { link: Traffic; lane: Car[]; count: number }[] = []

  private laneChanges(t: Traffic) {
    // Stagger decisions over five ticks so a platoon does not switch at once.
    for (const lane of t.lanes)
      for (let i = lane.length - 1; i >= 0; i--) {
        const car = lane[i]
        if ((car.id + this.tick) % 5 === 0) {
          const prior = car.lane
          if (
            changeLane(t, car, i, this.time, this.graph.edges.get(car.path[1]), this.graph) ===
            'required'
          )
            this.laneStats.change(t.edge, prior)
        }
      }
  }

  // Freeze the count after lane changes and before any driver moves.
  // Drivers entering a lane are appended, so they wait until the next
  // step even when the receiving lane comes later in the road order.
  private moveTraffic(controlled: boolean) {
    let active = 0
    for (const t of this.traffic.values()) {
      if (t.lanes.length > 1) this.laneChanges(t)
      for (const lane of t.lanes)
        if (lane.length) {
          const slot = this.occupied[active]
          if (slot) {
            slot.link = t
            slot.lane = lane
            slot.count = lane.length
          } else {
            this.occupied.push({ link: t, lane, count: lane.length })
          }
          active++
        }
    }
    for (let i = 0; i < active; i++) {
      const { link, lane, count } = this.occupied[i]
      this.advanceLane(link, lane, controlled, count)
    }
  }

  private measure(updateDelay = true) {
    for (const link of this.traffic.values()) {
      measureTraffic(link, updateDelay)
      if (updateDelay && link.count) this.roadSamples.observe(link, this.cars)
      if (updateDelay && link.queue) this.laneStats.observe(link, this.graph, this.time)
    }
    if (updateDelay) this.roadSamples.endSnapshot()
    this.graph.refresh()
  }

  private returnToTraffic(elapsed: number) {
    if (!this.displaced.length) return
    this.displaced = this.displaced.filter((car) => {
      car.delay += elapsed
      car.standstill += elapsed
      const link = this.traffic.get(car.path[0])!
      if (!rejoin(link, car, this.graph)) {
        car.speed = 0
        if (car.standstill <= 600 || link.block) return true
        this.signalQueues.lost(car)
        this.fail(car, 'standstill')
        return false
      }
      this.cars.set(car.id, car)
      if (this.graph.hasAccessRules) this.checkRoute(car)
      if (this.cars.has(car.id)) this.reserveCrossing(car)
      return false
    })
  }

  private refreshPolicies() {
    if (!this.graph.hasAccessRules) return
    this.admission.invalidate()
    // A save can fall on the hour, before the first step under the new rules.
    // On restore the masks are current but the vehicles still need rerouting.
    this.graph.setHour(Math.floor(this.time / 3600) % 24)
    for (const car of this.cars.values()) this.checkRoute(car)
  }

  private checkRoute(car: Car) {
    const mask = bits[car.vehicle ?? 'car']
    if (!car.path.some((id, i) => i > 0 && this.graph.edges.get(id)!.forbidden & mask)) return
    const edge = this.graph.edges.get(car.path[0])!
    const path = this.graph.route(
      edge.to.id,
      car.target,
      car.profile,
      edge.id,
      car.exit?.edge,
      car.vehicle,
      car.driver?.perception,
    )
    if (path) {
      if (car.path[1] !== path[0]) car.committed = undefined
      car.path = [edge.id, ...path]
      car.changed++
      this.history.rerouted++
    } else {
      const lane = this.traffic.get(edge.id)!.lanes[car.lane]
      lane.splice(lane.indexOf(car), 1)
      this.cars.delete(car.id)
      this.signalQueues.lost(car)
      this.fail(car, 'policy')
    }
  }

  private interruptResidents() {
    const state = this.transit.state
    if (!state.interruptedResidents) return
    for (const id of state.interruptedResidents) this.residents.lost(id, this.time)
    delete state.interruptedResidents
  }
  private assignModes(requests: Trip[]) {
    if (!requests.length) return
    const local = this.transit.network.city.mobility
      ? { walk: this.walk, mobility: this.mobility }
      : undefined
    const remaining = this.walk.assign(requests, this.rng, !!local)
    const road = this.transit.assign(remaining, this.rng, this.pending, this.demand, local)
    this.pending.push(...road)
    for (const request of requests) {
      const id = request.resident
      if (
        id &&
        !this.residents.people.get(id)?.active?.agent &&
        !road.some((t) => t.resident === id)
      )
        this.residents.lost(id, this.time)
    }
  }

  step(scale = 1, controlled = false, demandMinute?: number) {
    this.advance(scale, controlled, demandMinute)
  }

  // The experiment supplies new departures on admission ticks. Scheduled
  // vehicles and travellers already in the system advance on every tick.
  stepWithPassengers(requests: Trip[]) {
    this.advance(0, true, undefined, requests)
  }

  private advance(scale: number, controlled: boolean, demandMinute?: number, requests?: Trip[]) {
    for (let i = this.incidents.active.length - 1; i >= 0; i--) {
      const entry = this.incidents.active[i]
      if (entry.end <= this.time) this.clearIncident(entry.id)
      else if (this.tick % 25 === 0) this.attach(entry)
    }
    this.returnToTraffic(dt)
    if (this.tick % 9000 === 0) this.refreshPolicies()
    if (!controlled) {
      this.heldDemand = demandMinute !== undefined
      if (this.tick % perMinute === 0) this.commutes.advance(this.time)
      if (!this.heldDemand && this.tick % (perMinute * 60) === 0) this.residents.retire(this.time)
    }
    if (!controlled || requests) {
      const log = controlled ? undefined : this.journeys
      this.walk.step(this.time, log)
      const departures = this.transit.state.boardings?.total ?? 0
      this.transit.step(this.time, this.pending, log)
      const history = this.transit.state.boardings
      if (log && history && history.total > departures)
        this.districtTrips.boardings(history, departures)
    }
    if (this.tick % admissionTicks === 0) {
      this.mobility.step(this.time)
      if (!controlled) {
        const fresh = this.demand.generate(
          this.time,
          admissionSeconds,
          scale,
          this.rng,
          demandMinute,
          this.matches,
          this.residents,
        )
        if (!this.heldDemand)
          for (const trip of fresh) {
            const match = this.commutes.take(trip, this.rng)
            if (match) trip.commute = match
            else if (trip.resident) {
              const plan = this.residents.people.get(trip.resident)?.returnPlan
              if (plan) trip.commute = plan
            }
          }
        this.assignModes(fresh)
      } else if (requests) {
        this.assignModes(requests)
      }
      this.admission.beginPass()
      if (this.pending.length) this.pending = this.pending.filter((trip) => !this.spawn(trip))
      this.entryHistory.observe(this.time, this.pending)
    }
    this.moveTraffic(controlled)
    if (this.transit.state.interruptedResidents) this.interruptResidents()
    this.tick++
    // A survey at this boundary should price the queue after departures.
    if (this.hubs.length) this.dispatch.step(this.time)
    this.signals.update(this.time, this.traffic)
    this.signalQueues.update(this.time, this.roadSamples)
    if (this.tick % 25 === 0) this.measure()
    if (this.tick % perMinute === 0) {
      this.history.sample(this.time, this.pending.length + this.displaced.length, this.traffic)
      this.districtTrips.sample(this.time)
      this.entryHistory.sample(this.time)
      this.roadMix.sample()
      this.roadDemand.sample()
      this.roadSamples.sample()
      this.laneStats.sample()
    }
  }

  replace(city: City) {
    this.admission.invalidate()
    this.junctions = new RightOfWay()
    const previous = this.traffic
    this.traffic = new Map()
    const previousCity = this.transit.network.city
    const previousGraph = this.graph
    const reuse = previousCity !== city && sameTerrain(previousCity.terrain, city.terrain)
    this.graph = new Graph(city, reuse ? previousGraph : undefined)
    this.laneStats.replace(previousGraph, this.graph, this.tick % perMinute !== 0)
    this.signals = new ActuatedSignals(this.graph, this.time, previousGraph)
    this.graph.setHour(Math.floor(this.time / 3600) % 24)
    this.hubs = hubs(city)
    this.dispatch.configure(city, this.hubs)
    this.commutes.replace(city)
    this.residents.replace(city)
    this.districtTrips.replace(city, this.time)
    const { relocate, restoreCar } = relocation(previous, this.graph, this.traffic)
    this.transit.replace(city, this.graph, relocate)
    this.interruptResidents()
    this.mobility.replace(city)
    this.walk.replace(city, this.transit.network.foot)
    const events = this.demand.events
    const attendance = this.demand.calendar.attendance
    this.demand = new Demand(city, this.graph, previousCity, this.demand.lotRows)
    this.demand.calendar.attendance = attendance
    this.demand.events = events.filter((event) => this.demand.gates.has(event.zone))
    this.init(this.signalQueues.save(this.graph))
    for (const [id, old] of previous) {
      const t = this.traffic.get(id)
      if (!t || old.edge.from.id !== t.edge.from.id || old.edge.to.id !== t.edge.to.id) {
        this.entryHistory.retire(id)
        this.roadMix.forget(id)
        this.roadDemand.forget(id)
        this.roadSamples.forget(id)
        if (t) this.roadSamples.start(id)
      } else {
        t.edge.delay = old.edge.delay
        t.flow = old.flow
        t.exits = old.exits
        t.departures = old.departures
        t.loss = old.loss
      }
    }
    for (const id of this.traffic.keys()) if (!previous.has(id)) this.roadSamples.start(id)
    this.matches.replace(city, relocate)
    this.incidents.active = this.incidents.active.filter((entry) => {
      const next = relocate(entry)
      if (!next) return false
      Object.assign(entry, next)
      entry.lane = Math.min(entry.lane, this.traffic.get(entry.edge)!.lanes.length - 1)
      this.attach(entry)
      return true
    })
    this.graph.refresh()
    for (const trip of this.pending) {
      delete trip.entryWait
      if (trip.entry || trip.inactiveEntry) {
        const previousEntry = trip.entry ?? trip.inactiveEntry!
        const entry = relocate(previousEntry) ?? previousEntry
        if (usableDriveway(this.graph, entry)) {
          trip.entry = entry
          delete trip.inactiveEntry
        } else {
          trip.inactiveEntry = entry
          delete trip.entry
        }
      }
      if (trip.exit) trip.exit = relocate(trip.exit)
    }
    for (const car of this.displaced) this.cars.set(car.id, car)
    this.displaced = []
    for (const car of this.cars.values()) {
      const restored = restoreCar(car)
      if (restored === 'displaced') {
        this.signalQueues.lost(car)
        this.displaced.push(car)
        this.cars.delete(car.id)
      } else if (!restored) {
        this.signalQueues.lost(car)
        this.fail(car, 'edit')
        this.cars.delete(car.id)
      }
    }
    this.sortLanes()
    for (const car of this.cars.values()) this.reserveCrossing(car)
    this.returnToTraffic(0)
    this.signals.update(this.time, this.traffic)
    this.signalQueues.update(this.time, this.roadSamples)
    this.measure(false)
  }

  private reserveCrossing(car: Car) {
    if (car.committed !== undefined) {
      // The front of this car has already crossed the stop line.
      const incoming = this.graph.edges.get(car.path[0])!
      const exit = this.graph.edges.get(car.path[1])!
      this.junctions.reserve(this, incoming, exit, car.committed, car)
    } else if (car.approach === -car.path[0]) {
      // The vehicle enters the receiving lane halfway around a U-turn.
      const incoming = this.graph.edges.get(car.approach)
      const exit = this.graph.edges.get(car.path[0])!
      if (incoming && car.x < uTurnDepth(exit))
        this.junctions.reserve(this, incoming, exit, car.lane, car)
    }
  }

  private sortLanes() {
    for (const t of this.traffic.values())
      for (const lane of t.lanes) lane.sort((a, b) => b.x - a.x)
  }

  save() {
    return {
      incidents: this.incidents,
      conditions: this.conditions,
      hazards: this.hazards.state,
      tick: this.tick,
      next: this.next,
      seed: this.rng.state,
      completed: this.completed,
      failed: this.failed,
      losses: this.losses,
      cars: [...this.cars.values()],
      pending: this.pending,
      displaced: this.displaced,
      plans: this.admission.snapshot(this.pending),
      events: this.demand.events,
      attendance: this.demand.calendar.attendance,
      history: this.history.save(),
      commutes: this.commutes.save(),
      dispatch: this.dispatch.save(),
      deliveries: this.deliveries.save(),
      residents: this.residents.save(),
      matchSince: this.matches.since,
      matches: this.matches.save(),
      districtTrips: this.districtTrips.save(),
      entryHistory: this.entryHistory.save(),
      roadMix: this.roadMix.save(),
      roadDemand: this.roadDemand.save(),
      roadSamples: this.roadSamples.save(),
      signalQueues: this.signalQueues.save(),
      laneStats: this.laneStats.save(),
      mobility: this.mobility.save(),
      walk: this.walk.state,
      transit: this.transit.state,
      phases: this.signals.snapshot(),
      busy: this.junctions.snapshot(),
      traffic: [...this.traffic].map(([id, t]) => [
        id,
        t.edge.delay,
        t.flow,
        t.exits,
        t.count,
        t.speed,
        t.queue,
        t.departures ?? 0,
        t.loss ?? 0,
      ]),
    }
  }

  restore(state: ReturnType<Simulation['save']>) {
    this.tick = state.tick
    this.graph.setHour(Math.floor(this.time / 3600) % 24)
    this.next = state.next
    this.rng.state = state.seed
    this.completed = state.completed
    this.failed = state.failed
    this.losses = state.losses ?? lossLog()
    this.losses.entryByOrigin ??= {}
    this.history = History.restore(this.time, state.history)
    this.commutes.restore(state.commutes)
    this.dispatch.restore(state.dispatch)
    this.deliveries.restore(state.deliveries)
    this.residents.restore(state.residents)
    this.matches = MatchVisits.restore(state.matches)
    this.matches.since = state.matchSince
    this.districtTrips = DistrictTrips.restore(this.time, state.districtTrips)
    this.districtTrips.replace(this.transit.network.city, this.time)
    this.entryHistory = EntryHistory.restore(this.time, state.entryHistory)
    this.transit.restore(state.transit)
    this.mobility.restore(state.mobility)
    this.walk.restore(state.walk)
    this.pending = state.pending
    this.displaced = state.displaced?.map(drivingState) ?? []
    this.junctions.restore(state.busy)
    this.signals.restore(state.phases)
    this.demand.events = state.events
    if (state.attendance) this.demand.calendar.restoreAttendance(this.time, state.attendance)
    else this.demand.forecast(this.time).commitMatches(this.time)
    this.init(state.signalQueues)
    if (state.incidents) {
      this.incidents = state.incidents
      this.conditions = state.conditions
      this.hazards.state = state.hazards
      for (const entry of this.incidents.active) this.attach(entry)
    }
    this.cars.clear()
    for (const saved of state.cars) {
      const car = drivingState(saved)
      this.cars.set(car.id, car)
      this.traffic.get(car.path[0])!.lanes[car.lane].push(car)
    }
    this.sortLanes()
    this.admission.restore(this.traffic, this.pending, state.plans)
    for (const [
      id,
      delay,
      flow,
      exits,
      count,
      speed,
      queue,
      departures = 0,
      loss = 0,
    ] of state.traffic) {
      const t = this.traffic.get(id)!
      t.edge.delay = delay
      Object.assign(t, { flow, exits, count, speed, queue, departures, loss })
    }
    this.roadMix.restore(state.roadMix, this.traffic)
    this.roadDemand.restore(state.roadDemand, this.tick % perMinute !== 0)
    this.roadSamples.restore(state.roadSamples)
    this.laneStats = LaneStats.restore(state.laneStats, this.tick % perMinute !== 0)
    this.graph.refresh()
  }
}
