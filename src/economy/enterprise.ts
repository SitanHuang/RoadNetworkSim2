import type { Policy } from '../city/growth.ts'
import type { Deliveries } from './deliveries.ts'
import { activeLinks } from '../region/options.ts'
import type { City, Zone } from '../core/model.ts'
import type { LandAccess } from '../land/access.ts'

export type Sector = 'industry' | 'office' | 'retail'
export interface Enterprise {
  sector: Sector
  productivity: number
  gateway?: number
  origin?: number
  target?: number
  mean: number
  variance: number
  survey?: { mean: number; variance: number }
  delivered: number
  failed: number
  observedSeconds?: number
  sampled: number
  /** Regional orders per day, in units of one typical worker's output. */
  awarded: number
  orders: number
  demand: number
  share: number
}

// Graham, Gibbons & Martin (2009), table in the executive summary.
// Effective employment uses the game's existing impedance function.
const elasticity = { industry: 0.024, retail: 0.024, office: 0.083 }
export function productivity(sector: Sector, jobs: number) {
  return ((100 + jobs) / 5000) ** elasticity[sector]
}

export function regionalCompetition({ economy, mode, pace }: Policy) {
  return economy !== false && (mode === 'access' || mode === 'budget') && pace > 0
}

export function business(zone: Zone) {
  return zone.enterprise?.sector === zone.use ? zone.enterprise : undefined
}

function service(previous: Enterprise | undefined, sample: LandAccess, time: number) {
  const cost = sample.freight
    ? Math.max(0, -1200 * Math.log(sample.freight) - (sample.handling ?? 0))
    : 0
  if (!previous || !sample.gateway || previous.gateway !== sample.gateway)
    return { mean: cost, variance: 0 }
  const weight = 1 - Math.exp(-Math.max(0, time - previous.sampled) / 7200)
  const last = previous.survey ?? previous
  const delta = cost - last.mean
  return {
    mean: last.mean + weight * delta,
    variance: (1 - weight) * (last.variance + weight * delta ** 2),
  }
}

// Four equivalent trips keep a single delivery from deciding a small site's bids.
function reliability(
  survey: { mean: number; variance: number },
  actual?: ReturnType<Deliveries['summary']>,
) {
  const { count, seconds, squares, failed } = actual ?? {
    count: 0,
    seconds: 0,
    squares: 0,
    failed: 0,
  }
  const n = 4 + count
  const mean = (4 * survey.mean + seconds) / n
  const variance = Math.max(0, (4 * (survey.mean ** 2 + survey.variance) + squares) / n - mean ** 2)
  const cost = mean + 0.58 * Math.sqrt(variance)
  return {
    attraction: (Math.exp(-cost / 900) * n) / (n + failed),
    stats: {
      mean,
      variance,
      delivered: count,
      failed,
      observedSeconds: count ? seconds / count : undefined,
    },
  }
}

// A finite pool of orders is divided between local sites and an outside
// supplier. Served orders cannot exceed the workforce at the winning site.
export function compete(
  city: City,
  readings: ReadonlyMap<number, LandAccess>,
  time: number,
  deliveries?: Deliveries,
) {
  const pools = new Map<string, { outside: number; total: number; size: number }>()
  const sites: {
    zone: Zone
    firm: Enterprise
    weight: number
    pool: { outside: number; total: number; size: number }
  }[] = []
  const gateways = new Map(city.nodes.filter((n) => n.gateway).map((n) => [n.id, n.gateway!]))
  const terminals = new Map(
    city.zones.filter((z) => z.hub && z.use === 'industry').map((z) => [-z.id, z]),
  )
  const regional = (city.markets ?? [])
    .filter((m) => activeLinks(city, m).length)
    .reduce((sum, m) => sum + m.inbound + m.outbound, 0)
  const linked = new Set(
    city.markets?.flatMap((m) => m.links.filter((l) => l.kind === 'road').map((l) => l.ref)),
  )
  const connections = [...gateways].reduce(
    (sum, [id, g]) => (linked.has(id) ? sum : sum + g.inbound + g.outbound),
    0,
  )
  for (const zone of city.zones) {
    const sector = zone.use
    const a = readings.get(zone.id)
    if (!a || (sector !== 'industry' && sector !== 'office' && sector !== 'retail')) {
      delete zone.enterprise
      continue
    }
    const factory = sector === 'industry'
    const gateway = factory ? a.gateway : undefined
    const gate = gateway ? gateways.get(gateway) : undefined
    const hub = gateway ? terminals.get(gateway) : undefined
    const survey = service(business(zone), a, time)
    const efficiency = productivity(sector, a.jobs)
    const delivery = reliability(
      survey,
      gateway ? deliveries?.summary(zone.id, gateway, time) : undefined,
    )
    const catchment = sector === 'retail' ? a.customers : a.workers
    const access = catchment / (catchment + 1200)
    const attraction = factory
      ? gate || hub
        ? delivery.attraction * Math.exp(-(a.handling ?? 0) / 900)
        : 0
      : access
    const weight = zone.capacity * efficiency ** 4 * attraction * (0.3 + 0.7 * access)
    const key = sector + '-' + (gateway ?? 0)
    let pool = pools.get(key)
    if (!pool) {
      const size = factory
        ? hub
          ? 250 + 2 * hub.occupied
          : gate
            ? 250 + 2 * (gate.inbound + gate.outbound)
            : 0
        : (sector === 'office' ? 1.4 : 0.7) * (regional / 10 + connections)
      pool = { size, outside: size * 0.65, total: 0 }
      pools.set(key, pool)
    }
    pool.total += weight
    const firm: Enterprise = {
      sector,
      productivity: efficiency,
      gateway,
      origin: factory ? a.freightOrigin : undefined,
      target: factory ? a.freightTarget : undefined,
      survey,
      ...delivery.stats,
      sampled: time,
      awarded: 0,
      orders: 0,
      share: 0,
      demand: 1,
    }
    sites.push({ zone, firm, pool, weight })
  }
  for (const { zone, firm, pool, weight } of sites) {
    const awarded = (pool.size * weight) / Math.max(1, pool.outside + pool.total)
    const exposure = firm.sector === 'industry' ? 0.4 : firm.sector === 'office' ? 0.25 : 0.15
    const output = zone.occupied * firm.productivity
    firm.awarded = awarded
    firm.orders = Math.min(awarded, output * exposure)
    firm.share = pool.size ? firm.orders / pool.size : 0
    const reach = awarded / Math.max(1, zone.capacity * exposure)
    firm.demand =
      zone.hub || (!pool.size && firm.sector !== 'industry')
        ? 1
        : 1 - exposure + exposure * Math.min(2, reach)
    zone.enterprise = firm
  }
}

export function shipments(zone: Zone) {
  const firm = business(zone)
  return firm?.sector === 'industry' && firm.gateway ? firm.orders / 4 : 0
}
