import type { DrivewayForecast } from '../core/driveway-forecast.ts'
import { parkingSeconds } from './walking.ts'
import { roadTime } from '../core/travel-time.ts'
import type { Random, Trip } from '../core/demand.ts'
import type { Zone } from '../core/model.ts'
import { bits } from '../core/vehicles.ts'
import { feeSeconds } from '../mobility/model.ts'
import { center, distance } from '../core/geometry.ts'
import type { Journey, Leg, TransitFrame, TransitState } from './model.ts'
import { accessCost, choiceScale } from './walk-cost.ts'
import { addReliability, reliabilityWeight } from './reliability.ts'
import { nextDeparture, walking } from './network.ts'
import type { Pattern, TransitNetwork } from './network.ts'

type TimedLeg = Leg & { wait?: number }
type PlannedJourney = Omit<Journey, 'legs'> & { legs: TimedLeg[] }
type Inspection = {
  access: 'walk' | 'park'
  serves: Map<number, Pattern[]>
  frame: TransitFrame
}
type Label = {
  cost: number
  reliability?: number
  arrival: number
  walk: number
  legs: TimedLeg[]
  parkingNode?: number
}

export function preferences(rng?: Random) {
  if (!rng) return { walk: 1.7, wait: 1.8, bus: 1.15, transfer: 120 }
  return {
    walk: 1.5 + 0.5 * rng.draw(),
    wait: 1.5 + rng.draw(),
    bus: 1 + 0.4 * rng.draw(),
    transfer: 120 + 180 * rng.draw(),
  }
}
type Preferences = ReturnType<typeof preferences>

function improve(labels: Map<number, Label>, stop: number, label: Label) {
  if ((labels.get(stop)?.cost ?? Infinity) > label.cost) labels.set(stop, label)
}

function drivingTime(network: TransitNetwork, trip: Trip, waits?: DrivewayForecast) {
  function option(seconds: number, curb = false, path?: number[]) {
    const entryDelay = curb && trip.entry && waits ? waits.estimate(trip.entry, trip.start) : 0
    return { seconds: seconds + entryDelay, entryDelay, path }
  }
  const { origin, target, entry, exit, vehicle = 'car' } = trip,
    { graph } = network
  const a = entry && graph.edges.get(entry.edge),
    b = exit && graph.edges.get(exit.edge)
  if ((!a && !graph.nodes.has(origin)) || (!b && !graph.nodes.has(target))) return option(Infinity)
  if ((a || b) && !(((a?.forbidden ?? 0) | (b?.forbidden ?? 0)) & bits[vehicle])) {
    if (a === b && a && entry && exit && entry.x + 6 < exit.x)
      return option((roadTime(graph, [a.id]) * (exit.x - entry.x)) / a.length, true)
    const path = graph.route(
      a?.to.id ?? origin,
      b?.to.id ?? target,
      0,
      a?.id ?? 0,
      b?.id ?? 0,
      vehicle,
    )
    if (path) {
      const skipped = a && entry ? (roadTime(graph, [a.id]) * entry.x) / a.length : 0
      const edges = a ? [a.id, ...path] : path
      return option(roadTime(graph, edges, { exit: b ? exit : undefined }) - skipped, !!a, edges)
    }
  }
  if (!graph.nodes.has(origin) || !graph.nodes.has(target)) return option(Infinity)
  const path = graph.route(origin, target, 0, 0, 0, vehicle)
  if (!path?.length && (entry || exit)) return option(Infinity)
  return option(path ? roadTime(graph, path) : Infinity, false, path)
}

export function districtParking(zone: Zone) {
  return zone.parkingSeconds ?? (zone.use === 'airport' ? 420 : 210)
}

function parkingCost(network: TransitNetwork, trip: Trip) {
  if (trip.vehicle === 'taxi') return 60
  if (trip.destination < 0) return 90
  const end = network.endpoint(trip.destination)
  if (!end || !('use' in end)) return 210
  if (network.city.mobility) return districtParking(end) + feeSeconds(network.city, end)
  if (trip.purpose === 'Work' && end.use === 'housing') {
    const origin = network.endpoint(trip.source)
    if (origin && 'use' in origin && origin.use === 'office') return districtParking(origin)
  }
  return districtParking(end)
}

export function drivingEstimate(network: TransitNetwork, trip: Trip, waits?: DrivewayForecast) {
  const { seconds, entryDelay } = drivingTime(network, trip, waits)
  return { driving: seconds + parkingCost(network, trip), entryDelay }
}

export function drivingCost(network: TransitNetwork, trip: Trip, waits?: DrivewayForecast) {
  const { seconds } = drivingTime(network, trip, waits)
  return seconds > 0 ? seconds + parkingCost(network, trip) : Infinity
}

// Compare the costs of the two alternatives without delaying actual arrivals.
export function transitShare(network: TransitNetwork, trip: Trip, journey: Journey) {
  return modeChoice(network, trip, journey).probability
}

export function modeChoice(
  network: TransitNetwork,
  trip: Trip,
  journey: Journey,
  waits?: DrivewayForecast,
) {
  const { driving, entryDelay } = drivingEstimate(network, trip, waits)
  return {
    driving,
    entryDelay,
    probability: 1 / (1 + Math.exp((journey.cost - driving) / choiceScale)),
  }
}

function parkingOptions(
  network: TransitNetwork,
  trip: Trip,
  occupied: Record<number, number>,
  pref: Preferences,
  waits?: DrivewayForecast,
  mode?: Inspection['access'],
) {
  const first = new Map<number, Label>()
  if (mode === 'walk' || !network.lots.length || trip.vehicle === 'taxi' || trip.commute)
    return first
  const destination = network.endpoint(trip.destination)
  if (
    trip.purpose === 'Work' &&
    destination &&
    'use' in destination &&
    destination.use === 'housing'
  )
    return first
  const origin = network.endpoint(trip.source)
  if (!origin) return first
  const start = 'polygon' in origin ? center(origin.polygon) : origin
  for (const lot of network.lots) {
    const node = network.nodes.get(lot.id)!
    if ((occupied[lot.id] ?? 0) >= lot.parking || node === trip.origin) continue
    if (distance(start, lot) > 7500) continue
    const { seconds: drive, path } = drivingTime(
      network,
      { ...trip, target: node, exit: undefined },
      waits,
    )
    if (!path?.length) continue
    // A district can have several entrances. Only the chosen curb or
    // destination junction establishes that the car has already arrived.
    if (trip.exit) {
      const exit = trip.exit
      if (
        path.some(
          (id, i) =>
            id === exit.edge && (i > 0 || trip.entry?.edge !== id || trip.entry.x < exit.x),
        )
      )
        continue
    } else if (
      !trip.boundary &&
      trip.destination < 0 &&
      path.some((id) => network.graph.edges.get(id)!.to.id === trip.target)
    )
      continue
    const walk =
      parkingSeconds +
      network.parkingAccess.get(lot.id)!.seconds +
      walking(distance(lot.entrance ?? lot, lot))
    improve(first, lot.id, {
      cost: drive + pref.walk * walk,
      arrival: trip.start + drive + walk,
      walk,
      legs: [],
      parkingNode: node,
    })
  }
  return first
}

function boarding(
  p: Pattern,
  index: number,
  label: Label,
  state: TransitState,
  pref: Preferences,
  frame?: TransitFrame,
) {
  const { line, offsets } = p,
    stop = p.stops[index]
  const dispatch = nextDeparture(line, label.arrival - offsets[index])
  const scheduled = dispatch + offsets[index]
  const wait = scheduled - label.arrival
  if (wait > line.headway + 1) return
  let ahead = frame?.directionQueues?.[line.id * p.direction]?.[stop] ?? 0
  const queue = state.queues[stop]
  if (!frame && queue)
    for (const r of queue) {
      const leg = r.legs[r.leg]
      if (leg.line === line.id && leg.direction === p.direction && r.ready <= scheduled) ahead++
    }
  const overflow = Math.floor(ahead / line.capacity) * line.headway
  // The next slot after a full vehicle may fall beyond the final dispatch.
  if (overflow && nextDeparture(line, dispatch + overflow) !== dispatch + overflow) return
  // Random arrivals see longer intervals more often. Weight observed
  // headways by their duration once there are enough intermediate calls.
  const c = (frame ?? state).counts[line.id]
  const regularity = c.gaps >= 4 && c.gapSum ? c.gapSquares / c.gapSum : 1
  const expected = line.headway < 600 ? (line.headway * Math.max(1, regularity)) / 2 : wait
  const penalty = label.legs.length ? pref.transfer : 0
  const leg: TimedLeg = {
    line: line.id,
    from: stop,
    to: stop,
    direction: p.direction,
    walk: label.walk,
  }
  if (frame) leg.wait = wait + overflow
  return {
    cost: label.cost + pref.wait * (expected + overflow) + penalty,
    reliability: label.reliability,
    arrival: scheduled + overflow,
    walk: 0,
    legs: [...label.legs, leg],
    parkingNode: label.parkingNode,
  }
}

// Resolve a return to the station where this commuter left the car.
// A missing lot, expired stay or impassable final drive rules it out.
function retrieve(network: TransitNetwork, state: TransitState, trip: Trip) {
  const match = trip.commute
  if (match?.mode !== 'park') return
  const { stop, until } = match
  if (until <= trip.start || !state.parked[stop]?.includes(until)) return
  const node = network.nodes.get(stop)
  const link = network.parkingAccess.get(stop)
  if (node === undefined || !link) return
  const platform = network.stops.get(stop)!
  const drive = drivingTime(network, { ...trip, origin: node, entry: undefined }).seconds
  if (!Number.isFinite(drive) || drive <= 0) return
  const walk =
    parkingSeconds + link.seconds + walking(distance(platform.entrance ?? platform, platform))
  return { pickup: { stop, until, node, target: trip.target }, walk, drive }
}

export function planJourney(
  network: TransitNetwork,
  state: TransitState,
  occupied: Record<number, number>,
  trip: Trip,
  rng?: Random,
  examined?: Set<number>,
  waits?: DrivewayForecast,
  access?: Inspection['access'],
  pref?: Preferences,
): Journey | undefined {
  return search(network, state, occupied, trip, undefined, rng, examined, waits, access, pref)
}

export function inspectJourney(
  network: TransitNetwork,
  state: TransitState,
  trip: Trip,
  inspection: Inspection,
) {
  return search(network, state, inspection.frame.parking, trip, inspection)
}

// One scan per direction per round. A label can board once per round.
// Keeping the lowest generalised cost at each stop bounds the search.
function search(
  network: TransitNetwork,
  state: TransitState,
  occupied: Record<number, number>,
  trip: Trip,
  inspection?: Inspection,
  rng?: Random,
  examined?: Set<number>,
  waits?: DrivewayForecast,
  access?: Inspection['access'],
  supplied?: Preferences,
): PlannedJourney | undefined {
  const mode = access ?? inspection?.access
  const { boundary } = trip
  const inbound = boundary?.inbound ? boundary : undefined
  if (inbound && mode === 'park') return
  const outbound = boundary?.inbound ? undefined : boundary
  if (boundary) {
    const line = network.lines.get(boundary.line)
    if (!line?.enabled || line.loop || line.mode === 'bus') return
    if (line.stops[0] !== boundary.stop && line.stops.at(-1) !== boundary.stop) return
  }
  const returnCar = retrieve(network, state, trip)
  if (trip.commute?.mode === 'park' && !returnCar) return
  const exits = returnCar || outbound ? undefined : network.walkRoutes(trip.destination, trip.exit)
  if (exits && !exits.size) return
  const approaches =
    inbound || mode === 'park' ? undefined : network.walkRoutes(trip.source, trip.entry)
  const pref = supplied ?? preferences(rng)
  const weight = reliabilityWeight(network.city)
  const serves = inspection?.serves ?? network.serves
  const parking = inbound
    ? new Map<number, Label>()
    : parkingOptions(network, trip, occupied, pref, waits, mode)
  let marked = new Map(parking)
  if (inbound) marked.set(inbound.stop, { cost: 0, arrival: trip.start, walk: 0, legs: [] })
  for (const [stop, link] of approaches ?? []) {
    // The mode of the first ride determines the walk cost at boarding.
    marked.set(stop, { cost: 0, arrival: trip.start + link.seconds, walk: link.seconds, legs: [] })
  }
  // A remote boarding followed by a walk back to a nearby destination
  // can otherwise appear as the only transit option on a short trip.
  function longerThanWalking(onboard: Label, stop: number) {
    if (boundary || returnCar || onboard.parkingNode) return false
    const a = approaches!.get(onboard.legs[0].from)!
    const b = exits!.get(stop)!
    return !!network.foot.route(a.points[0], b.points[0], Math.min(4000, a.metres + b.metres))
  }

  let best: PlannedJourney | undefined
  for (let round = 0; round < 3 && marked.size; round++) {
    const patterns = new Set<Pattern>()
    for (const id of marked.keys()) for (const p of serves.get(id) ?? []) patterns.add(p)
    const next = new Map<number, Label>()
    for (const p of patterns) {
      const { stops, line } = p
      const variance = weight ? (inspection?.frame ?? state).counts[line.id].variance : undefined
      if (!round && inbound && (line.id !== inbound.line || stops[0] !== inbound.stop)) continue
      // The outbound line must be ridden through to its terminal. A transfer
      // off this line would require a second boarding of the same service.
      const terminal = outbound?.line === line.id ? outbound.stop : undefined
      if (terminal !== undefined && stops.at(-1) !== terminal) continue
      let onboard: Label | undefined
      // A second pass allows alighting past the first stop without an
      // extra boarding. No ride can improve by returning to its origin.
      const sections = stops.length - 1
      for (let i = 0; i <= (line.loop ? 2 * sections - 1 : sections); i++) {
        const id = stops[i > sections ? i - sections : i]
        if (onboard) {
          const leg = onboard.legs.at(-1)!
          if (leg.from === id) break
          leg.to = id
          const section = (i - 1) % sections
          const run = p.duration[section]
          onboard.arrival += run
          onboard.cost += run * (line.mode === 'bus' ? pref.bus : 1)
          const error = variance?.[p.direction * (section + 1)]
          if (error) addReliability(onboard, error, weight)
          let egress = exits?.get(id)?.seconds ?? Infinity
          if (id === terminal) egress = 0
          if (
            returnCar?.pickup.stop === id &&
            onboard.arrival + returnCar.walk < returnCar.pickup.until
          )
            egress = returnCar.walk
          const cost =
            onboard.cost +
            (returnCar
              ? egress * pref.walk + returnCar.drive
              : accessCost(egress, line.mode, pref.walk))
          if (cost < (best?.cost ?? Infinity) && !longerThanWalking(onboard, id)) {
            best = {
              legs: onboard.legs.map((l) => ({ ...l })),
              egress,
              cost,
            }
            if (returnCar) best.pickup = returnCar.pickup
            if (onboard.reliability) best.reliability = onboard.reliability
            if (onboard.parkingNode) best.parkingNode = onboard.parkingNode
          }
          if (terminal === undefined && round < 2 && onboard.cost < (best?.cost ?? Infinity)) {
            for (const [other, walk] of network.connections.get(id)!) {
              improve(next, other, {
                arrival: onboard.arrival + walk,
                cost: onboard.cost + pref.walk * walk,
                reliability: onboard.reliability,
                walk,
                legs: onboard.legs.map((l) => ({ ...l })),
                parkingNode: onboard.parkingNode,
              })
            }
          }
          const dwell = p.offsets[section + 1] - p.offsets[section] - run
          onboard.arrival += dwell
          onboard.cost += dwell
        }
        if (i >= sections) {
          if (!onboard) break
          continue
        }
        const label = marked.get(id)
        if (!label || label.legs.some((l) => l.line === line.id)) continue
        if (!round && !label.parkingNode) label.cost = accessCost(label.walk, line.mode, pref.walk)
        const park = !round && !label.parkingNode ? parking.get(id) : undefined
        // A walk and a drive to the same platform can catch different trains.
        for (const option of park ? [label, park] : [label]) {
          const board = boarding(p, i, option, state, pref, inspection?.frame)
          if (board) examined?.add(line.id)
          if (board && board.cost < (onboard?.cost ?? Infinity)) onboard = board
        }
      }
    }
    marked = next
  }
  return best
}
