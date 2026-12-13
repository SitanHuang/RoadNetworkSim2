import type { City, Use, Zone } from '../core/model.ts'
import { area } from '../core/geometry.ts'
import { densityPlan } from '../city/density.ts'
import {
  develops,
  growthBalance,
  growthTarget,
  marketAccess,
  type Market,
} from '../city/development.ts'
import { defaults } from '../city/growth.ts'
import { carDependence, type LandAccess } from './access.ts'

export const landUses = ['housing', 'office', 'retail', 'industry'] as const
export type LandUse = (typeof landUses)[number]
export type Suitability = Record<LandUse, number>
export type LandReading = LandAccess & {
  suitability: Suitability
  value: number
  bid: number
  pressure: number
  potential: number
}

// The weights are scenario parameters. A factor can increase the score for
// one use while contributing very little to another.
export const factors = {
  jobs: 'Employment',
  workers: 'Workforce',
  customers: 'Customers',
  retail: 'Shopping',
  services: 'Services',
  freight: 'Freight access',
  footfall: 'Foot traffic',
  carDependence: 'Car dependence',
  severance: 'Severance',
  noise: 'Road noise',
}
type Factor = keyof typeof factors
type Weights = Partial<Record<Factor, number>>
const weights: Record<LandUse, Weights> = {
  housing: { jobs: 55, retail: 20, services: 25, carDependence: -9, severance: -14, noise: -21 },
  office: {
    workers: 69,
    customers: 19,
    services: 12,
    carDependence: -12,
    severance: -10,
    noise: -8,
  },
  retail: {
    customers: 58,
    workers: 17,
    footfall: 25,
    carDependence: -7,
    severance: -14,
    noise: -4,
  },
  industry: { workers: 52, freight: 40, customers: 8, severance: -3, noise: -2 },
}
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const saturate = (x: number, scale: number) => x / (x + scale)

export function contributions(a: LandAccess, use: LandUse) {
  const values: Record<Factor, number> = {
    jobs: saturate(a.jobs, 1800),
    workers: saturate(a.workers, 1800),
    customers: saturate(a.customers, 3200),
    services: saturate(a.services, 1),
    retail: saturate(a.retail, 1),
    freight: a.freight,
    footfall: saturate(a.footfall, 5),
    carDependence: carDependence(a, use === 'housing'),
    severance: a.severance,
    noise: a.noise,
  }
  const w = weights[use]
  return (Object.keys(w) as Factor[]).map((key) => ({ key, points: values[key] * w[key]! }))
}

export function activeUse(zone: Zone): LandUse {
  return develops(zone.use) ? (zone.use as LandUse) : 'retail'
}

function score(a: LandAccess, use: LandUse) {
  const total = contributions(a, use).reduce((sum, f) => sum + f.points, 0)
  return Math.max(0, Math.min(100, total))
}

export function scoreLand(
  city: City,
  access: Map<number, LandAccess>,
  links: Map<number, number>,
  market?: Market,
) {
  const result = new Map<number, LandReading>()
  type Pool = { weight: number; bids: number }
  const pools = new Map<Use, Pool>()
  const unrestricted = new Map<Use, Pool>()
  function add(market: Map<Use, Pool>, use: Use, weight: number, bid: number) {
    const pool = market.get(use) ?? { weight: 0, bids: 0 }
    pool.weight += weight
    pool.bids += weight * bid
    market.set(use, pool)
  }
  let land = 0,
    weighted = 0
  const policy = { ...defaults(), market }
  const balance = growthBalance(city)
  for (const z of city.zones) {
    const a = access.get(z.id)!
    const suitability: Suitability = {
      housing: score(a, 'housing'),
      office: score(a, 'office'),
      retail: score(a, 'retail'),
      industry: score(a, 'industry'),
    }
    const current = suitability[activeUse(z)]
    const bid = Math.exp(current / 45)
    const value = 20 + current
    result.set(z.id, { ...a, suitability, bid, value, pressure: 0, potential: 0 })
    if (!develops(z.use)) continue
    const size = area(z.polygon)
    land += size
    weighted += size * value
    const weight = z.capacity * marketAccess(links.get(z.id) ?? 0, market)
    add(unrestricted, z.use, weight, bid)
    if (densityPlan(city, z) !== 'hold') add(pools, z.use, weight, bid)
  }
  // Normalise separately for each use. An extra office competes for tenants
  // with other offices, while housing demand remains in its own pool.
  for (const z of city.zones) {
    const r = result.get(z.id)!
    const density = densityPlan(city, z)
    const pool = pools.get(z.use)
    r.value = weighted ? (100 * r.value * land) / weighted : 100
    // Pressure estimates demand with all district holds lifted. Only
    // locations free to change occupancy compete for actual growth.
    const all = unrestricted.get(z.use)
    const pressureBid = all?.bids ? (r.bid * all.weight) / all.bids : 1
    r.bid = pool?.bids && density !== 'hold' ? (r.bid * pool.weight) / pool.bids : 1
    const raw = links.get(z.id) ?? 0
    const plan = growthTarget(
      z,
      policy,
      balance,
      raw,
      density === 'hold' ? undefined : density,
      pressureBid,
    )
    if (!plan) continue
    r.pressure = clamp(plan.target / z.capacity)
    if (
      density === 'hold' ||
      z.capacityLocked ||
      marketAccess(raw, market) < 0.8 ||
      r.pressure < 0.8
    )
      continue
    r.potential = Math.round((plan.limit - z.capacity) * r.pressure)
  }
  return result
}
