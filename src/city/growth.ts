import { slice } from '../core/network.ts'
import { roadLevel } from '../core/model.ts'
import { type Density, densities, densityPlan, frontagePlan, initialCapacity } from './density.ts'
import type { City, Kind, Point, Road, Use, Zone } from '../core/model.ts'
import {
  type Balance,
  type Market,
  advanceZone,
  develops,
  growthBalance,
  workerShare,
} from './development.ts'
import { nameDistrict } from './names.ts'
import { uses } from '../core/model.ts'
import { area, at, center, distance, inside, length, project } from '../core/geometry.ts'
import { dryConnection } from '../terrain/model.ts'

export { growthBalance, growthTarget } from './development.ts'

// The economic rates are game settings. Occupancy is kept fractional so that
// short steps accumulate. Construction is charged when a road edit is accepted.
export type Policy = {
  settlement?: import('../settlement/plan.ts').Control
  economy?: boolean
  localMarkets?: boolean
  housingCost?: number
  investmentScale?: number
  mode: 'access' | 'planned' | 'fixed' | 'budget'
  pace: number
  market?: Market
  densify?: boolean
  competition?: boolean
  /** Minute of day used for routine and gateway demand when the profile is held. */
  demandMinute?: number
  auto: boolean
  balance: number
}

const DAY = 86400

const tax: Partial<Record<Use, number>> = { housing: 10, office: 15, retail: 12, industry: 12 }

const perLaneMetre: Record<Kind, number> = { street: 50, avenue: 60, highway: 100, ramp: 80 }
const bridgeFactor = 4
const signalCost = 20000
const upkeep = 0.002

// Frontage strips start beyond the carriageway and a verge, with lot depth set by density.
const laneWidth = 3.5
const verge = 4
const depth = [30, 40, 50]

export function defaults(): Policy {
  return { mode: 'access', pace: 8, densify: true, auto: true, balance: 1_000_000 }
}

export function cost(road: Road) {
  const lanes = road.oneWay ? road.lanes : 2 * road.lanes
  return (
    length(road.points) *
    lanes *
    perLaneMetre[road.kind] *
    (roadLevel(road) !== 0 ? bridgeFactor : 1)
  )
}

export function value(city: City) {
  let total = 0
  for (const road of city.roads) total += cost(road)
  for (const node of city.nodes) if (node.control === 'signal') total += signalCost
  return total
}

export function finances(city: City) {
  let income = 0
  for (const zone of city.zones) income += zone.occupied * (tax[zone.use] ?? 0)
  return { income, maintenance: value(city) * upkeep }
}

export function grow(
  city: City,
  policy: Policy,
  seconds: number,
  access: Map<number, number>,
  readings?: ReadonlyMap<number, { bid: number }>,
  balance: Balance = growthBalance(city),
) {
  if (policy.mode === 'fixed') return
  if (policy.mode === 'budget') {
    const { income, maintenance } = finances(city)
    policy.balance += ((income - maintenance) * seconds) / DAY
  }
  for (const zone of city.zones)
    advanceZone(
      zone,
      policy,
      seconds,
      balance,
      access.get(zone.id),
      densityPlan(city, zone),
      readings?.get(zone.id)?.bid,
    )
}

export function district(city: City, polygon: Point[], use: Use, density: number): Zone {
  const preset = densities[density - 1]
  const inherited = !preset && develops(use) ? frontagePlan(city, polygon) : undefined
  const tier = preset ?? (inherited && inherited !== 'hold' ? inherited : 'medium')
  const zone = createZone(city, polygon, use, tier)
  if (preset && develops(use)) zone.density = preset
  return zone
}

function createZone(city: City, polygon: Point[], use: Use, tier: Density) {
  const capacity = initialCapacity(polygon, use, tier)
  const id = city.next++
  const occupied = develops(use) ? Math.round(capacity * 0.4) : capacity
  const zone: Zone = { id, name: `${uses[use]} ${id}`, use, polygon, capacity, occupied }
  nameDistrict(city, zone)
  city.zones.push(zone)
  return zone
}

function side(road: Road, p: Point) {
  const snap = project(road.points, p)
  const a = at(road.points, snap.along - 1),
    b = at(road.points, snap.along + 1)
  return (p.y - a.y) * (b.x - a.x) > (p.x - a.x) * (b.y - a.y) ? 1 : -1
}

export function zoneStreetSide(city: City, road: Road, use: Use, density: number, point: Point) {
  const which = side(road, point)
  city.zones = city.zones.filter((zone) => {
    if (zone.frontage !== road.id) return true
    // Strips start on the kerb side. On a bend their centre and far
    // edge can both be closer to a different stretch of the street.
    return side(road, zone.polygon[0]) !== which
  })
  return frontage(city, road, use, density, which)
}

export function frontage(city: City, road: Road, use: Use, density: number, side: 1 | -1): Zone {
  if (!local(road)) throw new Error('Choose a street or avenue at ground level.')
  const polygons = strips(city, road, density || 2, side, false)
  if (!polygons.length) throw new Error('Choose a longer, dry stretch of road.')
  return polygons
    .map((polygon) => {
      const zone = district(city, polygon, use, density)
      zone.frontage = road.id
      return zone
    })
    .reduce((best, z) => (z.capacity > best.capacity ? z : best))
}

function local(road: Road) {
  return (
    !road.roundabout && roadLevel(road) === 0 && (road.kind === 'street' || road.kind === 'avenue')
  )
}

interface BlockPlan {
  fits(polygon: Point[]): boolean
  tier(p: Point): Density
  use(): Use
  include(use: Use, capacity: number): void
}

export function develop(city: City, roads: Road[], block?: BlockPlan) {
  for (const road of roads) {
    if (!local(road)) continue
    const density = block
      ? densities.indexOf(block.tier(center(road.points))) + 1
      : road.kind === 'avenue'
        ? 2
        : 1
    for (const side of [1, -1] as const) {
      for (const polygon of strips(city, road, density, side, true, block?.fits)) {
        const plan = frontagePlan(city, polygon)
        if (plan === 'hold') continue
        const initial = plan ?? densities[density - 1]
        const zone = createZone(
          city,
          polygon,
          block?.use() ?? pick(city, road.kind === 'avenue'),
          initial,
        )
        block?.include(zone.use, zone.capacity)
        zone.frontage = road.id
        zone.automatic = true
      }
    }
  }
}

// For streets drawn by hand, balance employment citywide and leave industrial
// sites to the player. Automatic settlements use their local labour market.
function pick(city: City, avenue: boolean): Use {
  const sum: Partial<Record<Use, number>> = {}
  for (const zone of city.zones) sum[zone.use] = (sum[zone.use] ?? 0) + zone.capacity
  const workers = workerShare * (sum.housing ?? 0),
    office = sum.office ?? 0,
    retail = sum.retail ?? 0
  const work = office + retail + (sum.industry ?? 0)
  if (avenue) return work <= 1.5 * workers ? (office <= retail ? 'office' : 'retail') : 'housing'
  return workers <= 1.5 * work ? 'housing' : 'retail'
}

export function hasFrontage(city: City, points: Point[], block: BlockPlan) {
  const density = densities.indexOf(block.tier(center(points))) + 1
  const road = { points, lanes: 1, oneWay: false }
  return ([1, -1] as const).some(
    (side) => strips(city, road, density, side, true, block.fits).length > 0,
  )
}

// Test roughly one lot at a time and join consecutive available parcels. A short
// inlet or an existing zone need only interrupt part of a street side.
function strips(
  city: City,
  road: Pick<Road, 'lanes' | 'oneWay' | 'points'>,
  density: number,
  side: 1 | -1,
  automatic: boolean,
  fits?: BlockPlan['fits'],
) {
  const lanes = road.oneWay ? road.lanes : 2 * road.lanes
  const near = (lanes * laneWidth) / 2 + verge,
    far = near + depth[density - 1]
  const total = length(road.points)
  if (total < 32) return []
  const trim = Math.min(far, total / 4)
  const line = slice(road.points, trim, total - trim)
  const full = [...offset(line, side * near), ...offset(line, side * far).reverse()]
  const neighbors = automatic ? city.zones.filter((z) => overlaps(z.polygon, full)) : []
  if (!neighbors.length && !city.terrain && (!fits || fits(full))) return [full]
  const count = Math.max(1, Math.round((total - 2 * trim) / 20))
  const pitch = (total - 2 * trim) / count
  function polygon(a: number, b: number) {
    const run = slice(road.points, trim + a * pitch, trim + b * pitch)
    return [...offset(run, side * near), ...offset(run, side * far).reverse()]
  }
  const result: Point[][] = []
  let start = 0
  for (let i = 0; i < count; i++) {
    const lot = polygon(i, i + 1)
    if (
      neighbors.some((z) => overlaps(z.polygon, lot)) ||
      (fits && !fits(lot)) ||
      !available(city, lot, at(road.points, trim + (i + 0.5) * pitch))
    ) {
      if (start < i) result.push(polygon(start, i))
      start = i + 1
    }
  }
  if (start < count) result.push(polygon(start, count))
  return result
}

function available(city: City, polygon: Point[], p: Point) {
  if (!city.terrain) return true
  if (!dryConnection(city.terrain, p, center(polygon))) return false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++)
    if (!dryConnection(city.terrain, polygon[j], polygon[i])) return false
  return true
}

function offset(points: Point[], d: number): Point[] {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)]
    const len = distance(a, b)
    if (!len) throw new Error('Split the street at the reversal before zoning its sides.')
    return { x: p.x - ((b.y - a.y) / len) * d, y: p.y + ((b.x - a.x) / len) * d }
  })
}

function overlaps(a: Point[], b: Point[]) {
  if (inside(a, center(b)) || inside(b, center(a))) return true
  if (a.some((p) => inside(b, p)) || b.some((p) => inside(a, p))) return true
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    for (let k = 0, l = b.length - 1; k < b.length; l = k++) {
      if (crosses(a[j], a[i], b[l], b[k])) return true
    }
  }
  return false
}

function crosses(p: Point, q: Point, r: Point, s: Point) {
  const turn = (a: Point, b: Point, c: Point) =>
    Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x))
  return turn(p, q, r) * turn(p, q, s) < 0 && turn(r, s, p) * turn(r, s, q) < 0
}
