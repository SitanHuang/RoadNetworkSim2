import { type Trip, Random } from '../core/demand.ts'
import type { DrivewayForecast } from '../core/driveway-forecast.ts'
import type { TransitNetwork } from '../transit/network.ts'
import type { TransitState, Journey } from '../transit/model.ts'
import { drivingCost, planJourney } from '../transit/planner.ts'
import { choiceScale } from '../transit/walk-cost.ts'
import type { RegionalDemand } from './demand.ts'
import { booked, current, flow } from './history.ts'

interface Alternative {
  trip: Trip
  cost: number
  journey?: Journey
}

// Compare the full journeys together. A road to the airport and a train to
// the airport draw from the same seat inventory in each direction.
export function chooseConnection(
  region: RegionalDemand,
  network: TransitNetwork,
  state: TransitState,
  occupied: Record<number, number>,
  request: Trip,
  rng: Random,
  examined: Set<number>,
  waits?: DrivewayForecast,
) {
  const id = request.market!
  const report = current(state, id, request.start)
  report.requests++
  const inbound = request.source < 0
  const alternatives: Alternative[] = []
  let full = false
  const preferenceSeed = Math.floor(rng.draw() * 2 ** 32)
  for (const link of region.links.get(id) ?? []) {
    const trip = region.candidate(request, link, rng)
    const outside = 60 * link.minutes
    const sold =
      link.kind === 'air' &&
      booked(state, id, link.id, inbound, request.start) >= (link.seats ?? 1200)
    function offer(cost: number, journey?: Journey) {
      if (!Number.isFinite(cost) || cost <= 0) return
      if (sold) full = true
      else alternatives.push({ trip, cost: outside + cost, journey })
    }
    if (!trip.boundary) offer(drivingCost(network, trip, waits))
    if (link.kind === 'road' || !network.patterns.size) continue
    const journey = planJourney(
      network,
      state,
      occupied,
      trip,
      new Random(preferenceSeed),
      examined,
      waits,
    )
    if (journey) offer(journey.cost, journey)
  }
  if (!alternatives.length) {
    if (full) report.full++
    else report.unavailable++
    return
  }
  const best = Math.min(...alternatives.map((a) => a.cost))
  const weights = alternatives.map((a) => Math.exp((best - a.cost) / choiceScale))
  let draw = rng.draw() * weights.reduce((sum, w) => sum + w, 0)
  let winner = alternatives[0]
  for (const [i, weight] of weights.entries()) {
    draw -= weight
    if (draw <= 0) {
      winner = alternatives[i]
      break
    }
  }
  const stats = flow(report, winner.trip.marketLink!)
  if (inbound) stats.inbound++
  else stats.outbound++
  if (winner.journey) stats.transit++
  stats.cost += winner.cost
  const drive = Math.min(...alternatives.filter((a) => !a.journey).map((a) => a.cost))
  const transit = winner.journey
    ? winner
    : alternatives.filter((a) => a.journey).sort((a, b) => a.cost - b.cost)[0]
  return {
    ...winner,
    drive,
    proposal: transit?.journey && { ...transit.journey, cost: transit.cost },
    inboundBoundary: transit?.trip.boundary?.inbound,
  }
}
