import { admissionSeconds } from '../core/entry-queues.ts'
import { measureLines } from './lines.ts'
import { districtImpacts } from './districts.ts'
import { landStudy } from '../land/model.ts'
import type { Market } from '../city/development.ts'
import { Approaches } from './approaches.ts'
import type { City } from '../core/model.ts'
import { Random } from '../core/demand.ts'
import type { Surge, Trip } from '../core/demand.ts'
import { Simulation, dt } from '../core/simulation.ts'
import { matchAccess } from './access.ts'
import { report } from './outcomes.ts'
import type { Comparison, Plan, Sample } from './outcomes.ts'
export type { Outcome, Origin, Comparison } from './outcomes.ts'

export interface TrialSpec {
  before: City
  after: City
  start: number
  minutes: number
  seed: number
  scale: number
  demandMinute?: number
  events?: Surge[]
  warmup?: number
  limit?: number
  multimodal?: boolean
  market?: Market
}

function assign(trip: Trip, id: number, rng: Random) {
  const vehicleDraw = trip.vehicle ? undefined : rng.draw()
  const draw = rng.draw()
  trip.trial = { id, vehicleDraw, profile: draw < 0.25 ? 1 : draw < 0.5 ? 2 : 0, style: rng.draw() }
}

// Both simulations advance against one demand stream. The stream and driver
// draws are independent of admissions, rerouting and all other network state.
export function compare(spec: TrialSpec, progress?: (fraction: number) => void): Comparison {
  progress?.(0)
  const { start, minutes, seed, scale, warmup = 5, limit = 30, multimodal = true } = spec
  const begin = Math.max(0, start - warmup * 60)
  const end = start + minutes * 60,
    deadline = limit * 60
  function network(city: City) {
    const sim = new Simulation(multimodal ? city : { ...city, transit: undefined }, begin, seed)
    // Trial cars keep their request IDs. Scheduled buses use a separate range.
    if (multimodal) sim.next = 1 << 30
    return sim
  }
  const before = network(spec.before)
  const after = network(spec.after)
  const approaches = new Approaches(before, after)
  before.demand.events = spec.events ?? []
  const adapt = matchAccess(before, after, spec.after.zones)
  const demand = new Random(seed),
    drivers = new Random(seed ^ 0x9013b451)
  const samples: Sample[] = []
  let sequence = 0,
    first = 0,
    unresolved = 0

  function participant(sim: Simulation, plan: Plan) {
    const pending: Trip[] = []
    function finish(id: number, departure: number, arrival?: number) {
      if (departure < start || departure >= end) return
      unresolved--
      const elapsed = (arrival ?? sim.time) - departure
      if (elapsed > deadline + 1e-6) return
      samples[id - first][plan] = arrival === undefined ? null : Math.round(elapsed * 10) / 10
    }
    sim.observeTrip = (trip, arrival) => {
      if (!trip.parkRide && !trip.busRun) finish(trip.trial!.id, trip.start, arrival)
    }
    function exists(place: number, node: number) {
      return place < 0 ? sim.graph.nodes.has(node) : sim.demand.gates.has(place)
    }
    function request(trip: Trip, sample?: Sample) {
      if (!multimodal && !trip.market) return sim.request(trip)
      const { id } = trip.trial!
      const departure = trip.start
      if (
        trip.market
          ? !exists(Math.max(trip.source, trip.destination), -1)
          : !exists(trip.source, trip.origin) || !exists(trip.destination, trip.target)
      ) {
        if (sample?.modes) sample.modes[plan] = 'unavailable'
        finish(id, departure)
        return
      }
      // The walk draw is independent of route availability. Choices for one
      // request cannot shift the preference draws of later travellers.
      const preferences = new Random(seed ^ Math.imul(id, 0x9e3779b1))
      trip.trial = {
        ...trip.trial!,
        passenger: {
          walkDraw: preferences.draw(),
          preferences,
          choose(mode) {
            if (sample?.modes) sample.modes[plan] = mode
          },
          finish(arrival) {
            finish(id, departure, arrival)
          },
        },
      }
      pending.push(trip)
    }
    return {
      request,
      step() {
        if (multimodal || pending.length) sim.stepWithPassengers(pending)
        else sim.step(0, true)
        pending.length = 0
      },
    }
  }
  const a = participant(before, 'before')
  const b = participant(after, 'after')

  const duration = end + deadline - begin
  let readLines: ReturnType<typeof measureLines> | undefined
  let lines: Comparison['lines']
  let land: Record<Plan, ReturnType<typeof landStudy>> | undefined
  let percent = 0
  while (before.time < end + deadline && (before.time < end || unresolved)) {
    const time = before.time
    if (multimodal && time >= start && !readLines)
      readLines = measureLines(before.transit, after.transit, start)
    if (before.tick % (admissionSeconds / dt) === 0) {
      const requests = before.demand.generate(
        time,
        admissionSeconds,
        scale,
        demand,
        spec.demandMinute,
      )
      for (const trip of requests) {
        assign(trip, ++sequence, drivers)
        let sample: Sample | undefined
        if (time >= start && time < end) {
          first ||= sequence
          sample = { source: trip.source }
          if (multimodal) sample.modes = { before: 'road', after: 'road' }
          samples.push(sample)
          unresolved += 2
        }
        b.request(adapt(trip), sample)
        a.request(trip, sample)
      }
    }
    a.step()
    b.step()
    if (readLines && time < end && before.time >= end) {
      lines = readLines()
      // Travellers may still be followed for up to one trip deadline. Use
      // the state at the end of the shared window for both land readings.
      const options = { market: spec.market }
      land = {
        before: landStudy(spec.before, before, options),
        after: landStudy(spec.after, after, options),
      }
    }
    if (before.time > start && before.time <= end && before.tick % (60 / dt) === 0) {
      approaches.spillback.minute(before.roadSamples.lastSamples)
      approaches.record('before', before.roadSamples.last)
      approaches.record('after', after.roadSamples.last)
    }
    const done = Math.floor(((before.time - begin) / duration) * 99)
    if (done > percent) {
      progress?.(done / 100)
      percent = done
    }
  }
  const result = report(spec.before, samples, limit)
  if (lines) result.lines = lines
  if (land)
    result.districts = districtImpacts(
      spec.before,
      spec.after,
      land.before,
      land.after,
      result.origins,
    )
  result.junctions = approaches.report()
  result.spillback = approaches.spillback.report(before.graph, after.graph)
  progress?.(1)
  return result
}
