import { roadTime } from '../core/travel-time.ts'
import type { Random, Trip } from '../core/demand.ts'
import type { Zone } from '../core/model.ts'
import { bits } from '../core/vehicles.ts'
import { center, distance } from '../core/geometry.ts'
import type { Journey, Leg, TransitState } from './model.ts'
import { nextDeparture, radius, walking } from './network.ts'
import type { Pattern, TransitNetwork } from './network.ts'

type Label = {
  cost: number
  arrival: number
  walk: number
  legs: Leg[]
  parkingNode?: number
}

function preferences(rng?: Random) {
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

function drivingTime(network: TransitNetwork, trip: Trip) {
  const { origin, target, entry, exit, vehicle = 'car' } = trip,
    { graph } = network
  const a = entry && graph.edges.get(entry.edge),
    b = exit && graph.edges.get(exit.edge)
  if (!graph.nodes.has(origin) || !graph.nodes.has(target)) return Infinity
  if ((a || b) && !(((a?.forbidden ?? 0) | (b?.forbidden ?? 0)) & bits[vehicle])) {
    if (a === b && a && entry && exit && entry.x + 6 < exit.x)
      return (roadTime(graph, [a.id]) * (exit.x - entry.x)) / a.length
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
      return roadTime(graph, a ? [a.id, ...path] : path, { exit: b ? exit : undefined }) - skipped
    }
  }
  const path = graph.route(origin, target, 0, 0, 0, vehicle)
  return path ? roadTime(graph, path) : Infinity
}

export function districtParking(zone: Zone) {
  return zone.parkingSeconds ?? (zone.use === 'airport' ? 420 : 210)
}

function parkingCost(network: TransitNetwork, trip: Trip) {
  if (trip.vehicle === 'taxi') return 60
  if (trip.destination < 0) return 90
  const end = network.endpoint(trip.destination)
  if (!end || !('use' in end)) return 210
  return districtParking(end)
}

// Compare the costs of the two alternatives without delaying actual arrivals.
export function transitShare(network: TransitNetwork, trip: Trip, journey: Journey) {
  return modeChoice(network, trip, journey).probability
}

export function modeChoice(network: TransitNetwork, trip: Trip, journey: Journey) {
  const driving = drivingTime(network, trip) + parkingCost(network, trip)
  return { driving, probability: 1 / (1 + Math.exp((journey.cost - driving) / 270)) }
}

function access(
  network: TransitNetwork,
  trip: Trip,
  occupied: Record<number, number>,
  pref: Preferences,
) {
  const first = new Map<number, Label>()
  for (const [id, link] of network.walkRoutes(trip.source, trip.entry)) {
    const walk = link.seconds
    improve(first, id, { cost: pref.walk * walk, arrival: trip.start + walk, walk, legs: [] })
  }
  if (!network.lots.length || trip.vehicle === 'taxi') return first
  const origin = network.endpoint(trip.source)
  if (!origin) return first
  const start = 'polygon' in origin ? center(origin.polygon) : origin
  for (const lot of network.lots) {
    const node = network.nodes.get(lot.id)!
    if ((occupied[lot.id] ?? 0) >= lot.parking || node === trip.origin || first.has(lot.id))
      continue
    if (distance(start, lot) > 7500) continue
    const drive = drivingTime(network, { ...trip, target: node, exit: undefined })
    const walk =
      90 + network.parkingAccess.get(lot.id)!.seconds + walking(distance(lot.entrance ?? lot, lot))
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

function boarding(p: Pattern, index: number, label: Label, state: TransitState, pref: Preferences) {
  const { line, offsets } = p,
    stop = p.stops[index]
  const scheduled = nextDeparture(line, label.arrival - offsets[index]) + offsets[index]
  const wait = scheduled - label.arrival
  if (wait > line.headway + 1) return
  let ahead = 0
  const queue = state.queues[stop]
  if (queue)
    for (const r of queue) {
      const leg = r.legs[r.leg]
      if (leg.line === line.id && leg.direction === p.direction && r.ready <= scheduled) ahead++
    }
  const overflow = Math.floor(ahead / line.capacity) * line.headway
  // Random arrivals see longer intervals more often. Weight observed
  // headways by their duration once there are enough intermediate calls.
  const c = state.counts[line.id]
  const regularity = c.gaps >= 4 && c.gapSum ? c.gapSquares / c.gapSum : 1
  const expected = line.headway < 600 ? (line.headway * Math.max(1, regularity)) / 2 : wait
  const penalty = label.legs.length ? pref.transfer : 0
  const leg: Leg = { line: line.id, from: stop, to: stop, direction: p.direction, walk: label.walk }
  return {
    cost: label.cost + pref.wait * (expected + overflow) + penalty,
    arrival: scheduled + overflow,
    walk: 0,
    legs: [...label.legs, leg],
    parkingNode: label.parkingNode,
  }
}

// One scan per direction per round. A label can board once per round.
// Keeping the lowest generalised cost at each stop bounds the search.
export function planJourney(
  network: TransitNetwork,
  state: TransitState,
  occupied: Record<number, number>,
  trip: Trip,
  rng?: Random,
  examined?: Set<number>,
): Journey | undefined {
  const exits = network.walkRoutes(trip.destination, trip.exit)
  if (!exits.size) return
  const approaches = network.walkRoutes(trip.source, trip.entry)
  const pref = preferences(rng)
  let marked = access(network, trip, occupied, pref)
  let best: Journey | undefined
  for (let round = 0; round < 3 && marked.size; round++) {
    const patterns = new Set<Pattern>()
    for (const id of marked.keys()) for (const p of network.serves.get(id) ?? []) patterns.add(p)
    const next = new Map<number, Label>()
    for (const p of patterns) {
      const { stops, line } = p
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
          const gap = exits.get(id)
          const egress = gap && gap.metres <= radius(line.mode) ? gap.seconds : Infinity
          if (onboard.cost + egress * pref.walk < (best?.cost ?? Infinity)) {
            best = {
              legs: onboard.legs.map((l) => ({ ...l })),
              egress,
              cost: onboard.cost + egress * pref.walk,
            }
            if (onboard.parkingNode) best.parkingNode = onboard.parkingNode
          }
          if (round < 2 && onboard.cost < (best?.cost ?? Infinity)) {
            for (const [other, walk] of network.connections.get(id)!) {
              improve(next, other, {
                arrival: onboard.arrival + walk,
                cost: onboard.cost + pref.walk * walk,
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
        if (!round && !label.parkingNode && approaches.get(id)!.metres > radius(line.mode)) continue
        const board = boarding(p, i, label, state, pref)
        if (board) examined?.add(line.id)
        if (board && board.cost < (onboard?.cost ?? Infinity)) onboard = board
      }
    }
    marked = next
  }
  return best
}
