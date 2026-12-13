import { Random, type Trip } from '../core/demand.ts'
import type { Zone } from '../core/model.ts'
import type { DrivewayForecast } from '../core/driveway-forecast.ts'
import { vehicleFor } from '../core/vehicles.ts'
import type { TransitState } from '../transit/model.ts'
import type { TransitNetwork } from '../transit/network.ts'
import { drivingEstimate, planJourney, preferences } from '../transit/planner.ts'
import { choiceScale } from '../transit/walk-cost.ts'
import { share, type Walking } from '../walk/system.ts'
import { availability, settings, type ChoiceMode } from './model.ts'
import type { MobilityState } from './state.ts'

export interface LocalTravel {
  walk: Walking
  mobility: MobilityState
}

// Calibrate the walk odds against an uncongested 30 km/h street trip.
// The distance curve already accounts for walking time.
export function walkingCost(metres: number, multiplier: number) {
  const p = share(metres) * Math.min(1, multiplier)
  const odds = (p * Math.max(1, multiplier)) / (1 - p)
  return 210 + metres / (30 / 3.6) - choiceScale * Math.log(odds)
}

// The five draws keep the same order in both plans of an experiment, even
// when one plan lacks a route. Independent Gumbel errors give logit shares.
function select(costs: Record<Exclude<ChoiceMode, 'unserved'>, number>, rng: Random) {
  let selected: ChoiceMode = 'unserved',
    best = Infinity
  for (const mode of ['car', 'taxi', 'walk', 'transit', 'parkRide'] as const) {
    const draw = rng.draw() + 0.5 / 2 ** 32
    const cost = costs[mode] + choiceScale * Math.log(-Math.log(draw))
    if (cost < best) {
      selected = mode
      best = cost
    }
  }
  return selected
}

function options(
  home: Zone,
  destination: Zone,
  local: LocalTravel,
  network: TransitNetwork,
  state: TransitState,
  occupied: Record<number, number>,
  trip: Trip,
  rng: Random | undefined,
  examined: Set<number>,
  waits?: DrivewayForecast,
) {
  const { walk, mobility } = local
  const { city } = network
  const config = settings(city)
  // Car access and preferences persist for a named person. Day-to-day
  // uncertainty still enters the final choice and taxi availability.
  const profile = trip.resident ? new Random(Math.imul(trip.resident, 0x9e3779b1) ^ home.id) : rng
  const carAvailable = (!rng && !city.mobility) || profile!.draw() * 100 < availability(city, home)
  const taxiAvailable = rng
    ? rng.draw() * 100 < config.taxiAccess
    : !!city.mobility && config.taxiAccess > 0
  const needsSpace = destination.use !== 'housing'
  const full =
    !!city.mobility &&
    carAvailable &&
    needsSpace &&
    mobility.occupied(destination.id) >= mobility.spaces(city, destination)
  const drive = carAvailable && !full ? drivingEstimate(network, trip, waits) : undefined
  const taxi = taxiAvailable
    ? drivingEstimate(network, { ...trip, vehicle: 'taxi' }, waits)
    : undefined
  const direct = walk.option(trip)
  const pref = preferences(profile)
  const journey = (access: 'walk' | 'park') =>
    planJourney(network, state, occupied, trip, undefined, examined, waits, access, pref)
  const transit = network.patterns.size ? journey('walk') : undefined
  const park =
    carAvailable && network.lots.length && network.patterns.size ? journey('park') : undefined
  const costs = {
    car: drive?.driving ?? Infinity,
    taxi: taxi ? taxi.driving + 60 * config.taxiMinutes : Infinity,
    walk: direct ? walkingCost(direct.metres, city.walk?.share ?? 1) : Infinity,
    transit: transit?.cost ?? Infinity,
    parkRide: park?.cost ?? Infinity,
  }
  return { costs, direct, drive, transit, park, carAvailable, full, needsSpace }
}

// Hold the resident's car access and preferences fixed across sites.
// Taxi supply enters the choice set in proportion to its availability.
export function destinationCost(
  local: LocalTravel,
  network: TransitNetwork,
  state: TransitState,
  occupied: Record<number, number>,
  trip: Trip,
  home: Zone,
  site: Zone,
) {
  const choice = options(home, site, local, network, state, occupied, trip, undefined, new Set())
  const { costs } = choice
  const best = Math.min(...Object.values(costs))
  if (!Number.isFinite(best)) return Infinity
  let terms = 0
  for (const [mode, cost] of Object.entries(costs)) {
    const weight = mode === 'taxi' ? settings(network.city).taxiAccess / 100 : 1
    terms += weight * Math.exp((best - cost) / choiceScale)
  }
  return best - choiceScale * Math.log(terms)
}

export function chooseLocal(
  local: LocalTravel,
  network: TransitNetwork,
  state: TransitState,
  occupied: Record<number, number>,
  trip: Trip,
  rng: Random,
  examined: Set<number>,
  waits?: DrivewayForecast,
) {
  const { walk, mobility } = local
  const source = network.endpoint(trip.source)
  const destination = network.endpoint(trip.destination)
  if (!source || !('use' in source) || !destination || !('use' in destination)) return
  const special = vehicleFor(trip.purpose, trip.trial?.vehicleDraw ?? rng.draw())
  if (special === 'bus' || special === 'service' || special === 'truck') {
    const road: Trip = { ...trip, vehicle: special }
    return { road, service: true }
  }
  const { costs, direct, drive, transit, park, carAvailable, full, needsSpace } = options(
    source.use === 'housing' ? source : destination,
    destination,
    local,
    network,
    state,
    occupied,
    trip,
    rng,
    examined,
    waits,
  )
  const mode = select(costs, rng)
  mobility.record(trip.source, trip.destination, mode, carAvailable, full)
  const trial = trip.trial?.passenger
  let road: Trip | undefined
  switch (mode) {
    case 'unserved':
      trial?.choose(mode)
      trial?.finish()
      break
    case 'walk':
      walk.start(trip, direct!)
      break
    case 'car':
    case 'taxi':
      road = { ...trip, vehicle: mode }
      trial?.choose(mode)
      if (mode === 'car' && needsSpace) {
        mobility.hold(destination.id)
        road.holdsParking = true
      }
  }
  const chosen = mode === 'transit' ? transit : mode === 'parkRide' ? park : undefined
  const proposal = chosen ?? (park && (!transit || park.cost < transit.cost) ? park : transit)
  return { road, chosen, proposal, drive, service: false }
}
