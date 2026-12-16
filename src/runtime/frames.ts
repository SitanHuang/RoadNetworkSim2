import { copyDevelopment } from '../city/development.ts'
import { surveyDelta, displaySurvey } from '../transit/survey.ts'
import { boardingDelta, mergeBoardings } from '../transit/boarding.ts'
import { journeysByEndpoint, matchActivity } from '../city/active-journeys.ts'
import { updateExternalDemand } from '../city/boundary.ts'
import type { Game } from '../city/game.ts'
import type { Car } from '../core/driving.ts'
import { dt } from '../core/simulation.ts'

import { stride, writeVehicle, updateVehicles } from './vehicle-frame.ts'

// Paths and trip attributes change less often than positions. Send them only
// on admission, rerouting or a new offer to yield. The consumer returns
// the packed buffer for reuse.
export class FrameWriter {
  private previous = new Map<number, number>()
  private lastTick = -1
  private lastHistoryTick = -1
  private next = 0
  private nextWalker = 0
  private sentBoardings = -1
  private residentVersion = -1
  private landThrough?: number
  private land?: Game['land']['readings']

  // After a street edit the display may have discarded an in-flight frame.
  // Vehicle routes must be replaced, but closed minutes are still valid.
  static afterEdit(lastTick = -1) {
    const writer = new FrameWriter()
    writer.lastHistoryTick = lastTick
    return writer
  }

  constructor(shared?: Game) {
    if (!shared) return
    const { sim } = shared
    for (const car of sim.cars.values()) this.previous.set(car.id, car.changed)
    this.next = sim.next
    this.lastHistoryTick = this.lastTick = sim.tick
    this.sentBoardings = sim.transit.state.boardings?.total ?? -1
  }

  write(game: Game, buffer?: ArrayBuffer, district?: number | number[]) {
    const { sim } = game
    const changed: Car[] = [],
      removed: number[] = []
    const n = sim.cars.size * stride
    // Reserve space for incoming traffic so a growing fleet can reuse
    // the transferred buffer. Only the occupied rows are exposed.
    const bytes = n * Float64Array.BYTES_PER_ELEMENT
    if (!buffer || buffer.byteLength < bytes)
      buffer = new ArrayBuffer(
        bytes + Math.ceil(sim.cars.size / 8) * stride * Float64Array.BYTES_PER_ELEMENT,
      )
    const positions = new Float64Array(buffer, 0, n)
    let i = 0
    const since = this.lastTick * dt
    for (const car of sim.cars.values()) {
      const offered = car.lastCourtesy !== undefined && car.lastCourtesy >= since
      if (car.id >= this.next || this.previous.get(car.id) !== car.changed || offered) {
        changed.push(car)
        this.previous.set(car.id, car.changed)
      }
      writeVehicle(positions, i, car)
      i += stride
    }
    for (const id of this.previous.keys())
      if (!sim.cars.has(id)) {
        removed.push(id)
        this.previous.delete(id)
      }
    const due = (period: number) =>
      Math.floor(sim.tick / period) !== Math.floor(this.lastTick / period)
    let links: Float64Array | undefined
    if (due(25)) {
      links = new Float64Array(sim.traffic.size * 5)
      let k = 0
      for (const t of sim.traffic.values()) {
        links[k++] = t.count
        links[k++] = t.speed
        links[k++] = t.edge.delay
        links[k++] = t.flow
        links[k++] = t.queue
      }
    }
    game.measureLand()
    const land = this.land === game.land.readings ? undefined : game.land.save(this.landThrough)
    if (land) this.landThrough = game.land.at
    this.land = game.land.readings
    const growth =
      land || due(750)
        ? {
            access: game.access,
            connections: game.connections,
            balance: game.policy.balance,
            households: game.households,
            expectations: game.expectations,
            development: game.development,
            settlement: game.settlement,
            districts: game.city.zones.map(
              ({
                occupied,
                capacity,
                construction,
                floorRatio,
                vacancyTime,
                abandoned,
                enterprise,
              }) => ({
                enterprise,
                abandoned,
                vacancyTime,
                occupied,
                capacity,
                construction,
                floorRatio,
              }),
            ),
            events: sim.demand.events,
          }
        : undefined
    const resetHistory = this.lastHistoryTick < 0
    const after = this.lastHistoryTick * dt
    const history = due(150) ? sim.history.frame(after) : undefined
    const districtTrips = history ? sim.districtTrips.frame(after) : undefined
    const observations = surveyDelta(sim.transit.state, (this.lastTick - 1) * dt)
    const reset = this.lastTick < 0
    this.lastHistoryTick = this.lastTick = sim.tick
    this.next = sim.next
    const walk = sim.walk.frame(this.nextWalker)
    this.nextWalker = sim.walk.state.next
    const boardings = boardingDelta(sim.transit.state.boardings, this.sentBoardings)
    if (boardings) this.sentBoardings = boardings.total
    const residents =
      this.residentVersion === sim.residents.version ? undefined : sim.residents.save()
    this.residentVersion = sim.residents.version
    const proposal = game.proposal
    game.proposal = undefined
    return {
      proposal,
      dispatch: sim.hubs.length ? sim.dispatch.save() : undefined,
      residents,
      walk,
      incidents: sim.incidents,
      transit: sim.transit.frame(),
      boardings,
      observations,
      attendance: sim.demand.calendar.attendance,
      positions,
      changed,
      removed,
      links,
      mobility: links ? sim.mobility.frame(reset) : undefined,
      growth,
      land,
      history,
      districtTrips,
      entryHistory: history ? sim.entryHistory.frame(after) : undefined,
      commuteCounts: sim.commutes.counts,
      matchCounts: history ? matchActivity(sim) : undefined,
      journeysByEndpoint:
        district === undefined
          ? undefined
          : journeysByEndpoint(sim, Array.isArray(district) ? district : [district]),
      roadDemand: history ? sim.roadDemand.last : undefined,
      roadMix: history ? sim.roadMix.last : undefined,
      laneStats: history ? sim.laneStats.last : undefined,
      roadSamples: history ? sim.roadSamples.last : undefined,
      spillSampleCount: history ? sim.roadSamples.lastSpillSamples : undefined,
      roadSampleCount: history ? sim.roadSamples.lastSamples : undefined,
      reset,
      resetHistory,
      phases: sim.signals.snapshot(),
      tick: sim.tick,
      failed: sim.failed,
      losses: sim.losses,
      completed: sim.completed,
      pending: sim.pending,
      displaced: sim.displaced,
    }
  }
}

export type Frame = ReturnType<FrameWriter['write']>

// The display copy is used for inspection only. Lane queues and the random
// stream stay in the worker, which also supplies the complete save state.
export function applyFrame(game: Game, frame: Frame) {
  const { sim } = game
  const { positions, links, growth, history } = frame
  if (frame.residents) sim.residents.restore(frame.residents, true)
  game.journeysByEndpoint = frame.journeysByEndpoint
  game.activeJourneys = frame.journeysByEndpoint?.values().next().value
  sim.demand.calendar.attendance = frame.attendance
  sim.transit.display(frame.transit)
  displaySurvey(sim.transit.state, frame.observations, frame.reset)
  sim.transit.state.boardings = mergeBoardings(
    sim.transit.state.boardings,
    frame.boardings,
    frame.transit.time,
    frame.reset,
  )
  sim.walk.display(frame.walk)
  sim.tick = frame.tick
  sim.signals.restore(frame.phases)
  sim.displayIncidents(frame.incidents)
  sim.graph.setHour(Math.floor(sim.time / 3600) % 24)
  sim.completed = frame.completed
  sim.failed = frame.failed
  sim.losses = frame.losses
  sim.pending = frame.pending
  sim.displaced = frame.displaced
  sim.commutes.counts = frame.commuteCounts
  if (frame.mobility) sim.mobility.display(frame.mobility, frame.reset)
  if (frame.matchCounts) sim.matches.display(frame.matchCounts)
  if (frame.reset) sim.cars.clear()
  for (const id of frame.removed) sim.cars.delete(id)
  for (const car of frame.changed) sim.cars.set(car.id, car)
  updateVehicles(sim.cars, positions)
  if (links) {
    let i = 0
    for (const t of sim.traffic.values()) {
      t.count = links[i++]
      t.speed = links[i++]
      t.edge.delay = links[i++]
      t.flow = links[i++]
      t.queue = links[i++]
    }
    sim.graph.refresh()
  }
  if (history) sim.history.display(history)
  if (history) sim.roadDemand.last = frame.roadDemand
  if (history) sim.laneStats.last = frame.laneStats
  if (frame.roadMix) sim.roadMix.last = frame.roadMix
  if (frame.roadSamples) {
    sim.roadSamples.last = frame.roadSamples
    sim.roadSamples.lastSamples = frame.roadSampleCount!
    sim.roadSamples.lastSpillSamples = frame.spillSampleCount!
  }
  if (frame.entryHistory) sim.entryHistory.display(frame.entryHistory, frame.resetHistory)
  if (frame.districtTrips) sim.districtTrips.display(frame.districtTrips, frame.resetHistory)
  if (frame.dispatch) sim.dispatch.restore(frame.dispatch)
  if (frame.land) game.land.restore(frame.land)
  if (growth) {
    game.settlement = growth.settlement
    game.households = growth.households
    game.expectations = growth.expectations
    game.development = growth.development
    game.policy.balance = growth.balance
    game.applyAccess(growth.access, growth.connections)
    game.city.zones.forEach((z, i) => {
      copyDevelopment(z, growth.districts[i])
    })
    sim.demand.events = growth.events
    updateExternalDemand(game.city)
  }
  if (frame.proposal) game.buildSettlement(frame.proposal)
}
