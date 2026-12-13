import type { Game } from '../city/game.ts'
import type { Zone } from '../core/model.ts'
import { area } from '../core/geometry.ts'
import { develops, workerShare } from '../city/development.ts'
import type { LandReading } from './valuation.ts'

export function daytimePopulation(zone: Zone) {
  if (zone.use === 'housing') return (1 - workerShare) * zone.occupied
  return develops(zone.use) ? zone.occupied : 0
}

export function districtStudies(game: Game) {
  const members = new Map<number, Zone[]>()
  for (const z of game.city.zones) {
    const id = game.sim.districtTrips.districtFor(z.id)
    if (id === undefined) continue
    const list = members.get(id) ?? []
    list.push(z)
    members.set(id, list)
  }
  return (game.city.districts ?? []).map((d) => ({
    district: d,
    study: districtLand(members.get(d.id) ?? [], game.land.readings),
  }))
}

export function districtLand(zones: Zone[], readings: Map<number, LandReading>) {
  let land = 0,
    value = 0,
    pressure = 0,
    homes = 0,
    jobs = 0,
    jobs30 = 0,
    workers45 = 0,
    dependence = 0,
    noise = 0
  let vacantHomes = 0,
    vacantJobs = 0,
    potentialHomes = 0,
    potentialJobs = 0,
    daytime = 0,
    abandoned = 0
  for (const z of zones) {
    if (!develops(z.use)) continue
    daytime += daytimePopulation(z)
    if (z.abandoned) abandoned++
    const vacant = z.capacity - z.occupied
    if (z.use === 'housing') vacantHomes += vacant
    else vacantJobs += vacant
    const r = readings.get(z.id)
    if (!r) continue
    const size = area(z.polygon)
    land += size
    value += r.value * size
    pressure += r.pressure * size
    if (z.use === 'housing') {
      homes += z.occupied
      jobs30 += r.jobs30 * z.occupied
      dependence += r.carDependence * z.occupied
      noise += r.noise * z.occupied
      potentialHomes += r.potential
    } else {
      jobs += z.occupied
      workers45 += r.workers45 * z.occupied
      potentialJobs += r.potential
    }
  }
  return {
    daytime,
    vacantHomes,
    vacantJobs,
    potentialHomes,
    potentialJobs,
    abandoned,
    value: land ? value / land : undefined,
    pressure: land ? pressure / land : undefined,
    jobs30: homes ? jobs30 / homes : undefined,
    workers45: jobs ? workers45 / jobs : undefined,
    dependence: homes ? dependence / homes : undefined,
    noise: homes ? noise / homes : undefined,
  }
}
