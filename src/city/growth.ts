import type { City, Kind, Point, Road, Use, Zone } from '../core/model.ts'
import { nameDistrict } from './names.ts'
import { uses } from '../core/model.ts'
import { area, at, center, distance, inside, length } from '../core/geometry.ts'
import { dryConnection } from '../terrain/model.ts'

// The economic rates are game settings. Occupancy is kept fractional so that
// short steps accumulate. Construction is charged when a road edit is accepted.
export type Policy = {
  mode: 'access' | 'planned' | 'fixed' | 'budget'
  pace: number
  /** Minute of day used for routine and gateway demand when the profile is held. */
  demandMinute?: number
  auto: boolean
  balance: number
}

const DAY = 86400
const special: Use[] = ['school', 'stadium', 'airport', 'leisure', 'hospital']
const jobs: Use[] = ['office', 'retail', 'industry']

// Occupants per hectare at low density, multiplied by intensity for medium and high density.
const perHectare: Record<Use, number> = {
  housing: 30,
  office: 60,
  retail: 25,
  industry: 20,
  school: 60,
  stadium: 200,
  airport: 20,
  leisure: 15,
  hospital: 60,
}
const intensity = [1, 3, 8]
const tax: Partial<Record<Use, number>> = { housing: 10, office: 15, retail: 12, industry: 12 }

const perLaneMetre: Record<Kind, number> = { street: 50, avenue: 60, highway: 100, ramp: 80 }
const bridgeFactor = 4
const signalCost = 20000
const upkeep = 0.002

// Growth closes the gap to its target with a time constant of two days at pace 1.
const settle = 2 * DAY
const seed = 100
const slack = 1.25

// Frontage strips start beyond the carriageway and a verge, with lot depth set by density.
const laneWidth = 3.5
const verge = 4
const depth = [30, 40, 50]

export function defaults(): Policy {
  return { mode: 'access', pace: 1, auto: true, balance: 1_000_000 }
}

export function cost(road: Road) {
  const lanes = road.oneWay ? road.lanes : 2 * road.lanes
  return length(road.points) * lanes * perLaneMetre[road.kind] * (road.bridge ? bridgeFactor : 1)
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

export function grow(city: City, policy: Policy, seconds: number, access: Map<number, number>) {
  if (policy.mode === 'fixed') return
  if (policy.mode === 'budget') {
    const { income, maintenance } = finances(city)
    policy.balance += ((income - maintenance) * seconds) / DAY
  }
  const rate = (policy.pace * seconds) / settle
  const rise = 1 - Math.exp(-rate),
    fall = 1 - Math.exp(-rate / 4)
  let homes = 0,
    work = 0
  for (const zone of city.zones) {
    if (zone.use === 'housing') homes += zone.occupied
    else if (jobs.includes(zone.use)) work += zone.occupied
  }
  const ratio = (work + seed) / (homes + seed)
  const debt = policy.mode === 'budget' && policy.balance < 0
  for (const zone of city.zones) {
    const reach = policy.mode === 'planned' ? 1 : access.get(zone.id)
    if (reach === undefined || special.includes(zone.use)) continue
    const demand = policy.mode === 'planned' ? 1 : zone.use === 'housing' ? ratio : 1 / ratio
    let target = zone.capacity * reach * Math.min(1, slack * demand)
    if (debt) target = Math.min(target, zone.occupied)
    const gap = target - zone.occupied
    zone.occupied = Math.min(
      zone.capacity,
      Math.max(0, zone.occupied + gap * (gap > 0 ? rise : fall)),
    )
  }
}

export function district(city: City, polygon: Point[], use: Use, density: number): Zone {
  const capacity = Math.max(
    1,
    Math.round((area(polygon) / 10000) * perHectare[use] * intensity[density - 1]),
  )
  const id = city.next++
  const occupied = special.includes(use) ? capacity : Math.round(capacity * 0.4)
  const zone: Zone = { id, name: `${uses[use]} ${id}`, use, polygon, capacity, occupied }
  nameDistrict(city, zone)
  city.zones.push(zone)
  return zone
}

export function frontage(city: City, road: Road, use: Use, density: number, side: 1 | -1): Zone {
  if (!local(road)) throw new Error('Choose a street or avenue at ground level.')
  const polygons = strips(city, road, density, side, false)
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
  return !road.roundabout && !road.bridge && (road.kind === 'street' || road.kind === 'avenue')
}

// Shops and offices go on avenues and homes on streets after the functional road hierarchy,
// unless homes or jobs would then exceed the other by more than half citywide. Industry is left to
// drawn districts since it is usually kept apart from homes.
export function develop(city: City, roads: Road[]) {
  for (const road of roads) {
    if (!local(road)) continue
    const density = road.kind === 'avenue' ? 2 : 1
    for (const side of [1, -1] as const) {
      for (const polygon of strips(city, road, density, side, true)) {
        const zone = district(city, polygon, pick(city, road.kind === 'avenue'), density)
        zone.frontage = road.id
        zone.automatic = true
      }
    }
  }
}

function pick(city: City, avenue: boolean): Use {
  const sum: Partial<Record<Use, number>> = {}
  for (const zone of city.zones) sum[zone.use] = (sum[zone.use] ?? 0) + zone.capacity
  const homes = sum.housing ?? 0,
    office = sum.office ?? 0,
    retail = sum.retail ?? 0
  const work = office + retail + (sum.industry ?? 0)
  if (avenue) return work <= 1.5 * homes ? (office <= retail ? 'office' : 'retail') : 'housing'
  return homes <= 1.5 * work ? 'housing' : 'retail'
}

// Test roughly one lot at a time and join consecutive available parcels. A short
// inlet or an existing district need only interrupt part of a street side.
function strips(city: City, road: Road, density: number, side: 1 | -1, automatic: boolean) {
  const lanes = road.oneWay ? road.lanes : 2 * road.lanes
  const near = (lanes * laneWidth) / 2 + verge,
    far = near + depth[density - 1]
  const total = length(road.points)
  if (total < 32) return []
  const trim = Math.min(far, total / 4)
  const line = slice(road.points, trim, total - trim)
  const full = [...offset(line, side * near), ...offset(line, side * far).reverse()]
  const neighbors = automatic ? city.zones.filter((z) => overlaps(z.polygon, full)) : []
  if (!neighbors.length && !city.terrain) return [full]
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

function slice(points: Point[], from: number, to: number): Point[] {
  const out = [at(points, from)]
  let run = 0
  for (let i = 1; i < points.length; i++) {
    run += distance(points[i - 1], points[i])
    if (run > from && run < to) out.push(points[i])
  }
  out.push(at(points, to))
  return out
}

function offset(points: Point[], d: number): Point[] {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)]
    const len = distance(a, b)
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
