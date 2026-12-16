import type { AccessOption } from '../city/access.ts'
import { densityPlan } from '../city/density.ts'
import {
  growthBalance,
  initialJobs,
  growthTarget,
  marketAccess,
  type Balance,
} from '../city/development.ts'
import type { City } from '../core/model.ts'
import type { Game } from '../city/game.ts'
import type { Policy } from '../city/growth.ts'
import { households, referenceBurden } from './households.ts'
import { investment, locationShare, residentialLand } from './investment.ts'
import { direct, workplaces, purchases, reference } from './accounts.ts'
import { goodsBalance } from './goods.ts'
import { business } from './enterprise.ts'

export const sectors = ['housing', 'retail', 'office', 'industry'] as const
export type SectorUse = (typeof sectors)[number]
export type Quantities = Record<SectorUse, number>

function stock() {
  return {
    capacity: 0,
    eligible: 0,
    occupied: 0,
    accessible: 0,
    closed: 0,
    held: 0,
    reserved: 0,
    regional: 0,
    fixed: 0,
    investment: 0,
    pool: 0,
    weightedShare: 0,
    startup: 0,
    households: 0,
    firms: 0,
    desired: 0,
    expected: 0,
    gap: 0,
    accessGap: 0,
    factor: 1,
  }
}

export function respondsToDemand(policy: Policy) {
  return (
    policy.localMarkets !== false &&
    policy.pace > 0 &&
    (policy.mode === 'access' || policy.mode === 'budget')
  )
}

// A market can have several links. Use its least costly reachable offer
// once, even when it appears in the access survey of many neighbourhoods.
function commuterJobs(game: Game) {
  const flows = new Map<number, number>()
  const seats = new Map<number, number>()
  for (const market of game.city.markets ?? []) {
    if (market.profile !== 'commuter') continue
    flows.set(market.id, market.outbound)
    for (const link of market.links) if (link.kind === 'air') seats.set(link.id, link.seats ?? 1200)
  }
  // Unlinked gateways use the same peak-to-day conversion as the Region tool.
  for (const node of game.city.nodes)
    if (node.gateway) flows.set(node.id, 5 * node.gateway.outbound)
  if (!flows.size) return 0
  const reach = new Map<number, number>()
  function include(offer?: AccessOption) {
    if (!offer?.destination || offer.destination >= 0) return
    const id = -offer.destination
    const size = Math.min(
      flows.get(id) ?? 0,
      offer.link ? (seats.get(offer.link) ?? Infinity) : Infinity,
    )
    reach.set(id, Math.max(reach.get(id) ?? 0, size * Math.exp(-offer.cost / 1200)))
  }

  for (const zone of game.city.zones) {
    if (zone.use !== 'housing') continue
    for (const trip of game.connections.get(zone.id) ?? []) {
      if (trip.group !== 'Work') continue
      include(trip)
      include(trip.alternative)
    }
  }
  return [...reach.values()].reduce((n, amount) => n + amount, 0)
}

export function marketStudy(game: Game) {
  const { city, policy, access, expectations } = game
  const rows = { housing: stock(), retail: stock(), office: stock(), industry: stock() }
  const { housing, retail, office, industry } = rows
  const outside = commuterJobs(game)
  const balance = growthBalance(city)
  const base = game.marketBase
  let extension = 0,
    openPlaces = 0,
    residentAccess = 0
  for (const zone of city.zones) {
    if (zone.use !== 'housing') continue
    const reach = marketAccess(access.get(zone.id) ?? 0, policy.market)
    residentAccess += reach * zone.occupied
    if (zone.abandoned || densityPlan(city, zone) === 'hold') continue
    const extra = Math.max(0, residentialLand(zone) - (base.land[zone.id] ?? 0))
    extension += reach * Math.min(zone.capacity, extra)
    openPlaces += reach * (zone.capacity - zone.occupied)
  }
  const homeAccess = balance.residents ? residentAccess / balance.residents : 0
  const otherJobs = base.unrepresented + base.omittedRate * extension
  const labour = {
    ...balance,
    housingRatio: balance.ratio + (otherJobs + outside) / (balance.workers + initialJobs),
  }
  const closed: { use: SectorUse; id: number; capacity: number; target: number }[] = []
  const reopening = new Map<number, number>()
  for (const zone of city.zones) {
    const { use, occupied, capacity } = zone
    if (use !== 'housing' && use !== 'retail' && use !== 'office' && use !== 'industry') continue
    const row = rows[use]
    row.occupied += occupied
    row.capacity += capacity
    const density = densityPlan(city, zone)
    const held = density === 'hold'
    if (held) {
      row.held += capacity - occupied
      row.reserved += occupied
    } else {
      const reach = access.get(zone.id) ?? 0
      row.accessible += capacity * marketAccess(reach, policy.market)
      const plan = growthTarget(
        zone,
        policy,
        labour,
        reach,
        density,
        game.land.readings.get(zone.id)?.bid,
      )!
      const target = plan.target + plan.budgetLoss
      if (zone.abandoned && policy.competition !== false) {
        row.closed += capacity
        closed.push({ use, id: zone.id, capacity, target })
      } else row.eligible += target
    }
    const firm = policy.economy === false ? undefined : business(zone)
    row.regional += (firm?.awarded ?? 0) / (firm?.productivity ?? 1)
    if (use !== 'housing') {
      const reading = game.land.readings.get(zone.id)
      const reach = marketAccess(access.get(zone.id) ?? 0, policy.market)
      const accessScore =
        use === 'industry' ? reach * (0.75 + 0.25 * (reading?.freight ?? 0)) : reach
      row.weightedShare +=
        capacity * locationShare(accessScore, firm?.productivity ?? 1, reading?.value ?? 100)
    }
  }
  const residents = housing.occupied
  const seed = Math.min(initialJobs, residents + labour.jobs)
  const homes = households(
    {
      residents,
      capacity: residents + openPlaces,
      jobs: labour.jobs + otherJobs + outside + seed,
      access: homeAccess,
      cost: policy.housingCost ?? referenceBurden,
    },
    game.households,
  )
  housing.startup = seed * homes.residentsPerJob
  housing.firms = labour.jobs * homes.residentsPerJob
  housing.fixed = otherJobs * homes.residentsPerJob
  housing.regional = outside * homes.residentsPerJob

  const jobs = { office: office.occupied, retail: retail.occupied, industry: industry.occupied }
  for (const use of workplaces) {
    const row = rows[use]
    const share = policy.economy === false || !row.capacity ? 0.5 : row.weightedShare / row.capacity
    const { fixed, pool, won } = investment(use, base, base.residents + extension, share)
    const scale = policy.economy === false ? 1 : (policy.investmentScale ?? 100) / 100
    row.fixed = fixed
    row.pool = pool * scale
    row.investment = won * scale
    row.households = direct[use].households * homes.consumers
    row.firms = purchases(use, jobs)
    row.startup =
      (seed * reference.jobs[use]) /
      (reference.jobs.office + reference.jobs.retail + reference.jobs.industry)
  }
  const commitments =
    industry.fixed +
    industry.investment +
    industry.startup +
    industry.occupied * direct.industry.industry
  const goods = goodsBalance(game, residents ? homes.consumers / residents : 1, commitments)
  const availability = goods.orders ? 1 - goods.unfilled / goods.orders : 1
  retail.households *= 0.8 + 0.2 * availability
  for (const use of sectors) {
    const row = rows[use]
    row.desired =
      row.households + row.firms + row.fixed + row.investment + row.regional + row.startup
    row.expected = respondsToDemand(policy) ? (expectations?.[use] ?? row.desired) : row.desired
    // Distinguish a shortage of built places from space lost to access
    // and empty places frozen by a district hold.
    row.gap = row.expected - row.capacity
    const available = Math.max(0, row.expected - row.reserved)
    row.accessGap = Math.max(
      0,
      Math.min(available, row.capacity - row.held - row.reserved) - row.accessible,
    )
    row.factor = row.eligible > 0 ? Math.min(1, available / row.eligible) : 1
  }
  // Keep tenants at open sites first. Reserve remaining demand for closed
  // sites in order of attainable occupancy, subject to the reopening rule.
  closed.sort((a, b) => b.target / b.capacity - a.target / a.capacity)
  const remaining = quantitiesFromRows(rows, 'expected')
  for (const use of sectors) remaining[use] -= rows[use].reserved + rows[use].eligible
  for (const site of closed) {
    const target = Math.min(remaining[site.use], site.target)
    if (target < 0.5 * site.capacity) continue
    reopening.set(site.id, target)
    remaining[site.use] -= target
  }
  return { rows, goods, labour, homes, outside, otherJobs, reopening }
}

export function developmentBalance(game: Game, study?: MarketStudy): Balance {
  if (!respondsToDemand(game.policy)) return growthBalance(game.city)
  const survey = study ?? marketStudy(game)
  return {
    ...survey.labour,
    reopening: survey.reopening,
    absorption: quantitiesFromRows(survey.rows, 'factor'),
  }
}

export type MarketStudy = ReturnType<typeof marketStudy>
function quantitiesFromRows(
  rows: Record<SectorUse, ReturnType<typeof stock>>,
  key: 'expected' | 'factor',
): Quantities {
  const { housing, retail, office, industry } = rows
  return {
    housing: housing[key],
    retail: retail[key],
    office: office[key],
    industry: industry[key],
  }
}

export function capacityGaps(city: City, expected: Quantities) {
  const gaps = { ...expected }
  for (const { use, capacity } of city.zones) {
    if (use === 'housing' || use === 'retail' || use === 'office' || use === 'industry')
      gaps[use] -= capacity
  }
  for (const use of sectors) gaps[use] = Math.round(gaps[use])
  return gaps
}

export function adjustExpectations(study: MarketStudy, developmentSeconds: number) {
  const next = quantitiesFromRows(study.rows, 'expected')
  const weight = -Math.expm1(-developmentSeconds / 86400)
  for (const use of sectors) next[use] += (study.rows[use].desired - next[use]) * weight
  return next
}
