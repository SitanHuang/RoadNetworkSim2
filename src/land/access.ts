import { develops, workerShare } from '../city/development.ts'
import { rides } from './rides.ts'
import type { City, Point, Zone } from '../core/model.ts'
import type { Simulation } from '../core/simulation.ts'
import { availability } from '../mobility/model.ts'
import { driving } from './driving.ts'
import { surroundings } from './surroundings.ts'

export interface LandAccess {
  loadingPoints?: number[]
  loadingPoint?: number
  supplierAccess?: number
  importAccess?: number
  gateway?: number
  freightOrigin?: number
  freightTarget?: number
  handling?: number
  freightPath?: number[]
  bottleneck?: { road: number; seconds: number }
  jobs: number
  workers: number
  customers: number
  carFreeJobs: number
  carFreeWorkers: number
  carFreeCustomers: number
  jobs30: number
  workers45: number
  services: number
  retail: number
  freight: number
  noise: number
  severance: number
  footfall: number
  carDependence: number
}

type Opportunity = { jobs: number; services: number; retail: number; residents: number }

// Select the midpoint of each equal-mass interval, in geographic order.
// An unusually large site may represent several intervals. Preserve its
// combined weight while searching the network only once.
function samples(zones: Zone[], centres: Point[], quick: boolean) {
  const order = zones
    .map((_, i) => i)
    .sort(
      (a, b) =>
        centres[a].x - centres[b].x || centres[a].y - centres[b].y || zones[a].id - zones[b].id,
    )
  const selected = new Map<number, Opportunity>()
  function add(i: number, key: keyof Opportunity, mass: number) {
    if (!selected.has(i)) selected.set(i, { jobs: 0, retail: 0, services: 0, residents: 0 })
    selected.get(i)![key] += mass
  }
  function sample(key: keyof Opportunity, weight: (zone: Zone) => number, n: number) {
    const sites = order.filter((i) => weight(zones[i]) > 0)
    if (sites.length <= n) {
      for (const i of sites) add(i, key, weight(zones[i]))
      return
    }
    const scale = sites.reduce((total, i) => total + weight(zones[i]), 0) / n
    let cumulative = 0,
      k = 0
    for (const i of sites) {
      cumulative += weight(zones[i])
      while (k < n && (k + 0.5) * scale <= cumulative) {
        add(i, key, scale)
        k++
      }
    }
  }
  const site = (z: Zone) => Math.pow(Math.min(z.occupied / 1000, 1), 0.15)
  sample('jobs', (z) => (z.use !== 'housing' && develops(z.use) ? z.occupied : 0), quick ? 2 : 8)
  sample('residents', (z) => (z.use === 'housing' ? z.occupied : 0), quick ? 2 : 8)
  sample('retail', (z) => (z.use === 'retail' ? site(z) : 0), quick ? 1 : 4)
  sample('services', (z) => (!develops(z.use) ? site(z) : 0), quick ? 1 : 4)
  return selected
}

function decay(seconds: number) {
  return Math.exp(-seconds / 1200)
}

export function carDependence(a: LandAccess, housing: boolean) {
  const access = housing ? a.jobs : a.customers
  const free = housing ? a.carFreeJobs : a.carFreeCustomers
  return access ? Math.max(0, 1 - free / access) : 0
}

export function landAccess(city: City, sim: Simulation, quick = false): Map<number, LandAccess> {
  const { zones } = city
  const local = surroundings(city, sim)
  const roads = driving(city, sim)
  const selected = samples(zones, local.centres, quick)
  const transit = rides(sim)
  const carShare = zones.map((z) => (city.mobility ? availability(city, z) / 100 : 1))
  const values: LandAccess[] = zones.map((z, i) => ({
    jobs: 0,
    workers: 0,
    customers: 0,
    carFreeJobs: 0,
    carFreeWorkers: 0,
    carFreeCustomers: 0,
    jobs30: 0,
    workers45: 0,
    services: 0,
    retail: 0,
    ...roads.exportRoute(z),
    freight: decay(roads.freight(z)),
    noise: local.noise[i],
    severance: local.severance[i],
    footfall: local.footfall[i],
    carDependence: 0,
  }))
  for (const [i, z] of zones.entries()) {
    const gates = roads.loadingPoints.get(z.id)
    if (gates) values[i].loadingPoints = gates
    const delivery = roads.deliveries(z)
    if (delivery) {
      if (delivery.loadingPoint) values[i].loadingPoint = delivery.loadingPoint
      values[i].supplierAccess = decay(delivery.local)
      values[i].importAccess = decay(delivery.imported)
    }
  }
  const walking = city.walk?.enabled && (city.walk.share ?? 1) > 0
  for (const [i, sample] of selected) {
    const inbound = sample.residents > 0
    const car = roads.car(i, inbound)
    const scheduled = transit?.(i, inbound)
    const walk = walking ? local.walkTimes(i) : undefined
    for (let j = 0; j < zones.length; j++) {
      const result = values[j]
      const share = carShare[inbound ? i : j]
      const free = i === j ? 0 : Math.min(scheduled?.[j] ?? Infinity, walk?.[j] ?? Infinity)
      const best = Math.min(free, car(j))
      const weight = share * decay(best) + (1 - share) * decay(free)
      if (inbound) {
        result.customers += weight * sample.residents
        result.carFreeCustomers += decay(free) * sample.residents
        result.workers45 +=
          sample.residents * workerShare * (free <= 2700 ? 1 : best <= 2700 ? share : 0)
      } else {
        result.jobs += weight * sample.jobs
        result.carFreeJobs += decay(free) * sample.jobs
        result.jobs30 += sample.jobs * (free <= 1800 ? 1 : best <= 1800 ? share : 0)
        result.services += weight * sample.services
        result.retail += weight * sample.retail
      }
    }
  }
  const result = new Map<number, LandAccess>()
  for (const [i, z] of zones.entries()) {
    const a = values[i]
    a.workers = a.customers * workerShare
    a.carFreeWorkers = a.carFreeCustomers * workerShare
    a.carDependence = carDependence(a, z.use === 'housing')
    result.set(z.id, a)
  }
  return result
}
