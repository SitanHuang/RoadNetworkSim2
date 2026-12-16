import { business } from '../economy/enterprise.ts'
import { densities, type DensityPlan } from './density.ts'
import type { City, Use, Zone } from '../core/model.ts'
import { area } from '../core/geometry.ts'
import type { Policy } from './growth.ts'

export const workerShare = 0.55
export const initialJobs = 100
export const phaseSeconds = 86400
const occupancyTime = 2 * phaseSeconds
const minimumFill = 0.8

export type Market = 'local' | 'city' | 'regional'

// Choose a response that reaches 80% at the selected equivalent trip
// time. Keep the original exponential score for local development.
function response(minutes: number) {
  return (1 / minimumFill - 1) / Math.expm1(minutes / 20)
}

const coefficients = { city: response(10), regional: response(15) }

export function marketAccess(access: number, market?: Market) {
  if (!market || market === 'local') return access
  return access === 0 ? 0 : 1 / (1 + (coefficients[market] * (1 - access)) / access)
}

// Gross floor area per resident or job in square metres. The three floor
// area ratios are scenario settings for increasing levels of access.
export const floorSpace: Partial<Record<Use, { perPlace: number; ratios: number[] }>> = {
  housing: { perPlace: 33.7, ratios: [0.4, 0.8, 1.2] },
  office: { perPlace: 15, ratios: [0.4, 0.8, 1.2] },
  retail: { perPlace: 21.9, ratios: [0.25, 0.5, 0.75] },
  industry: { perPlace: 36, ratios: [0.25, 0.5, 0.75] },
}

export function develops(use: Use) {
  return !!floorSpace[use]
}

export function growthBalance(city: City) {
  let residents = 0,
    jobs = 0
  for (const zone of city.zones) {
    if (zone.use === 'housing') residents += zone.occupied
    else if (develops(zone.use)) jobs += zone.occupied
  }
  // The same small starting allowance on both sides lets the first blocks
  // develop before a town has a substantial labour market.
  const workers = workerShare * residents
  const ratio = (jobs + initialJobs) / (workers + initialJobs)
  return { residents, jobs, workers, ratio }
}

export type Balance = ReturnType<typeof growthBalance> & {
  housingRatio?: number
  reopening?: Map<number, number>
  absorption?: Partial<Record<Use, number>>
}
type ConstructionStatus =
  | 'locked'
  | 'abandoned'
  | 'restoring'
  | 'competition'
  | 'market'
  | 'disabled'
  | 'held'
  | 'paused'
  | 'debt'
  | 'access'
  | 'ceiling'
  | 'balance'
  | 'occupancy'
  | 'building'

function constructionStatus(
  zone: Zone,
  policy: Policy,
  reach: number,
  target: number,
  limit: number,
): ConstructionStatus {
  if (zone.capacityLocked) return 'locked'
  if (!policy.densify || policy.mode === 'planned') return 'disabled'
  if (policy.mode === 'fixed' || !policy.pace) return 'paused'
  if (policy.mode === 'budget' && policy.balance < 0) return 'debt'
  if (reach < minimumFill) return 'access'
  if (zone.capacity >= limit) return 'ceiling'
  if (target < zone.capacity * minimumFill) return 'balance'
  if (zone.occupied < zone.capacity * minimumFill) return 'occupancy'
  return 'building'
}

export function growthTarget(
  zone: Zone,
  policy: Policy,
  balance: Balance,
  access?: number,
  density: DensityPlan = zone.density,
  bid = 1,
) {
  const floor = floorSpace[zone.use]
  const planned = policy.mode === 'planned'
  if (!floor || (!planned && access === undefined)) return
  const reach = planned ? 1 : marketAccess(access ?? 0, policy.market)
  const { capacity, occupied } = zone
  const demand =
    zone.use === 'housing' ? (balance.housingRatio ?? balance.ratio) : 1 / balance.ratio
  const reachable = capacity * reach
  const supported = planned ? capacity : reachable * Math.min(1, 1.25 * demand)
  // Market demand already includes awarded orders in the sector total.
  const contracts =
    policy.economy === false || balance.housingRatio !== undefined
      ? 1
      : (business(zone)?.demand ?? 1)
  const allocated = planned
    ? supported
    : Math.min(capacity, supported * contracts * (policy.competition === false ? 1 : bid))
  const debt = policy.mode === 'budget' && policy.balance < 0
  const absorbed = planned
    ? allocated
    : zone.abandoned && balance.reopening && policy.competition !== false
      ? Math.min(allocated, balance.reopening.get(zone.id) ?? 0)
      : allocated * (balance.absorption?.[zone.use] ?? 1)
  const target = debt ? Math.min(absorbed, occupied) : absorbed
  const tier =
    density && density !== 'hold'
      ? densities.indexOf(density)
      : reach >= 0.96
        ? 2
        : reach >= 0.9
          ? 1
          : 0
  const floorArea = area(zone.polygon) * floor.ratios[tier]
  const limit = zone.building
    ? capacity
    : Math.max(capacity, Math.min(1_000_000, Math.floor(floorArea / floor.perPlace)))
  if (density === 'hold')
    return {
      target: occupied,
      accessLoss: 0,
      balanceLoss: 0,
      marketLoss: 0,
      budgetLoss: 0,
      locationLoss: 0,
      limit: capacity,
      status: 'held' as const,
    }
  let status = constructionStatus(zone, policy, reach, target, limit)
  if (status === 'balance' && allocated >= minimumFill * capacity && absorbed < allocated)
    status = 'market'
  if (status === 'balance' && supported >= minimumFill * capacity) status = 'competition'
  if (
    zone.abandoned &&
    !planned &&
    policy.mode !== 'fixed' &&
    policy.pace &&
    policy.competition !== false
  )
    status = target >= capacity * 0.5 ? 'restoring' : 'abandoned'
  return {
    target,
    accessLoss: capacity - reachable,
    balanceLoss: reachable - supported,
    locationLoss: supported - allocated,
    marketLoss: allocated - absorbed,
    budgetLoss: absorbed - target,
    limit,
    status,
  }
}

export function advanceZone(
  zone: Zone,
  policy: Policy,
  seconds: number,
  balance: Balance,
  access?: number,
  density: DensityPlan = zone.density,
  bid = 1,
) {
  if (policy.mode === 'fixed' || !policy.pace || density === 'hold') return
  const plan = growthTarget(zone, policy, balance, access, density, bid)
  if (!plan) return
  const elapsed = seconds * policy.pace
  if (plan.status === 'restoring' || plan.status === 'abandoned') {
    zone.construction = plan.status === 'restoring' ? (zone.construction ?? 0) + elapsed : 0
    if (zone.construction >= phaseSeconds) {
      delete zone.abandoned
      delete zone.construction
    }
    return
  }
  if (zone.abandoned) {
    delete zone.abandoned
    delete zone.construction
  }
  const gap = plan.target - zone.occupied
  const time = gap > 0 ? occupancyTime : 4 * occupancyTime
  zone.occupied += gap * (1 - Math.exp(-elapsed / time))

  // After a week below 10%, vacate the remaining space over the
  // following day. A recovery during that day cancels the closure.
  if (
    policy.competition !== false &&
    !zone.capacityLocked &&
    Math.max(zone.occupied, plan.target) < zone.capacity * 0.1
  ) {
    zone.vacancyTime = (zone.vacancyTime ?? 0) + elapsed
    const remaining = Math.max(0, 8 - zone.vacancyTime / phaseSeconds)
    if (remaining < 1) zone.occupied = Math.min(zone.occupied, zone.capacity * 0.1 * remaining)
    if (zone.vacancyTime >= 7 * phaseSeconds && zone.occupied < 1) {
      zone.occupied = 0
      zone.abandoned = true
      delete zone.vacancyTime
      delete zone.construction
    }
  } else if (zone.vacancyTime) delete zone.vacancyTime

  // Construction pauses if demand or access drops. New places become
  // available for occupancy from the following five-minute update.
  if (plan.status !== 'building') return
  zone.construction = (zone.construction ?? 0) + elapsed
  if (zone.construction >= phaseSeconds) {
    const previous = zone.capacity
    zone.capacity = Math.min(plan.limit, zone.capacity + Math.max(1, Math.floor(zone.capacity / 5)))
    zone.floorRatio = (zone.floorRatio ?? 1) * (zone.capacity / previous)
    zone.construction %= phaseSeconds
  }
}

export function projectedChange(
  zone: Zone,
  policy: Policy,
  balance: Balance,
  access?: number,
  density: DensityPlan = zone.density,
  bid = 1,
) {
  // Hold access, labour supply and the budget constant during the forecast.
  const projected = { ...zone }
  for (let i = 0; i < 12; i++) advanceZone(projected, policy, 300, balance, access, density, bid)
  return projected.occupied - zone.occupied
}

// Growth runs in the worker. A restored or reopened site also needs to clear
// the previous state in the inspector and any layout restored through undo.
export function copyDevelopment(
  to: Zone,
  from: Pick<
    Zone,
    | 'enterprise'
    | 'occupied'
    | 'capacity'
    | 'construction'
    | 'floorRatio'
    | 'abandoned'
    | 'vacancyTime'
  >,
) {
  if (from.enterprise) to.enterprise = from.enterprise
  else delete to.enterprise
  to.occupied = from.occupied
  to.capacity = from.capacity
  for (const key of ['construction', 'floorRatio', 'vacancyTime'] as const) {
    if (from[key] === undefined) delete to[key]
    else to[key] = from[key]
  }
  if (from.abandoned) to.abandoned = true
  else delete to.abandoned
}
