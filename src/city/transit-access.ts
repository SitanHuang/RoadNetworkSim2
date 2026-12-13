import type { Point, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Pattern } from '../transit/network.ts'
import type { Mode } from '../transit/model.ts'
import { walking } from '../transit/network.ts'
import { accessCost } from '../transit/walk-cost.ts'
import { addReliability, reliabilityWeight } from '../transit/reliability.ts'

export type ReachPlan = {
  legs: { line: number; from: number; to: number; direction: 1 | -1 }[]
  walk: number
  accessMetres: number
  egressMetres: number
  accessPoint?: Point
  egressPoint?: Point
  wait: number
  ride: number
  reliability?: number
  transfers: number
}

type Option = {
  cost: number
  reliability?: number
  earliest: number
  latest: number
  destination: number
  finalLine?: number
  plan?: ReachPlan
  to?: number
}
type Ride = Option & { to: number }
type StopOptions = Map<number, Option[]>

function dominates(a: Option, b: Option, compareLegs: boolean) {
  if (a.finalLine !== b.finalLine) return false
  if (a.cost > b.cost || a.earliest > b.earliest || a.latest < b.latest) return false
  if (!a.plan || !b.plan) return true
  // A longer final walk can rule out a ride when walking directly is shorter.
  if (a.plan.egressMetres > b.plan.egressMetres) return false
  if (!compareLegs) return true
  // The next feeder may need a line already used by the cheaper trip.
  // Keep alternatives with different lines or final platforms until boarding.
  const x = a.plan.legs,
    y = b.plan.legs
  return (
    a.to === b.to &&
    x.at(-1)?.to === y.at(-1)?.to &&
    x.length === y.length &&
    x.every((leg, i) => leg.line === y[i].line)
  )
}

function retain<T extends Option>(options: T[], candidate: T, compareLegs: boolean) {
  // A slower service may still be available after the faster one closes.
  if (options.some((o) => dominates(o, candidate, compareLegs))) return
  for (let i = options.length - 1; i >= 0; i--)
    if (dominates(candidate, options[i], compareLegs)) options.splice(i, 1)
  options.push(candidate)
}

function atStop(labels: StopOptions, id: number, candidate: Option, compareLegs = false) {
  const options = labels.get(id)
  if (options) retain(options, candidate, compareLegs)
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

function rideTime(ride: Ride, seconds: number) {
  ride.cost += seconds
  if (ride.plan) ride.plan.ride += seconds
}

// During a ride the time window refers to dispatch from the first stop.
// At a platform it refers to the time a passenger can be ready to board.
function scan(
  pattern: Pattern,
  now: number,
  exits: StopOptions,
  weight: number,
  variance: Record<number, number> | undefined,
  visit: (id: number, option: Option) => void,
) {
  const { line, stops, offsets, duration } = pattern
  const { start, end } = departures(pattern, now)
  const sections = duration.length
  const rides: Ride[] = []
  for (let step = line.loop ? 2 * sections : sections; step > 0; step--) {
    // On a circuit the second lap supplies exits beyond the first stop.
    const i = step > sections ? step - sections : step
    const offset = offsets[i - 1] + (step > sections ? offsets[sections] : 0)
    const run = duration[i - 1]
    const dwell = offsets[i] - offsets[i - 1] - run
    for (const ride of rides) rideTime(ride, dwell)
    for (const exit of exits.get(stops[i]) ?? []) {
      // At a regional terminal the last ride must use the linked service.
      if (exit.finalLine !== undefined && exit.finalLine !== line.id) continue
      if (exit.plan?.legs.some((leg) => leg.line === line.id)) continue
      const firstArrival = start + offset + run
      const first = Math.ceil((exit.earliest - firstArrival) / line.headway)
      const last = Math.floor((exit.latest - firstArrival) / line.headway)
      const earliest = start + Math.max(first, 0) * line.headway
      const latest = Math.min(end, start + last * line.headway)
      if (earliest <= latest && latest + offset >= now) {
        const ride: Ride = {
          cost: exit.cost,
          reliability: exit.reliability,
          earliest,
          latest,
          destination: exit.destination,
          to: stops[i],
        }
        // The scan adds running time in place. Keep the onward trip and
        // previously visited boarding stops independent of that accumulator.
        if (exit.plan) ride.plan = { ...exit.plan }
        retain(rides, ride, true)
      }
    }
    const error = variance?.[pattern.direction * i]
    for (const ride of rides) {
      rideTime(ride, run * (line.mode === 'bus' ? 1.15 : 1))
      if (error) addReliability(ride, error, weight)
      if (step > sections) continue
      const latest = ride.latest + offset
      if (latest < now) continue
      const earliest = Math.max(now, ride.earliest + offset - line.headway)
      const from = stops[i - 1]
      if (ride.plan && (from === ride.to || from === ride.plan.legs.at(-1)?.to)) continue
      const wait = 0.9 * line.headway
      const board: Option = {
        cost: ride.cost + wait,
        reliability: ride.reliability,
        earliest,
        latest,
        destination: ride.destination,
      }
      if (ride.plan) {
        const leg = { line: line.id, from, to: ride.to, direction: pattern.direction }
        board.plan = { ...ride.plan, wait: ride.plan.wait + wait, legs: [leg, ...ride.plan.legs] }
        if (ride.reliability) board.plan.reliability = ride.reliability
      }
      visit(from, board)
    }
  }
}

type Platforms = Map<number, { metres: number }>
type Destination = {
  id: number
  penalty: number
  walks: Platforms
  point?: Point
  finalLine?: number
}
export type TransitGap = 'from' | 'to' | 'unavailable' | 'shorter'

function byMode(): Record<Mode, StopOptions> {
  return { bus: new Map(), metro: new Map(), rail: new Map() }
}

// One round for direct rides and two more for transfers. Walk costs and
// expected waits are generalised seconds, while windows use clock time.
export function transitTo(
  sim: Simulation,
  patterns: Pattern[],
  destinations: Destination[],
  detailed: boolean,
) {
  const network = sim.transit.network
  const weight = reliabilityWeight(network.city)
  const counts = weight ? sim.transit.lineCounts : undefined
  const exits = byMode()
  const served = new Map<number, Set<Mode>>()
  for (const { line, stops } of patterns)
    for (const stop of stops) {
      if (!served.has(stop)) served.set(stop, new Set())
      served.get(stop)!.add(line.mode)
    }
  let hasExit = false
  for (const { id, penalty, walks, point, finalLine } of destinations) {
    for (const [stop, walk] of walks) {
      const modes = served.get(stop)
      if (!modes) continue
      hasExit = true
      for (const mode of modes) {
        const seconds = accessCost(walking(walk.metres), mode)
        const exit: Option = {
          cost: penalty + seconds,
          earliest: sim.time,
          latest: Infinity,
          destination: id,
          finalLine,
        }
        if (detailed)
          exit.plan = {
            legs: [],
            walk: seconds,
            accessMetres: 0,
            egressMetres: walk.metres,
            egressPoint: point,
            wait: 0,
            ride: 0,
            transfers: 0,
          }
        atStop(exits[mode], stop, exit)
      }
    }
  }

  const boarding = byMode()
  let transfers: StopOptions = new Map()
  for (let round = 0; hasExit && round < 3; round++) {
    const next: StopOptions = new Map()
    for (const pattern of patterns) {
      const mode = pattern.line.mode
      const variance = counts?.[pattern.line.id]?.variance
      scan(pattern, sim.time, round ? transfers : exits[mode], weight, variance, (id, ride) => {
        atStop(boarding[mode], id, ride)
        if (round === 2) return
        for (const [stop, t] of network.connections.get(id)!) {
          if (ride.latest - t < sim.time) continue
          const walk = 1.7 * t
          const transfer: Option = {
            cost: ride.cost + 120 + walk,
            reliability: ride.reliability,
            earliest: Math.max(sim.time, ride.earliest - t),
            latest: ride.latest - t,
            destination: ride.destination,
          }
          if (ride.plan)
            transfer.plan = {
              ...ride.plan,
              walk: ride.plan.walk + walk,
              transfers: ride.plan.transfers + 120,
            }
          atStop(next, stop, transfer, true)
        }
      })
    }
    if (!next.size) break
    transfers = next
  }

  return (walks: Platforms, direct = Infinity) => {
    let best: { cost: number; destination: number; plan?: ReachPlan } | undefined
    let gap: TransitGap = hasExit ? 'from' : 'to'
    for (const [stop, walk] of walks) {
      const modes = served.get(stop)
      if (!modes) continue
      if (gap === 'from') gap = 'unavailable'
      const seconds = walking(walk.metres)
      const ready = sim.time + seconds
      for (const mode of modes) {
        const rides = boarding[mode].get(stop)
        if (!rides) continue
        const access = accessCost(seconds, mode)
        for (const ride of rides) {
          if (ride.earliest > ready || ready > ride.latest) continue
          if (ride.plan && ride.plan.egressMetres + walk.metres >= direct) {
            gap = 'shorter'
            continue
          }
          const cost = ride.cost + access
          if (best && cost >= best.cost) continue
          best = { cost, destination: ride.destination }
          if (ride.plan)
            best.plan = { ...ride.plan, walk: ride.plan.walk + access, accessMetres: walk.metres }
        }
      }
    }
    return { best, gap }
  }
}

// Growth compares multiple destinations at once, with one representative
// approach per district and station. Detailed reports use individual entrances.
export function transitTimes(
  sim: Simulation,
  penalties: Map<number, number>,
  origins: Zone[],
  patterns: Pattern[],
  plans?: Map<number, ReachPlan>,
  winners?: Map<number, number>,
) {
  const network = sim.transit.network
  const result = new Map<number, number>()
  if (!patterns.length) return result
  const destinations = Array.from(penalties, ([id, penalty]) => ({
    id,
    penalty,
    walks: network.walkRoutes(id),
  }))
  const find = transitTo(sim, patterns, destinations, !!plans)
  for (const { id } of origins) {
    const { best } = find(network.walkRoutes(id))
    if (!best) continue
    winners?.set(id, best.destination)
    if (best.plan) plans?.set(id, best.plan)
    result.set(id, best.cost)
  }
  return result
}
