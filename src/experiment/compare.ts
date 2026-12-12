import { Approaches } from './approaches.ts'
import type { City } from '../core/model.ts'
import { Random } from '../core/demand.ts'
import type { Surge, Trip } from '../core/demand.ts'
import { Simulation, dt } from '../core/simulation.ts'
import { vehicleFor } from '../core/vehicles.ts'
import { matchAccess } from './access.ts'
import { report } from './outcomes.ts'
import type { Comparison, Sample } from './outcomes.ts'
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
}

function assign(trip: Trip, id: number, rng: Random) {
  trip.vehicle ??= vehicleFor(trip.purpose, rng.draw())
  const draw = rng.draw()
  trip.trial = { id, profile: draw < 0.25 ? 1 : draw < 0.5 ? 2 : 0, style: rng.draw() }
}

// Both simulations advance against one demand stream. The stream and driver
// draws are independent of admissions, rerouting and all other network state.
export function compare(spec: TrialSpec, progress?: (fraction: number) => void): Comparison {
  progress?.(0)
  const { start, minutes, seed, scale, warmup = 5, limit = 30 } = spec
  const begin = Math.max(0, start - warmup * 60)
  const end = start + minutes * 60,
    deadline = limit * 60
  const before = new Simulation({ ...spec.before, transit: undefined }, begin, seed)
  const after = new Simulation({ ...spec.after, transit: undefined }, begin, seed)
  const approaches = new Approaches(before, after)
  before.demand.events = spec.events ?? []
  const adapt = matchAccess(before, after)
  const demand = new Random(seed),
    drivers = new Random(seed ^ 0x9013b451)
  const samples: Sample[] = []
  let sequence = 0,
    first = 0,
    unresolved = 0

  function observe(sim: Simulation, scenario: 'before' | 'after') {
    sim.observeTrip = (trip, arrival) => {
      if (trip.start < start || trip.start >= end) return
      unresolved--
      const elapsed = (arrival ?? sim.time) - trip.start
      if (elapsed > deadline + 1e-6) return
      samples[trip.trial!.id - first][scenario] =
        arrival === undefined ? null : Math.round(elapsed * 10) / 10
    }
  }
  observe(before, 'before')
  observe(after, 'after')

  const duration = end + deadline - begin
  let percent = 0
  while (before.time < end + deadline && (before.time < end || unresolved)) {
    const time = before.time
    if (before.tick % 5 === 0) {
      const requests = before.demand.generate(time, dt * 5, scale, demand, spec.demandMinute)
      for (const trip of requests) {
        assign(trip, ++sequence, drivers)
        if (time >= start && time < end) {
          first ||= sequence
          samples.push({ source: trip.source })
          unresolved += 2
        }
        before.request(trip)
        after.request(adapt(trip))
      }
    }
    before.step(0, true)
    after.step(0, true)
    if (before.time > start && before.time <= end && before.tick % (60 / dt) === 0) {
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
  result.junctions = approaches.report()
  progress?.(1)
  return result
}
