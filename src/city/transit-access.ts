import type { Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import type { Pattern } from '../transit/network.ts'
import { radius } from '../transit/network.ts'

export type ReachPlan = {
  legs: { line: number; from: number; to: number; direction: 1 | -1 }[]
  walk: number
  wait: number
  ride: number
  transfers: number
}

type Option = {
  cost: number
  earliest: number
  latest: number
  destination: number
  plan?: ReachPlan
  to?: number
}
type Ride = Option & { to: number }
type StopOptions = Map<number, Option[]>

function dominates(a: Option, b: Option, compareLegs: boolean) {
  if (a.cost > b.cost || a.earliest > b.earliest || a.latest < b.latest) return false
  if (!compareLegs || !a.plan || !b.plan) return true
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
      if (exit.plan?.legs.some((leg) => leg.line === line.id)) continue
      const firstArrival = start + offset + run
      const first = Math.ceil((exit.earliest - firstArrival) / line.headway)
      const last = Math.floor((exit.latest - firstArrival) / line.headway)
      const earliest = start + Math.max(first, 0) * line.headway
      const latest = Math.min(end, start + last * line.headway)
      if (earliest <= latest && latest + offset >= now) {
        const ride: Ride = {
          cost: exit.cost,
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
    for (const ride of rides) {
      rideTime(ride, run * (line.mode === 'bus' ? 1.15 : 1))
      if (step > sections) continue
      const latest = ride.latest + offset
      if (latest < now) continue
      const earliest = Math.max(now, ride.earliest + offset - line.headway)
      const from = stops[i - 1]
      if (ride.plan && (from === ride.to || from === ride.plan.legs.at(-1)?.to)) continue
      const wait = 0.9 * line.headway
      const board: Option = {
        cost: ride.cost + wait,
        earliest,
        latest,
        destination: ride.destination,
      }
      if (ride.plan) {
        const leg = { line: line.id, from, to: ride.to, direction: pattern.direction }
        board.plan = { ...ride.plan, wait: ride.plan.wait + wait, legs: [leg, ...ride.plan.legs] }
      }
      visit(from, board)
    }
  }
}

// One round for direct rides and two more for transfers. Walk costs and
// expected waits are generalised seconds, while windows use clock time.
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
  const railExits: StopOptions = new Map(),
    busExits: StopOptions = new Map()
  for (const [id, penalty] of penalties) {
    for (const [stop, walk] of network.walkRoutes(id)) {
      const seconds = 1.7 * walk.seconds
      const exit: Option = {
        cost: penalty + seconds,
        earliest: sim.time,
        latest: Infinity,
        destination: id,
      }
      if (plans) exit.plan = { legs: [], walk: seconds, wait: 0, ride: 0, transfers: 0 }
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
    for (const pattern of patterns) {
      const local = pattern.line.mode === 'bus'
      const exits = round ? transfers : local ? busExits : railExits
      scan(pattern, sim.time, exits, (id, ride) => {
        atStop(local ? bus : rail, id, ride)
        if (round === 2) return
        for (const [stop, t] of network.connections.get(id)!) {
          if (ride.latest - t < sim.time) continue
          const walk = 1.7 * t
          const transfer: Option = {
            cost: ride.cost + 120 + walk,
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
  for (const origin of origins) {
    let best = Infinity
    let plan: ReachPlan | undefined
    function consider(ride: Option, walk: number) {
      const ready = sim.time + walk
      if (ride.earliest > ready || ready > ride.latest) return
      const access = 1.7 * walk
      if (ride.cost + access >= best) return
      best = ride.cost + access
      winners?.set(origin.id, ride.destination)
      if (ride.plan) plan = { ...ride.plan, walk: ride.plan.walk + access }
    }
    for (const [stop, walk] of network.walkRoutes(origin.id)) {
      for (const ride of rail.get(stop) ?? []) consider(ride, walk.seconds)
      if (walk.metres <= radius('bus'))
        for (const ride of bus.get(stop) ?? []) consider(ride, walk.seconds)
    }
    if (plans && plan) plans.set(origin.id, plan)
    if (Number.isFinite(best)) result.set(origin.id, best)
  }
  return result
}
