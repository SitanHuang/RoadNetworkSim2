import { developmentBalance } from '../economy/markets.ts'
import { densityPlan } from './density.ts'
import type { Game } from './game.ts'
import type { Zone } from '../core/model.ts'
import { area } from '../core/geometry.ts'
import { marketAccess, growthTarget, projectedChange, phaseSeconds } from './development.ts'

export type GrowthMetric = 'forecast' | 'construction' | 'access' | 'density'

type District = {
  zone: Zone
  change: number
  access: number
  density: number
  progress: number
  plan: NonNullable<ReturnType<typeof growthTarget>>
}

export function developmentReport(game: Game) {
  const balance = developmentBalance(game)
  const residents = { count: balance.residents, capacity: 0, change: 0, target: 0 }
  const jobs = { count: balance.jobs, capacity: 0, change: 0, target: 0 }
  const districts: District[] = []
  let building = 0
  for (const zone of game.city.zones) {
    const access = game.access.get(zone.id) ?? 0
    const zoning = densityPlan(game.city, zone)
    const bid = game.land.readings.get(zone.id)?.bid
    const plan = growthTarget(zone, game.policy, balance, access, zoning, bid)
    if (!plan) continue
    const change = projectedChange(zone, game.policy, balance, access, zoning, bid)
    const total = zone.use === 'housing' ? residents : jobs
    total.capacity += zone.capacity
    total.change += change
    total.target += plan.target
    if (plan.status === 'building' || plan.status === 'restoring') building++
    const density = (10000 * zone.occupied) / Math.max(1, area(zone.polygon))
    const progress = Math.floor((100 * (zone.construction ?? 0)) / phaseSeconds)
    districts.push({
      zone,
      change,
      access: marketAccess(access, game.policy.market),
      density,
      progress,
      plan,
    })
  }
  return { residents, jobs, workers: balance.workers, districts, building }
}

function band(value: number, thresholds: number[]) {
  for (let i = 0; i < thresholds.length; i++) if (value < thresholds[i]) return i
  return thresholds.length
}

export function growthBand(district: District, metric: GrowthMetric) {
  const { zone, change, access, density, plan } = district
  if (metric === 'access') return band(access, [0.8, 0.9, 0.96])
  if (metric === 'density') return band(density, [30, 80, 150])
  if (metric === 'forecast')
    return band(zone.capacity ? change / zone.capacity : 0, [-0.02, -0.005, 0.005, 0.02, 0.05])
  switch (plan.status) {
    case 'restoring':
    case 'building':
      return 3
    case 'ceiling':
      return 2
    case 'access':
    case 'market':
    case 'competition':
    case 'balance':
    case 'occupancy':
    case 'debt':
      return 1
    default:
      return 0
  }
}
