import type { Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Pattern } from '../transit/network.ts'
import { radius } from '../transit/network.ts'

type Option = { cost: number; earliest: number; latest: number }
type StopOptions = Map<number, Option[]>

function dominates(a: Option, b: Option) {
  return a.cost <= b.cost && a.earliest <= b.earliest && a.latest >= b.latest
}

function retain(options: Option[], candidate: Option) {
  // A slower service may still be available after the faster one closes.
  if (options.some((o) => dominates(o, candidate))) return
  for (let i = options.length - 1; i >= 0; i--)
    if (dominates(candidate, options[i])) options.splice(i, 1)
  options.push(candidate)
}

function atStop(labels: StopOptions, id: number, candidate: Option) {
  const options = labels.get(id)
  if (options) retain(options, candidate)
  else labels.set(id, [candidate])
}

function departures({ line, offsets }: Pattern, now: number) {
  const { first, last, headway } = line
  const day = 86400
  const span = last > first ? last - first : day + last - first
  const start = Math.floor((now - first) / day) * day + first
  if (span === day) return { start: start - Math.ceil(day / headway) * headway, end: Infinity }
  // A train dispatched before closing time may still call at downstream
  // platforms. After its last boarding, consider the next day's service.
  const end = start + (Math.ceil(span / headway) - 1) * headway
  return end + offsets.at(-2)! < now ? { start: start + day, end: end + day } : { start, end }
}

// During a ride the time window refers to dispatch from the first stop.
// At a platform it refers to the time a passenger can be ready to board.
function scan(
  pattern: Pattern,
  now: number,
  exits: StopOptions,
  visit: (id: number, option: Option) => void,
) {
  const { line, stops, offsets, duration } = pattern
  const { start, end } = departures(pattern, now)
  const sections = duration.length
  const rides: Option[] = []
  for (let step = line.loop ? 2 * sections : sections; step > 0; step--) {
    // On a circuit the second lap supplies exits beyond the first stop.
    const i = step > sections ? step - sections : step
    const offset = offsets[i - 1] + (step > sections ? offsets[sections] : 0)
    const run = duration[i - 1]
    const dwell = offsets[i] - offsets[i - 1] - run
    for (const ride of rides) ride.cost += dwell
    for (const exit of exits.get(stops[i]) ?? []) {
      const firstArrival = start + offset + run
      const first = Math.ceil((exit.earliest - firstArrival) / line.headway)
      const last = Math.floor((exit.latest - firstArrival) / line.headway)
      const earliest = start + Math.max(first, 0) * line.headway
      const latest = Math.min(end, start + last * line.headway)
      if (earliest <= latest && latest + offset >= now)
        retain(rides, { cost: exit.cost, earliest, latest })
    }
    for (const ride of rides) {
      ride.cost += run * (line.mode === 'bus' ? 1.15 : 1)
      if (step > sections) continue
      const latest = ride.latest + offset
      if (latest < now) continue
      const earliest = Math.max(now, ride.earliest + offset - line.headway)
      visit(stops[i - 1], { cost: ride.cost + 0.9 * line.headway, earliest, latest })
    }
  }
}

// One round for direct rides and two more for transfers. Walk costs and
// expected waits are generalised seconds, while windows use clock time.
export function transitTimes(sim: Simulation, penalties: Map<number, number>, origins: Zone[]) {
  const network = sim.transit.network
  const result = new Map<number, number>()
  if (!network.patterns.size) return result
  network.refresh(sim.time)
  const railExits: StopOptions = new Map(),
    busExits: StopOptions = new Map()
  for (const [id, penalty] of penalties) {
    for (const [stop, walk] of network.walkRoutes(id)) {
      const exit = { cost: penalty + 1.7 * walk.seconds, earliest: sim.time, latest: Infinity }
      atStop(railExits, stop, exit)
      if (walk.metres <= radius('bus')) atStop(busExits, stop, exit)
    }
  }
  if (!railExits.size) return result
  const rail: StopOptions = new Map(),
    bus: StopOptions = new Map()
  let transfers: StopOptions = new Map()
  for (let round = 0; round < 3; round++) {
    const next: StopOptions = new Map()
    for (const pattern of network.patterns.values()) {
      const local = pattern.line.mode === 'bus'
      const exits = round ? transfers : local ? busExits : railExits
      scan(pattern, sim.time, exits, (id, ride) => {
        atStop(local ? bus : rail, id, ride)
        if (round < 2)
          for (const [stop, t] of network.connections.get(id)!)
            if (ride.latest - t >= sim.time)
              atStop(next, stop, {
                cost: ride.cost + 120 + 1.7 * t,
                earliest: Math.max(sim.time, ride.earliest - t),
                latest: ride.latest - t,
              })
      })
    }
    if (!next.size) break
    transfers = next
  }
  for (const origin of origins) {
    let best = Infinity
    for (const [stop, walk] of network.walkRoutes(origin.id)) {
      const ready = sim.time + walk.seconds
      for (const ride of rail.get(stop) ?? [])
        if (ride.earliest <= ready && ready <= ride.latest)
          best = Math.min(best, ride.cost + 1.7 * walk.seconds)
      if (walk.metres <= radius('bus'))
        for (const ride of bus.get(stop) ?? [])
          if (ride.earliest <= ready && ready <= ride.latest)
            best = Math.min(best, ride.cost + 1.7 * walk.seconds)
    }
    if (Number.isFinite(best)) result.set(origin.id, best)
  }
  return result
}
